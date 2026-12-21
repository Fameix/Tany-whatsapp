import { buttonReply, listReply } from "@/lib/messaging/replies";
import type { TanyAccount, TanyPayLink, TanyShop } from "@/lib/messaging/tany-account";
import type { IncomingMessageInput, MessagingReply } from "@/lib/messaging/types";
import { LIMITS, VENDOR_MENU_ID, vendorMenuRows, vendorTopicId, type VendorAutoReply } from "@/lib/messaging/vendor-assistant";

/**
 * Answers about a vendor's own Tany account, from live data (Tany's vendor desk). Pure: the account is read before and
 * handed in, so every answer can be tested. Decision order, also in docs/vendor-auto-reply.md:
 *
 *  1. A tap on an account row or button (ids start with tany_acct_ or tany_pay) → that answer.
 *  2. A greeting from a known number → the menu with the account rows first and a one-line status.
 *  3. A question about the sender's plan, billing, payment, orders or store link → that answer, if the number is known;
 *     a plain "this number is not linked" if it is not.
 *  4. Anything else → null, and the general auto-reply (vendor-assistant.ts) answers.
 *
 * Billing, prices and payment links go to owners only; staff get the store link, the plan name and open orders.
 */

export type AccountStep =
  | { kind: "reply"; reply: MessagingReply }
  /** Ask Tany for a payment link, then answer with payLinkReply. */
  | { kind: "pay"; dealerId: string; plan: "starter" | "growth" | "pro"; cycle: "monthly" | "yearly"; shopName: string }
  | null;

export const ACCOUNT_IDS = { plan: "tany_acct_plan", pay: "tany_acct_pay", orders: "tany_acct_orders", store: "tany_acct_store" } as const;
const payShopId = (dealerId: string) => `tany_pay_shop:${dealerId}`;
const payPlanId = (dealerId: string, plan: string, cycle: string) => `tany_pay:${dealerId}:${plan}:${cycle === "yearly" ? "y" : "m"}`;
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PAY_SHOP = new RegExp(`^tany_pay_shop:(${UUID})$`);
const PAY_PLAN = new RegExp(`^tany_pay:(${UUID}):(starter|growth|pro):(m|y)$`);

// Questions, matched on the lower-cased message. Each list is the whole rule: keep docs/vendor-auto-reply.md in step.
const ASKS = {
  // A problem with a payment is a billing question, asked before "pay" so "payment failed" is not taken as "I want to pay".
  problem: /\b(payment (failed|issue|problem|declined|not working)|card (failed|declined)|charged twice|why .*offline|store (is )?(offline|down))\b/,
  pay: /\b(pay(ment)?|upgrade|renew(al)?|subscribe|buy (a )?plan|change (my )?plan|payment link)\b/,
  plan: /\b(my (plan|account|subscription|billing|trial)|plan (status|details|expir\w*|end\w*)|subscription|billing|trial|expir\w*|valid(ity)?|due date|paid (till|until|through)|when .*(end|expire)|account status|payment (failed|issue|problem)|why .*offline|store (is )?(offline|down))\b/,
  orders: /\b(my orders|orders? today|today'?s orders|new orders|pending orders|open orders|how many orders|sales today|orders count)\b/,
  store: /\b(my (store|shop|page|website|menu|site) ?(link|url|address)?|store link|shop link|website link|menu link|share link|my link)\b/,
  // Generic price questions: a known owner gets their own prices; anyone else the general answer.
  prices: /\b(price|prices|pricing|cost|how much|charges?|fees?|rate)\b/,
} as const;

const SHORT_NAME = 40;
const shopName = (shop: TanyShop) => (shop.name.length > SHORT_NAME ? `${shop.name.slice(0, SHORT_NAME - 1)}…` : shop.name);
/** ₹ with Indian digit grouping (1,23,456), without relying on Intl data in the Worker. */
export const rupees = (amount: number) => {
  const [whole] = String(Math.round(amount)).split(".");
  const last3 = whole.slice(-3);
  const rest = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `₹${rest ? `${rest},${last3}` : last3}`;
};
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2027-01-12" → "12 Jan 2027". */
export const day = (iso: string | null | undefined) => {
  const m = iso ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso) : null;
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : "";
};
const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

const owned = (account: Extract<TanyAccount, { known: true }>) => account.shops.filter(s => s.role === "owner" && s.billing);
const nextButtons = (config: VendorAutoReply, first?: { id: string; title: string }) => {
  const team = config.automations.some(a => a.id === "team" && a.enabled);
  return [...(first ? [first] : []), { id: VENDOR_MENU_ID, title: "More topics" }, ...(team ? [{ id: vendorTopicId("team"), title: "Talk to our team" }] : [])].slice(0, 3);
};
const answer = (body: string, config: VendorAutoReply, first?: { id: string; title: string }): MessagingReply =>
  buttonReply({ body: body.slice(0, 1024), buttons: nextButtons(config, first) });
