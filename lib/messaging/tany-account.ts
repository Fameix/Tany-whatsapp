/**
 * Asks the main Tany app who wrote to Tany's own number (the vendor desk, app/api/internal/vendor-desk in Tany). The request
 * is signed with a key only the two share (TANY_VENDOR_DESK_SECRET here, VENDOR_DESK_SECRET in Tany), never with
 * MESSAGING_SERVICE_SECRET: a token that names the endpoint, lasts a minute and carries a hash of the exact body. The sender's number travels in the body only and is never logged here.
 *
 * Any failure (not configured, slow, down) answers null, and the bot then replies as it would to anyone: an account answer
 * is a bonus, never a reason to leave a vendor without a reply.
 */

/** Mirrors VendorDeskShop in Tany (lib/vendor-desk/account.ts). Fields are added there first, never renamed. */
export type TanyShop = {
  id: string;
  name: string;
  product: string;
  role: "owner" | "staff";
  storeUrl: string;
  plan: { key: string; label: string; cycle: string };
  billing?: {
    phase: "free" | "trial" | "active" | "grace" | "suspended" | "legacy" | "pilot";
    accessUntil: string | null;
    daysLeft: number;
    hasPaymentMethod: boolean;
    paymentIssue: boolean;
    cancelling: boolean;
    nextPlan: { label: string; startsOn: string | null } | null;
    billingUrl: string;
  };
  prices?: { plan: "starter" | "growth" | "pro"; label: string; monthly: number; yearly: number }[];
  orders?: { today: number; open: number; waiting: number; ordersUrl: string };
};
export type TanyAccount = { known: false } | { known: true; shops: TanyShop[] };
export type TanyPayLink =
  | { ok: true; url: string; plan: string; cycle: "monthly" | "yearly"; amount: number; firstChargeOn: string | null }
  | { ok: false; reason: string; message: string };

const AUDIENCE = "tany-vendor-desk-v1";
/** Looking up an account is one database read. Making a payment link waits on Razorpay (finding or creating the plan, then the
 * subscription), which takes a few seconds and longer the first time a plan is used. */
const TIMEOUT_MS = { account: 4_000, pay: 15_000 } as const;
const enc = new TextEncoder();
const b64url = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** Signs "Verify with WhatsApp" codes passed to Tany (app/api/internal/phone-verify), so a desk token cannot be used there. */
const VERIFY_AUDIENCE = "tany-phone-verify-v1";

export async function vendorDeskToken(secret: string, body: string, now = Date.now(), audience = AUDIENCE): Promise<string> {
  const bodyHash = b64url(await crypto.subtle.digest("SHA-256", enc.encode(body)));
  const payload = b64url(enc.encode(JSON.stringify({ aud: audience, exp: Math.floor(now / 1000) + 60, body: bodyHash })));
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return `${payload}.${b64url(await crypto.subtle.sign("HMAC", key, enc.encode(payload)))}`;
}

/** The Tany app's origin (TANY_APP_URL, e.g. https://app.tany.in), or null when the desk is not configured (no URL or no key). */
export function vendorDeskUrl(env: Record<string, string | undefined> = process.env): string | null {
  const secret = env.TANY_VENDOR_DESK_SECRET ?? "";
  if (!env.TANY_APP_URL || secret.length < 32) return null;
  try {
    const url = new URL(env.TANY_APP_URL);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.username || url.password || (url.protocol !== "https:" && !(local && url.protocol === "http:"))) return null;
    return `${url.origin}/api/internal/vendor-desk`;
  } catch {
    return null;
  }
}

type Fetch = typeof fetch;

async function ask<T>(request: Record<string, string> & { action: keyof typeof TIMEOUT_MS }, fetcher: Fetch = fetch): Promise<T | null> {
  const url = vendorDeskUrl();
  if (!url) return null;
  const body = JSON.stringify(request);
  try {
    const response = await fetcher(url, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${await vendorDeskToken(process.env.TANY_VENDOR_DESK_SECRET ?? "", body)}` },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS[request.action]),
    });
    if (!response.ok) {
      console.warn(`vendor desk ${request.action}: HTTP ${response.status}`);
      return null;
    }
    const json = (await response.json()) as { data?: T };
    return json.data ?? null;
  } catch (error) {
    console.warn(`vendor desk ${request.action}: ${error instanceof Error ? error.name : "failed"}`);
    return null;
  }
}

const isAccount = (value: unknown): value is TanyAccount =>
  !!value && typeof value === "object" && ((value as TanyAccount).known === false || ((value as { known: unknown }).known === true && Array.isArray((value as { shops: unknown }).shops)));

/** Who this WhatsApp sender is in Tany, or null when Tany could not be asked. */
export async function tanyAccount(from: string, fetcher?: Fetch): Promise<TanyAccount | null> {
  const data = await ask<unknown>({ action: "account", phone: from }, fetcher);
  return isAccount(data) ? data : null;
}

/** A Razorpay link that starts a plan for one of the sender's own businesses. Tany checks again that they own it. */
export async function tanyPayLink(from: string, dealerId: string, plan: string, cycle: string, fetcher?: Fetch): Promise<TanyPayLink | null> {
  const data = await ask<TanyPayLink>({ action: "pay", phone: from, dealerId, plan, cycle }, fetcher);
  return data && typeof data === "object" && typeof data.ok === "boolean" ? data : null;
}

/** Two groups of four letters and digits (no 0, O, 1, I, L): the code Tany's sign-in page asks the customer to send. */
const SIGN_IN_CODE = /\b[A-HJ-NP-Z2-9]{4}[\s-]?[A-HJ-NP-Z2-9]{4}\b/;
export const looksLikeSignInCode = (text: string) => SIGN_IN_CODE.test(text.toUpperCase());

export type TanyVerify = { matched: false } | { matched: true; reply: string };

/**
 * "Verify with WhatsApp": a customer sent Tany's number the code from a shop's sign-in page. Tany records the sender's number for
 * that sign-in (with their WhatsApp name, for a customer new to the shop) and says what to answer. Null when Tany could not be asked (the message is then handled as usual).
 */
export async function tanyPhoneVerify(from: string, text: string, name = "", fetcher: Fetch = fetch): Promise<TanyVerify | null> {
  const desk = vendorDeskUrl();
  if (!desk) return null;
  const url = desk.replace(/\/api\/internal\/vendor-desk$/, "/api/internal/phone-verify");
  const body = JSON.stringify({ from, text: text.slice(0, 2000), ...(name.trim() ? { name: name.trim().slice(0, 200) } : {}) });
  try {
    const response = await fetcher(url, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${await vendorDeskToken(process.env.TANY_VENDOR_DESK_SECRET ?? "", body, Date.now(), VERIFY_AUDIENCE)}` },
      body,
      signal: AbortSignal.timeout(4_000),
    });
    if (!response.ok) {
      console.warn(`phone verify: HTTP ${response.status}`);
      return null;
    }
    const data = ((await response.json()) as { data?: unknown }).data as TanyVerify | undefined;
    if (!data || typeof data !== "object") return null;
    return data.matched === true && typeof data.reply === "string" ? { matched: true, reply: data.reply.slice(0, 1000) } : { matched: false };
  } catch (error) {
    console.warn(`phone verify: ${error instanceof Error ? error.name : "failed"}`);
    return null;
  }
}
