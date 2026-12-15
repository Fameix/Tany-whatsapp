/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { createHarness } = require("./messaging-test-helpers.cjs");

async function main() {
  const h = createHarness({ seedFixtures: false });
  const { signIntegrationAccess } = h.load("lib/integration/access.ts");
  const { integrationResponse } = h.load("lib/integration/http.ts");
  const { sendSignInCode } = h.load("lib/integration/sign-in-code.ts");
  const { WhatsAppOtpUnavailableError } = h.load("lib/auth/whatsapp-otp.ts");
  process.env.MESSAGING_SERVICE_SECRET = "integration-test-key-".repeat(3);
  const sender = { businessId: "tany", phoneNumberId: "111", template: { name: "sign_in", language: "en" } };
  const sent = [];
  const deps = { sender: async () => sender, deliver: async (...args) => { sent.push(args); } };
  const good = { phone: "+919876543210", code: "012345" };
  const call = async (input, use = deps, businessId = "tany", tokenFor = "tany") => {
    const token = await signIntegrationAccess(process.env.MESSAGING_SERVICE_SECRET, { kind: "business", businessId: tokenFor });
    const request = new Request("http://localhost/x", { method: "POST", headers: { authorization: `Bearer ${token}` } });
    const response = await integrationResponse(request, { kind: "business", businessId }, () => sendSignInCode(businessId, input, use));
    return { status: response.status, body: await response.json() };
  };

  assert.deepEqual(await call(good), { status: 200, body: { version: 1, data: { sent: true } } });
  assert.deepEqual(sent, [[sender, "+919876543210", "012345"]]);
  // Another business's credential cannot send from this number.
  assert.equal((await call(good, deps, "tany", "other")).status, 401);
  for (const bad of [{ ...good, phone: "+14155550123" }, { ...good, code: "12345" }, { ...good, code: "abcdef" }, { ...good, extra: 1 }, null]) assert.equal((await call(bad)).status, 400);
  assert.equal(sent.length, 1);
  const none = await call(good, { ...deps, sender: async () => { throw new WhatsAppOtpUnavailableError("NO_AUTH_TEMPLATE"); } });
  assert.deepEqual(none, { status: 409, body: { error: "NO_AUTH_TEMPLATE" } });
  const refused = await call(good, { ...deps, deliver: async () => { throw new Error("private detail 012345"); } });
  assert.deepEqual(refused, { status: 502, body: { error: "SEND_FAILED" } });
  console.log("Integration sign-in code tests passed.");
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