const PAY_BUTTON = { id: ACCOUNT_IDS.pay, title: "Pay or change plan" };

/** One owner's plan and billing, in plain words. Every figure comes from Tany. */
export function planLines(shop: TanyShop): string {
  const head = `*${shopName(shop)}* (${shop.product})`;
  const b = shop.billing;
  if (!b) return `${head}\nPlan: ${shop.plan.label}. Billing is handled by the owner.`;
  const until = day(b.accessUntil);
  const lines: string[] = [];
  switch (b.phase) {
    case "free":
      lines.push("Plan: Free. It never expires and needs no payment.");
      break;
    case "pilot":
      lines.push(`Plan: ${shop.plan.label}, free as a pilot until ${until} (${days(b.daysLeft)} left). Nothing to pay before then.`);
      break;
    case "legacy":
      lines.push(`Plan: ${shop.plan.label}. Your account is from before billing started, so there is nothing to pay.`);
      break;
    case "trial":
      lines.push(`Plan: ${shop.plan.label}, free trial. ${days(b.daysLeft)} left, until ${until}.`);
      lines.push(b.hasPaymentMethod ? `Payment method added: the first charge is on ${until}.` : `No payment method yet. Add one before ${until} to keep your store online.`);
      break;
    case "active":
      lines.push(`Plan: ${shop.plan.label}, billed ${shop.plan.cycle === "yearly" ? "yearly" : "monthly"}. Paid until ${until} (${days(b.daysLeft)} left).`);
      if (!b.cancelling) lines.push(b.hasPaymentMethod ? `It renews by itself on ${until}.` : `Auto-renew is not set up. Pay before ${until} to keep your store online.`);
      break;
    case "grace":
      lines.push(`Plan: ${shop.plan.label}. Your paid period ended on ${until} and the renewal payment has not gone through yet.`);
      lines.push("Your store stays online for up to 3 days while Razorpay tries again. Pay now so it does not go offline.");
      break;
    case "suspended":
      lines.push(`Your store is offline: the ${shop.plan.label} plan ended on ${until}. Pay to bring it back online straight away.`);
      break;
  }
  if (b.paymentIssue && b.phase !== "grace") lines.push("Your last renewal payment failed. Razorpay tries again by itself; pay or update your card to be safe.");
  if (b.cancelling && b.phase !== "suspended") lines.push(`You cancelled the plan. Your store stays online until ${until}, then goes offline.`);
  if (b.nextPlan) lines.push(`Changing to ${b.nextPlan.label}${b.nextPlan.startsOn ? ` on ${day(b.nextPlan.startsOn)}` : ""}.`);
  return `${head}\n${lines.join("\n")}`;
}

const priceLines = (shop: TanyShop) =>
  (shop.prices ?? []).map(p => `• ${p.label}: ${rupees(p.monthly)} a month, or ${rupees(p.yearly)} a year`).join("\n");

/** The one-line status under the greeting. */
function statusLine(shop: TanyShop): string {
  const b = shop.billing;
  const orders = shop.orders && shop.orders.waiting ? ` ${shop.orders.waiting} new ${shop.orders.waiting === 1 ? "order is" : "orders are"} waiting for you.` : "";
  if (!b) return `You're on the ${shop.plan.label} plan.${orders}`;
  if (b.phase === "suspended") return `Your store is offline: the plan ended on ${day(b.accessUntil)}.${orders}`;
  if (b.phase === "grace" || b.paymentIssue) return `Your last payment did not go through. Tap "Plan and billing".${orders}`;
  if (b.phase === "trial") return `Free trial: ${days(b.daysLeft)} left.${orders}`;
  if (b.phase === "active" && b.cancelling) return `Your plan ends on ${day(b.accessUntil)}.${orders}`;
  return `You're on the ${shop.plan.label} plan.${orders}`;
}

function greeting(account: Extract<TanyAccount, { known: true }>, config: VendorAutoReply): MessagingReply {
  const first = account.shops[0];
  const more = account.shops.length > 1 ? ` and ${account.shops.length - 1} more` : "";
  const isOwner = owned(account).length > 0;
  const rows = [
    ...(isOwner ? [{ id: ACCOUNT_IDS.plan, title: "Plan and billing", description: "Your plan, dates and payments" }, { id: ACCOUNT_IDS.pay, title: "Pay or change plan", description: "Pay on Razorpay, right here in WhatsApp" }] : []),
    ...(account.shops.some(s => s.orders) ? [{ id: ACCOUNT_IDS.orders, title: "Today's orders", description: "New and open orders right now" }] : []),
    { id: ACCOUNT_IDS.store, title: "My store link", description: "The link to share with customers" },
  ];
  const topics = vendorMenuRows(config).filter(r => r.id !== vendorTopicId("pricing") || !isOwner).slice(0, LIMITS.menu - rows.length);
  const body = `Hello, ${shopName(first)}${more}! ${statusLine(first)}\n\nChoose below, or type your question.`;
  return listReply({ body, buttonText: "See options", sections: [{ title: "Your account", rows }, ...(topics.length ? [{ title: "About Tany", rows: topics }] : [])] });
}

