/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { createHarness, dummyPayload, signedWebhookHeaders } = require("./messaging-test-helpers.cjs");

async function main() {
  const h = createHarness({ seedFixtures: false, linkedIdentity: false, entitledBusinesses: false });
  const { vendorReply, vendorMenu } = h.load("lib/messaging/vendor-assistant.ts");
  const { normalizeReply } = h.load("lib/messaging/replies.ts");
  const ask = text => vendorReply({ type: "text", text });

  // Questions get the matching published fact.
  for (const [question, expected] of [
    ["How much does it cost?", /₹2,999/], ["price for restaurant", /₹2,999/], ["Is there a free plan", /Free plan/],
    ["how do I create my shop page", /sign up/i], ["I want to register", /sign up/i],
    ["I have a small restaurant", /TanyEats/], ["do you support kirana stores", /TanyRetail/], ["can I import from Tally?", /Tally/],
    ["I sell used cars", /TanyMotos/], ["taxi business", /TanyCabs/], ["What is Tany?", /own branded page/],
    ["I'm a woman entrepreneur, any discount?", /Tany Rise/], ["OTP not coming", /works for 5 minutes/], ["my code didn't arrive", /works for 5 minutes/], ["can’t log in", /works for 5 minutes/],
    ["I want a refund", /7 days/], ["should I leave Swiggy", /marketplaces/], ["do I need to install an app", /nothing to install/i],
    ["do you have something for pharmacy", /not available yet/], ["where is my order", /contact that business/], ["my dashboard has a problem", /80726 56887/], ["I want to talk to a person", /80726 56887/],
  ]) assert.match(ask(question).body, expected, question);

  // Greetings open the topics; an unknown question is never guessed at.
  for (const hello of ["Hi", "hello tany!", "", "Thanks", "Vanakkam"]) assert.equal(ask(hello).body, vendorMenu().body, hello);
  assert.match(ask("எப்படி இருக்கீங்க").body, /don't have an answer/);
  assert.match(ask("what is the capital of France").body, /don't have an answer/);
  assert.match(vendorReply({ type: "unsupported", text: "" }).body, /only read text/);
  assert.match(ask("482913").body, /don't send your code/);

  // Every topic opens, and every reply is valid for WhatsApp (nothing is cut down to plain text).
  const menu = vendorMenu();
  assert.equal(menu.type, "list");
  const rows = menu.sections[0].rows;
  assert.equal(rows.length, 10);
  for (const row of rows) {
    const reply = vendorReply({ type: "list", text: row.title, selectionId: row.id });
    assert.equal(normalizeReply(reply).type, "buttons", row.title);
  }
  assert.equal(vendorReply({ type: "button", text: "More topics", selectionId: "tany_topics" }).type, "list");
  assert.doesNotMatch(JSON.stringify(rows.map(row => vendorReply({ type: "list", text: "", selectionId: row.id }))), /add to cart|checkout|catalog/i);

  // Super Admin's changes (lib/messaging/vendor-assistant.ts): own automations first, built-ins can be reworded or switched off.
  const { vendorAutoReplyFrom, storedFrom, automationIssues, defaultVendorAutomations } = h.load("lib/messaging/vendor-assistant.ts");
  assert.deepEqual(storedFrom(vendorAutoReplyFrom(null)), { automations: [] }, "nothing is saved until something changes");
  const own = { id: "c_abc123", name: "Payments", hint: "", keywords: ["razorpay", "payout"], answer: "Payouts reach your bank in 2 days.", enabled: true, inMenu: false, builtIn: false };
  const edited = vendorAutoReplyFrom({ welcome: "Vanakkam from Tany!", automations: [own, { id: "pricing", answer: "See https://tany.in/pricing" }, { id: "rise", enabled: false }] });
  const askWith = text => vendorReply({ type: "text", text }, edited);
  assert.equal(askWith("when is my razorpay payout").body, own.answer);
  assert.equal(askWith("price?").body, "See https://tany.in/pricing");
  assert.doesNotMatch(askWith("tany rise for women").body, /50% off/, "a switched-off answer is not sent");
  assert.equal(askWith("hi").body, "Vanakkam from Tany!");
  assert.match(vendorReply({ type: "text", text: "razorpay" }).body, /don't have an answer|Tany/, "the defaults are untouched");
  const roundTrip = vendorAutoReplyFrom(storedFrom(edited));
  assert.deepEqual(roundTrip, edited, "saving keeps exactly what was edited");
  assert.ok(!vendorAutoReplyFrom({ automations: [{ id: "c_bad!", builtIn: false, name: "x", answer: "y", keywords: ["z"] }] }).automations.some(a => a.id === "c_bad!"), "malformed ids are ignored");
  assert.match(automationIssues({ ...own, keywords: ["price"], inMenu: false }, [{ ...own, id: "c_other1", keywords: ["price"] }])[0], /already a keyword/);
  assert.match(automationIssues({ ...own, inMenu: true }, defaultVendorAutomations()).join(" "), /holds 10 rows/, "the menu never passes WhatsApp's ten rows");

  // Through the webhook: one answer, no shop flow, no customer record, no subscription needed.
  h.seed("businesses/tany-platform", { name: "Tany", vertical: "platform", whatsappPhoneNumberId: "TEST_PHONE_NUMBER_ID", active: true });
  const { POST } = h.load("app/api/whatsapp/webhook/route.ts");
  const post = async (id, change) => {
    const payload = dummyPayload(id);
    Object.assign(payload.entry[0].changes[0].value.messages[0], change);
    const response = await POST({ text: async () => JSON.stringify(payload), headers: new Headers(signedWebhookHeaders(payload)) });
    return response.status;
  };
  const { info, error } = console;
  console.info = console.error = () => {};
  try {
    assert.equal(await post("wamid.price", { text: { body: "price?" } }), 200);
    assert.equal(h.sends.length, 1);
    assert.equal(h.sends[0].to, "919999999999");
    assert.match(h.sends[0].reply.body, /₹2,999/);
    assert.equal(await post("wamid.price", { text: { body: "price?" } }), 200);
    assert.equal(h.sends.length, 1, "Meta's repeat delivery is not answered twice");
    assert.equal(await post("wamid.like", { type: "reaction", text: undefined }), 200);
    assert.equal(h.sends.length, 1, "a reaction is not answered");
    assert.equal(await post("wamid.code", { text: { body: "my code is 482913 not working" } }), 200);
    assert.equal(h.sends.length, 2);
    h.failNextSend();
    assert.equal(await post("wamid.retry", { text: { body: "hi" } }), 500);
    assert.equal(await post("wamid.retry", { text: { body: "hi" } }), 200);
    assert.equal(h.sends.length, 3, "a failed answer is sent when Meta retries");
    h.seed("businesses/tany-platform", { name: "Tany", vertical: "platform", whatsappPhoneNumberId: "TEST_PHONE_NUMBER_ID", active: true, settings: { vendorAutoReply: { automations: [{ id: "c_pay001", builtIn: false, name: "Payments", keywords: ["payout"], answer: "Saved by Super Admin.", enabled: true }] } } });
    assert.equal(await post("wamid.payout", { text: { body: "when is my payout" } }), 200);
    assert.equal(h.sends.at(-1).reply.body, "Saved by Super Admin.", "Super Admin's saved answer is what vendors get");
  } finally { console.info = info; console.error = error; }
  const stored = [...h.documents.entries()];
  assert.ok(stored.some(([key]) => key.startsWith("messages/")));
  assert.ok(!stored.some(([key]) => /^(customers|conversations|whatsapp_link_sessions|carts|orders)\//.test(key)), "no shop records are made");
  assert.doesNotMatch(JSON.stringify(stored), /482913/, "a pasted code is not stored");

  // The sender is not a shop: it has no product, and the shop lookup refuses it.
  const { getEnabledProducts } = h.load("lib/subscriptions/entitlements.ts");
  assert.deepEqual(await getEnabledProducts("tany-platform"), []);
  const { findBusinessByPhoneNumberId } = h.load("lib/messaging/business.ts");
  await assert.rejects(findBusinessByPhoneNumberId("TEST_PHONE_NUMBER_ID"));
  const { isPlatformBusiness } = h.load("lib/messaging/platform-business.ts");
  assert.ok(!isPlatformBusiness({ id: "tany-platform", vertical: "retail" }) && !isPlatformBusiness({ id: "other", vertical: "platform" }), "both the id and the kind must match");
  const { isProductTestBusiness, productTestEntryPath } = h.load("lib/admin/product-test-tenants.ts");
  assert.ok(!isProductTestBusiness("tany-platform") && productTestEntryPath("tany-platform") === null, "no public entry link opens it");
  console.log("PASS Tany sender: published answers, no guesses, one reply per message, no stored codes, not a shop.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
