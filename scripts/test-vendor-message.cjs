/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { createHarness } = require("./messaging-test-helpers.cjs");

async function main() {
  const h = createHarness({ seedFixtures: false });
  const { signIntegrationAccess } = h.load("lib/integration/access.ts");
  const { integrationResponse, IntegrationError } = h.load("lib/integration/http.ts");
  const { sendVendorMessage, vendorMessagePayload } = h.load("lib/integration/vendor-message.ts");
  const { vendorStarters } = h.load("lib/templates/vendor-templates.ts");
  process.env.MESSAGING_SERVICE_SECRET = "integration-test-key-".repeat(3);
  const starter = vendorStarters.eats.find(item => item.key === "eats_welcome_trial");
  const approved = { ...starter, language: "en", header: "", headerImage: "", footer: "", status: "approved", storedCategory: "utility" };
  const sent = [], stored = [];
  const deps = { number: async () => "111", templates: async () => [approved], deliver: async (...args) => { sent.push(args); return "wamid.1"; }, store: async (...args) => { stored.push(args); } };
  const good = { phone: "+919876543210", template: "eats_welcome_trial", parameters: ["Karthik", " Saravana\n Mess ", "Growth", "16 Jan 2027"] };
  const call = async (input, use = {}, tokenFor = "tany-platform") => {
    const token = await signIntegrationAccess(process.env.MESSAGING_SERVICE_SECRET, { kind: "business", businessId: tokenFor });
    const response = await integrationResponse(new Request("http://localhost/x", { method: "POST", headers: { authorization: `Bearer ${token}` } }), { kind: "business", businessId: "tany-platform" }, () => sendVendorMessage("tany-platform", input, "https://service.test", { ...deps, ...use }));
    return [response.status, (await response.json()).error ?? "sent"];
  };

  assert.deepEqual(await call(good), [200, "sent"]);
  assert.deepEqual(sent[0], ["111", { phone: good.phone, template: good.template, language: "en", parameters: ["Karthik", "Saravana Mess", "Growth", "16 Jan 2027"] }]);
  assert.equal(stored.length, 1);
  assert.deepEqual(vendorMessagePayload(sent[0][1]).template.components, [{ type: "body", parameters: sent[0][1].parameters.map(text => ({ type: "text", text })) }]);
  assert.equal(vendorMessagePayload(sent[0][1]).to, "919876543210");

  // A picture template is sent with a public link to its picture; one changed to a picture outside Tany can't be.
  const picture = "a".repeat(64);
  assert.deepEqual(await call(good, { templates: async () => [{ ...approved, headerImage: picture }] }), [200, "sent"]);
  const [, pictured] = sent.pop(); stored.pop();
  assert.deepEqual(vendorMessagePayload(pictured).template.components[0], { type: "header", parameters: [{ type: "image", image: { link: `https://service.test/api/public/template-images/${picture}` } }] });
  assert.equal(vendorMessagePayload(pictured).template.components.length, 2);

  assert.equal((await call(good, {}, "test-retail"))[0], 401);
  for (const bad of [{ ...good, phone: "+14155550123" }, { ...good, template: "tany_login_code" }, { ...good, parameters: ["", "a", "b", "c"] }, { ...good, parameters: "x" }, { ...good, extra: 1 }, null]) assert.equal((await call(bad))[0], 400);
  const withTemplate = over => ({ templates: async () => [{ ...approved, ...over }] });
  assert.deepEqual(await call(good, { templates: async () => [] }), [409, "TEMPLATE_NOT_APPROVED"]);
  assert.deepEqual(await call(good, withTemplate({ status: "pending" })), [409, "TEMPLATE_NOT_APPROVED"]);
  assert.deepEqual(await call(good, withTemplate({ storedCategory: "marketing" })), [409, "TEMPLATE_NOT_UTILITY"]);
  assert.deepEqual(await call({ ...good, parameters: ["one"] }), [409, "TEMPLATE_CHANGED"]);
  assert.deepEqual(await call(good, { number: async () => { throw new IntegrationError(409, "NOT_CONNECTED"); } }), [409, "NOT_CONNECTED"]);
  assert.equal(sent.length, 1, "nothing is sent when refused");
  assert.deepEqual(await call(good, { deliver: async () => { throw new IntegrationError(502, "SEND_UNKNOWN"); } }), [502, "SEND_UNKNOWN"]);
  const { error } = console; console.error = () => undefined;
  assert.deepEqual(await call(good, { store: async () => { throw new Error("database down"); } }), [200, "sent"], "a sent message is reported as sent");
  console.error = error;
  // A shop can't use the endpoint, even with its own credential.
  h.seed("businesses/shop", { name: "Shop", vertical: "retail", whatsappPhoneNumberId: "1", active: true });
  await assert.rejects(sendVendorMessage("shop", good, "https://service.test"), /NOT_PLATFORM_SENDER/);
  console.log("PASS vendor message endpoint");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