function planAnswer(account: Extract<TanyAccount, { known: true }>, config: VendorAutoReply): MessagingReply {
  const mine = owned(account);
  if (!mine.length) return answer(`${account.shops.map(planLines).join("\n\n")}\n\nOnly the owner can see payments and change the plan.`, config);
  return answer(mine.map(planLines).join("\n\n"), config, PAY_BUTTON);
}

function pricesAnswer(account: Extract<TanyAccount, { known: true }>, config: VendorAutoReply): MessagingReply | null {
  const shop = owned(account)[0];
  if (!shop?.prices?.length) return null;
  const current = shop.billing?.phase === "free" ? "You're on the Free plan." : `You're on ${shop.plan.label}.`;
  return answer(`*${shop.product} prices for ${shopName(shop)}*\n${priceLines(shop)}\n\nPrices include all features of each plan. A year costs less than 12 months. ${current}`, config, PAY_BUTTON);
}

function chooseShop(account: Extract<TanyAccount, { known: true }>, config: VendorAutoReply): MessagingReply {
  const mine = owned(account);
  if (!mine.length) return answer("Only the owner can pay for a Tany plan, from the number they sign in with. Please ask your store's owner.", config);
  if (mine.length === 1) return choosePlan(mine[0], config);
  return listReply({
    body: "Which business do you want to pay for?",
    buttonText: "Choose business",
    sections: [{ title: "Your businesses", rows: mine.slice(0, 10).map(s => ({ id: payShopId(s.id), title: s.name.slice(0, 24), description: `${s.product} · ${s.plan.label}` })) }],
  });
}

function choosePlan(shop: TanyShop, config: VendorAutoReply): MessagingReply {
  if (!shop.prices?.length || !shop.billing) return answer("Only the owner can pay for a Tany plan, from the number they sign in with.", config);
  const b = shop.billing;
  const note =
    b.phase === "active" && !b.cancelling
      ? `You're on ${shop.plan.label}, paid until ${day(b.accessUntil)}. A bigger plan starts now; a smaller one starts when this period ends.`
      : b.phase === "trial"
        ? `Your free trial runs until ${day(b.accessUntil)}. Nothing is charged before then.`
        : b.phase === "grace" || b.phase === "suspended"
          ? "Pay now to keep your store online."
          : "Choose a plan. You'll pay on Razorpay's secure page.";
  const rows = shop.prices.flatMap(p => [
    { id: payPlanId(shop.id, p.plan, "monthly"), title: `${p.label} monthly`.slice(0, 24), description: `${rupees(p.monthly)} a month` },
    { id: payPlanId(shop.id, p.plan, "yearly"), title: `${p.label} yearly`.slice(0, 24), description: `${rupees(p.yearly)} a year` },
  ]);
  return listReply({ body: `*${shopName(shop)}* (${shop.product})\n${note}`, buttonText: "Choose plan", sections: [{ title: "Plans", rows }] });
}

function ordersAnswer(account: Extract<TanyAccount, { known: true }>, config: VendorAutoReply): MessagingReply {
  const shops = account.shops.filter(s => s.orders);
  if (!shops.length) return answer("Orders are for TanyEats, TanyRetail and TanyExpert stores. Your business doesn't take orders on Tany.", config);
  const lines = shops.map(s => {
    const o = s.orders!;
    return `*${shopName(s)}*\nToday so far: ${o.today} ${o.today === 1 ? "order" : "orders"}\nOpen now: ${o.open}${o.waiting ? ` (${o.waiting} waiting for you to accept)` : ""}`;
  });
  return answer(`${lines.join("\n\n")}\n\nOpen them in Tany: ${shops[0].orders!.ordersUrl}`, config);
}

function storeAnswer(account: Extract<TanyAccount, { known: true }>, config: VendorAutoReply): MessagingReply {
  const lines = account.shops.map(s => `*${shopName(s)}* (${s.product})\n${s.storeUrl}`);
  return answer(`${lines.join("\n\n")}\n\nShare it on your WhatsApp status, Instagram bio and Google profile.`, config);
}

