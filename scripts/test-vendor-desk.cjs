/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { createHmac, createHash } = require("node:crypto");
const { createHarness } = require("./messaging-test-helpers.cjs");

const SHOP = "11111111-1111-4111-8111-111111111111";
const SHOP2 = "22222222-2222-4222-8222-222222222222";
const prices = [
  { plan: "starter", label: "Starter", monthly: 1499, yearly: 16489 },
  { plan: "growth", label: "Growth", monthly: 1999, yearly: 21989 },
  { plan: "pro", label: "Pro", monthly: 2999, yearly: 32989 },
];
const billing = (over = {}) => ({ phase: "active", accessUntil: "2027-01-12", daysLeft: 22, hasPaymentMethod: true, paymentIssue: false, cancelling: false, nextPlan: null, billingUrl: "https://app.tany.in/settings/billing", ...over });
const shop = (over = {}) => ({
  id: SHOP, name: "Anna Mess", product: "TanyEats", role: "owner", storeUrl: "https://annamess.tany.in/",
  plan: { key: "growth", label: "Growth", cycle: "monthly" }, billing: billing(), prices,
  orders: { today: 14, open: 3, waiting: 1, ordersUrl: "https://app.tany.in/orders" }, ...over,
});
const owner = (over = {}) => ({ known: true, shops: [shop(over)] });

