/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { createHarness } = require("./messaging-test-helpers.cjs");

async function main() {
  const h = createHarness({ seedFixtures: false });
  const { signIntegrationAccess } = h.load("lib/integration/access.ts");
  const { integrationResponse } = h.load("lib/integration/http.ts");
  const { sendSignInCode, signInCodeStatus } = h.load("lib/integration/sign-in-code.ts");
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

  // Status: reports the sender without sending; unreadable parts are null, and a missing sender is an answer, not an error.
  const number = { name: "Tany", phone: "+91 98765 43210", status: "approved", quality: "high" };
  const last7Days = { sent: 1, delivered: 2, read: 3, failed: 0 };
  const asked = [];
  const statusDeps = { sender: async () => ({ ...sender, businessId: "shared", shared: true }), number: async id => { asked.push(id); return number; }, deliveries: async id => { asked.push(id); return last7Days; } };
  assert.deepEqual(await signInCodeStatus("tany", statusDeps), { ready: true, problem: null, sender: "shared", template: sender.template, number, last7Days });
  assert.deepEqual(asked, ["shared", "shared"], "the number and counts are the actual sender's");
  const partial = await signInCodeStatus("tany", { ...statusDeps, number: async () => { throw new Error("Meta down"); } });
  assert.equal(partial.ready, true);
  assert.equal(partial.number, null);
  const missing = await signInCodeStatus("tany", { ...statusDeps, sender: async () => { throw new WhatsAppOtpUnavailableError("NOT_CONNECTED"); } });
  assert.deepEqual([missing.ready, missing.problem, missing.number], [false, "NOT_CONNECTED", null]);
  await assert.rejects(signInCodeStatus("tany", { ...statusDeps, sender: async () => { throw new Error("database down"); } }));
  assert.equal(sent.length, 1, "status sends nothing");
  const { GET } = h.load("app/api/integration/v1/businesses/[businessId]/sign-in-code/route.ts");
  assert.equal((await GET(new Request("http://localhost/x"), { params: Promise.resolve({ businessId: "tany" }) })).status, 401);
  console.log("Integration sign-in code tests passed.");
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