const notLinked = (config: VendorAutoReply) =>
  answer("This WhatsApp number isn't linked to a Tany account. Message us from the number you sign in to Tany with, or sign up free at https://tany.in.", config);
const unreachable = (config: VendorAutoReply) =>
  answer("I can't open your account right now. Please try again in a minute, or open Tany at https://app.tany.in.", config);

const normalise = (text: string) => text.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim().slice(0, 1000);
const GREETING = /^(?:hi+|hello|hey|hai|vanakkam|namaste|start|menu|help)\b[\s!.]*(?:tany|team|sir|madam)?[\s!.]*$/;

/**
 * What to do with one message, given who sent it. `account` is null when Tany could not be asked: account questions then
 * get a "try again" answer and everything else falls through to the general auto-reply.
 */
export function accountStep(input: Pick<IncomingMessageInput, "type" | "text" | "selectionId">, account: TanyAccount | null, config: VendorAutoReply): AccountStep {
  const known = account?.known ? account : null;
  const id = input.selectionId ?? "";
  if (id.startsWith("tany_acct_") || id.startsWith("tany_pay")) {
    if (!account) return { kind: "reply", reply: unreachable(config) };
    if (!known) return { kind: "reply", reply: notLinked(config) };
    if (id === ACCOUNT_IDS.plan) return { kind: "reply", reply: planAnswer(known, config) };
    if (id === ACCOUNT_IDS.pay) return { kind: "reply", reply: chooseShop(known, config) };
    if (id === ACCOUNT_IDS.orders) return { kind: "reply", reply: ordersAnswer(known, config) };
    if (id === ACCOUNT_IDS.store) return { kind: "reply", reply: storeAnswer(known, config) };
    const shopPick = PAY_SHOP.exec(id);
    const planPick = PAY_PLAN.exec(id);
    const shop = owned(known).find(s => s.id === (shopPick?.[1] ?? planPick?.[1]));
    if (!shop) return { kind: "reply", reply: chooseShop(known, config) };
    if (shopPick) return { kind: "reply", reply: choosePlan(shop, config) };
    if (planPick) return { kind: "pay", dealerId: shop.id, plan: planPick[2] as "starter" | "growth" | "pro", cycle: planPick[3] === "y" ? "yearly" : "monthly", shopName: shopName(shop) };
    return { kind: "reply", reply: chooseShop(known, config) };
  }
  if (input.selectionId || input.type !== "text") return null;

  const text = normalise(input.text);
  if (!text) return null;
  if (GREETING.test(text)) return known ? { kind: "reply", reply: greeting(known, config) } : null;
  const asks = (key: keyof typeof ASKS) => ASKS[key].test(text);
  const personal = asks("problem") || asks("pay") || asks("plan") || asks("orders") || asks("store");
  // "my plan", "my orders": clearly about an account. "Is there a free trial?" from a new number is a general question.
  const aboutMine = personal && /\b(my|mine|our)\b/.test(text);
  if (!known) {
    if (aboutMine) return { kind: "reply", reply: account ? notLinked(config) : unreachable(config) };
    return null;
  }
  if (asks("problem")) return { kind: "reply", reply: planAnswer(known, config) };
  if (asks("pay")) return { kind: "reply", reply: chooseShop(known, config) };
  if (asks("orders")) return { kind: "reply", reply: ordersAnswer(known, config) };
  if (asks("store")) return { kind: "reply", reply: storeAnswer(known, config) };
  if (asks("plan")) return { kind: "reply", reply: planAnswer(known, config) };
  if (asks("prices")) {
    const reply = pricesAnswer(known, config);
    if (reply) return { kind: "reply", reply };
  }
  return null;
}

/** The answer once Tany has made (or refused) the payment link. */
export function payLinkReply(link: TanyPayLink | null, shop: string, config: VendorAutoReply): MessagingReply {
  if (!link) return answer("I couldn't make the payment link just now. Please choose the plan again in a minute, or pay from Settings → Billing at https://app.tany.in.", config, PAY_BUTTON);
  if (!link.ok) return answer(link.message, config);
  const per = link.cycle === "yearly" ? "a year" : "a month";
  const when = link.firstChargeOn
    ? `Nothing is charged today. The first charge of ${rupees(link.amount)} is on ${day(link.firstChargeOn)}, when your current period ends.`
    : `${rupees(link.amount)} is charged when you confirm.`;
  const body = `*${link.plan} plan for ${shop}*\n${rupees(link.amount)} ${per}, renews by itself, cancel any time in Tany.\n\n${when}\n\nTap below to pay on Razorpay's secure page. Your plan updates in Tany by itself once Razorpay confirms: send *my plan* afterwards to see it. The link works for this plan only.`;
  return { type: "cta_url", body, title: "Pay on Razorpay", url: link.url };
}