async function main() {
  const h = createHarness({ seedFixtures: false, linkedIdentity: false, entitledBusinesses: false });
  const { accountStep, payLinkReply, planLines, rupees, day, ACCOUNT_IDS } = h.load("lib/messaging/vendor-account-replies.ts");
  const { vendorAutoReplyFrom, vendorMenu } = h.load("lib/messaging/vendor-assistant.ts");
  const { normalizeReply } = h.load("lib/messaging/replies.ts");
  const { vendorDeskToken, tanyAccount, tanyPayLink, vendorDeskUrl, tanyPhoneVerify, looksLikeSignInCode } = h.load("lib/messaging/tany-account.ts");
  const config = vendorAutoReplyFrom(null);
  const text = (t, account) => accountStep({ type: "text", text: t }, account, config);
  const tap = (id, account) => accountStep({ type: "list", text: "", selectionId: id }, account, config);
  const body = step => step.reply.body;
  const valid = reply => assert.equal(normalizeReply(reply).type, reply.type, `${reply.type} must stay valid for WhatsApp: ${reply.body}`);

  // Money and dates are written the Indian way, without Intl.
  assert.equal(rupees(1499), "₹1,499");
  assert.equal(rupees(123456), "₹1,23,456");
  assert.equal(rupees(32989), "₹32,989");
  assert.equal(day("2027-01-12"), "12 Jan 2027");

  // A known owner's greeting: their name, a status line, their account first, and still valid for WhatsApp.
  const hello = text("Hi", owner());
  assert.equal(hello.kind, "reply");
  assert.equal(hello.reply.type, "list");
  assert.match(body(hello), /^Hello, Anna Mess! You're on the Growth plan\. 1 new order is waiting/);
  assert.deepEqual(hello.reply.sections[0].rows.map(r => r.id), [ACCOUNT_IDS.plan, ACCOUNT_IDS.pay, ACCOUNT_IDS.orders, ACCOUNT_IDS.store]);
  assert.ok(hello.reply.sections.flatMap(s => s.rows).length <= 10);
  assert.ok(!hello.reply.sections[1].rows.some(r => r.id === "tany_topic_pricing"), "owners see their own prices, not the general price list");
  valid(hello.reply);
  // Unknown numbers and an unreachable Tany get the general menu.
  assert.equal(text("Hi", { known: false }), null);
  assert.equal(text("Hi", null), null);

  // Plan and billing, phase by phase: every figure from the account.
  assert.match(planLines(shop()), /Paid until 12 Jan 2027 \(22 days left\)\.\nIt renews by itself on 12 Jan 2027\./);
  assert.match(planLines(shop({ billing: billing({ phase: "trial", daysLeft: 9, hasPaymentMethod: false }) })), /free trial\. 9 days left, until 12 Jan 2027\.\nNo payment method yet\. Add one before 12 Jan 2027/);
  assert.match(planLines(shop({ billing: billing({ phase: "trial", daysLeft: 1 }) })), /1 day left.*\nPayment method added: the first charge is on 12 Jan 2027/);
  assert.match(planLines(shop({ billing: billing({ phase: "grace", daysLeft: 0 }) })), /renewal payment has not gone through yet\.\nYour store stays online for up to 3 days/);
  assert.match(planLines(shop({ billing: billing({ phase: "suspended" }) })), /Your store is offline: the Growth plan ended on 12 Jan 2027/);
  assert.match(planLines(shop({ billing: billing({ phase: "free" }) })), /Plan: Free\. It never expires/);
  assert.match(planLines(shop({ billing: billing({ cancelling: true }) })), /You cancelled the plan\. Your store stays online until 12 Jan 2027/);
  assert.doesNotMatch(planLines(shop({ billing: billing({ cancelling: true }) })), /renews by itself/);
  assert.match(planLines(shop({ billing: billing({ paymentIssue: true }) })), /last renewal payment failed/);
  assert.match(planLines(shop({ billing: billing({ nextPlan: { label: "Starter", startsOn: "2027-01-12" } }) })), /Changing to Starter on 12 Jan 2027/);
  for (const question of ["what is my plan", "when does my trial end", "subscription", "my billing", "payment failed?", "why is my store offline"]) {
    const step = text(question, owner());
    assert.equal(step?.kind, "reply", question);
    assert.match(body(step), /Anna Mess\* \(TanyEats\)\nPlan: Growth/, question);
    assert.equal(step.reply.buttons[0].title, "Pay or change plan", question);
    valid(step.reply);
  }
  assert.match(body(tap(ACCOUNT_IDS.plan, owner())), /Paid until 12 Jan 2027/);

  // Prices: a known owner gets their own product's prices from Tany; anyone else the general answer.
  const price = text("how much does it cost", owner());
  assert.match(body(price), /TanyEats prices for Anna Mess\*\n• Starter: ₹1,499 a month, or ₹16,489 a year/);
  assert.equal(text("how much does it cost", { known: false }), null);

  // Staff: the plan name and work facts, never billing, prices or payment.
  const staff = { known: true, shops: [shop({ role: "staff", billing: undefined, prices: undefined })] };
  assert.match(body(text("my plan", staff)), /Only the owner can see payments/);
  assert.match(body(text("pay", staff)), /Only the owner can pay/);
  assert.equal(text("price", staff), null);
  assert.ok(!text("Hi", staff).reply.sections[0].rows.some(r => r.id === ACCOUNT_IDS.pay));

  // Orders and store link.
  assert.match(body(text("how many orders today", owner())), /Today so far: 14 orders\nOpen now: 3 \(1 waiting for you to accept\)/);
  assert.match(body(text("send my store link", owner())), /https:\/\/annamess\.tany\.in\//);
  assert.match(body(text("my orders", { known: true, shops: [shop({ orders: undefined, product: "TanyMotos" })] })), /doesn't take orders/);

  // Paying: one business goes straight to the plans; several ask which first. Plans show their own prices.
  const plans = text("I want to pay", owner());
  assert.equal(plans.reply.type, "list");
  assert.deepEqual(plans.reply.sections[0].rows.map(r => r.description), ["₹1,499 a month", "₹16,489 a year", "₹1,999 a month", "₹21,989 a year", "₹2,999 a month", "₹32,989 a year"]);
  valid(plans.reply);
  const two = { known: true, shops: [shop(), shop({ id: SHOP2, name: "Anna Bakery", product: "TanyRetail" })] };
  const which = text("upgrade", two);
  assert.deepEqual(which.reply.sections[0].rows.map(r => r.id), [`tany_pay_shop:${SHOP}`, `tany_pay_shop:${SHOP2}`]);
  assert.match(body(tap(`tany_pay_shop:${SHOP2}`, two)), /Anna Bakery\* \(TanyRetail\)/);
  const pick = tap(`tany_pay:${SHOP}:pro:y`, owner());
  assert.deepEqual(pick, { kind: "pay", dealerId: SHOP, plan: "pro", cycle: "yearly", shopName: "Anna Mess" });
  // A row for a business the sender does not own (or a forged id) never asks for a link.
  assert.equal(tap(`tany_pay:${SHOP2}:pro:y`, owner()).kind, "reply");
  assert.equal(tap(`tany_pay:${SHOP}:scale:y`, owner()).kind, "reply");
  assert.equal(tap(`tany_pay:${SHOP}:pro:y`, staff).kind, "reply");

  // The payment link answer: a WhatsApp URL button to Razorpay, and when the money moves.
  const link = payLinkReply({ ok: true, url: "https://rzp.io/i/abc123", plan: "Pro", cycle: "yearly", amount: 32989, firstChargeOn: "2027-01-12" }, "Anna Mess", config);
  assert.equal(link.type, "cta_url");
  assert.equal(link.title, "Pay on Razorpay");
  assert.match(link.body, /Pro plan for Anna Mess\*\n₹32,989 a year/);
  assert.match(link.body, /Nothing is charged today\. The first charge of ₹32,989 is on 12 Jan 2027/);
  valid(link);
  assert.match(payLinkReply({ ok: true, url: "https://rzp.io/i/x", plan: "Growth", cycle: "monthly", amount: 1999, firstChargeOn: null }, "Anna Mess", config).body, /₹1,999 is charged when you confirm/);
  assert.match(payLinkReply({ ok: false, reason: "limited", message: "You asked for several payment links just now." }, "Anna Mess", config).body, /several payment links/);
  assert.match(payLinkReply(null, "Anna Mess", config).body, /couldn't make the payment link/);
  assert.equal(payLinkReply(null, "Anna Mess", config).buttons[0].title, "Pay or change plan");

  // Unknown numbers: personal questions get a clear answer, general ones the normal auto-reply.
  assert.match(body(text("what is my plan", { known: false })), /isn't linked to a Tany account/);
  assert.equal(text("is there a free trial", { known: false }), null);
  assert.equal(text("how do I pay", { known: false }), null);
  assert.match(body(tap(ACCOUNT_IDS.plan, { known: false })), /isn't linked/);
  // Tany unreachable: account questions say so, nothing is guessed.
  assert.match(body(text("my plan", null)), /can't open your account right now/);
  assert.match(body(tap(ACCOUNT_IDS.orders, null)), /can't open your account right now/);
  // Topic taps and other questions are left to the general auto-reply.
  assert.equal(tap("tany_topic_pricing", owner()), null);
  assert.equal(text("can I import from Tally?", owner()), null);
  assert.equal(accountStep({ type: "image", text: "" }, owner(), config), null);
  assert.ok(vendorMenu());

  // The signed request matches what Tany checks: HMAC of the payload, the endpoint's name, a body hash, a short life.
  const secret = "s".repeat(40);
  const bodyText = JSON.stringify({ action: "account", phone: "919999999999" });
  const token = await vendorDeskToken(secret, bodyText, Date.UTC(2026, 11, 21));
  const [payload, signature] = token.split(".");
  assert.equal(signature, createHmac("sha256", secret).update(payload).digest("base64url"));
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString());
  assert.equal(claims.aud, "tany-vendor-desk-v1");
  assert.equal(claims.body, createHash("sha256").update(bodyText).digest("base64url"));
  assert.equal(claims.exp, Math.floor(Date.UTC(2026, 11, 21) / 1000) + 60);

  // The client: not configured → no call; configured → signed POST with the number in the body only; failures → null.
  const saved = { url: process.env.TANY_APP_URL, secret: process.env.TANY_VENDOR_DESK_SECRET };
  delete process.env.TANY_APP_URL;
  let calls = 0;
  assert.equal(await tanyAccount("919999999999", async () => { calls++; return new Response("{}"); }), null);
  assert.equal(calls, 0);
  process.env.TANY_APP_URL = "https://app.tany.in/anything?x=1";
  process.env.TANY_VENDOR_DESK_SECRET = secret;
  assert.equal(vendorDeskUrl(), "https://app.tany.in/api/internal/vendor-desk");
  assert.equal(vendorDeskUrl({ TANY_APP_URL: "http://evil.example", TANY_VENDOR_DESK_SECRET: secret }), null);
  let seen;
  const account = await tanyAccount("919999999999", async (url, init) => { seen = { url, init }; return Response.json({ data: owner() }); });
  assert.equal(account.shops[0].name, "Anna Mess");
  assert.equal(seen.url, "https://app.tany.in/api/internal/vendor-desk");
  assert.ok(!seen.url.includes("9999"), "the number is never in the URL");
  assert.match(seen.init.headers.authorization, /^Bearer [\w-]+\.[\w-]+$/);
  assert.equal(JSON.parse(seen.init.body).phone, "919999999999");
  assert.equal(await tanyAccount("919999999999", async () => new Response("no", { status: 503 })), null);
  assert.equal(await tanyAccount("919999999999", async () => { throw new Error("timeout"); }), null);
  assert.equal(await tanyAccount("919999999999", async () => Response.json({ data: { shops: "x" } })), null);
  const paid = await tanyPayLink("919999999999", SHOP, "pro", "yearly", async (_url, init) => {
    assert.deepEqual(JSON.parse(init.body), { action: "pay", phone: "919999999999", dealerId: SHOP, plan: "pro", cycle: "yearly" });
    return Response.json({ data: { ok: true, url: "https://rzp.io/i/abc", plan: "Pro", cycle: "yearly", amount: 32989, firstChargeOn: null } });
  });
  assert.equal(paid.url, "https://rzp.io/i/abc");

  // "Verify with WhatsApp": only code-shaped messages go to Tany, signed for phone-verify (never accepted by the desk).
  assert.equal(looksLikeSignInCode("Verify my number for Anna Mess: K7QX-2M9P"), true);
  assert.equal(looksLikeSignInCode("k7qx 2m9p"), true);
  assert.equal(looksLikeSignInCode("Hi, my plan?"), false);
  assert.equal(looksLikeSignInCode("order 12345678"), false);
  let verifySeen;
  const verified = await tanyPhoneVerify("919999999999", "Verify my number for Anna Mess: K7QX-2M9P", "Priya", async (url, init) => {
    verifySeen = { url, init };
    return Response.json({ data: { matched: true, reply: "Thanks, your number is verified." } });
  });
  assert.deepEqual(verified, { matched: true, reply: "Thanks, your number is verified." });
  assert.equal(verifySeen.url, "https://app.tany.in/api/internal/phone-verify");
  assert.equal(JSON.parse(verifySeen.init.body).name, "Priya");
  const [vPayload] = verifySeen.init.headers.authorization.slice(7).split(".");
  assert.equal(JSON.parse(Buffer.from(vPayload, "base64url").toString()).aud, "tany-phone-verify-v1");
  assert.deepEqual(await tanyPhoneVerify("919999999999", "K7QX-2M9P", "Priya", async () => Response.json({ data: { matched: false } })), { matched: false });
  assert.equal(await tanyPhoneVerify("919999999999", "K7QX-2M9P", "Priya", async () => new Response("no", { status: 401 })), null);
  if (saved.url === undefined) delete process.env.TANY_APP_URL; else process.env.TANY_APP_URL = saved.url;
  if (saved.secret === undefined) delete process.env.TANY_VENDOR_DESK_SECRET; else process.env.TANY_VENDOR_DESK_SECRET = saved.secret;

  console.log("vendor desk tests passed");
}

main().catch(error => { console.error(error); process.exit(1); });
