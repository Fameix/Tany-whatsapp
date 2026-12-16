/* eslint-disable @typescript-eslint/no-require-imports */
// Sign-in entry points: business pages send people to that business's WhatsApp sign-in
// (/login?business=<id>); plain /login keeps the SMS form only where Twilio is configured and otherwise
// asks for the business link; the SMS API answers before touching the database when SMS can't send;
// "/" is the /admin redirect (no Cashfree clone). No database or network is used.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const twilio = { TWILIO_ACCOUNT_SID: "AC" + "0".repeat(32), TWILIO_AUTH_TOKEN: "local-test-token-1234", TWILIO_PHONE_NUMBER: "+15005550006" };
function withEnv(values, run) {
  const saved = Object.fromEntries(Object.keys(values).map(key => [key, process.env[key]]));
  for (const [key, value] of Object.entries(values)) if (value === undefined) delete process.env[key]; else process.env[key] = value;
  const restore = () => { for (const [key, value] of Object.entries(saved)) if (value === undefined) delete process.env[key]; else process.env[key] = value; };
  try { const result = run(); return result instanceof Promise ? result.finally(restore) : (restore(), result); } catch (error) { restore(); throw error; }
}
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]);

async function main() {
  const service = await import("../lib/admin/phone-login-service.ts");
  withEnv(twilio, () => assert.equal(service.smsSignInAvailable(), true));
  const none = { TWILIO_ACCOUNT_SID: undefined, TWILIO_AUTH_TOKEN: undefined, TWILIO_PHONE_NUMBER: undefined };
  withEnv(none, () => assert.equal(service.smsSignInAvailable(), false));
  withEnv({ ...twilio, TWILIO_ACCOUNT_SID: "not-a-sid" }, () => assert.equal(service.smsSignInAvailable(), false));
  withEnv({ ...twilio, TWILIO_AUTH_TOKEN: "short" }, () => assert.equal(service.smsSignInAvailable(), false));
  withEnv({ ...twilio, TWILIO_PHONE_NUMBER: "5005550006" }, () => assert.equal(service.smsSignInAvailable(), false));
  // An unreachable database proves the early answer never connects or creates a challenge.
  await withEnv({ ...none, DATABASE_URL: "postgres://nobody:none@127.0.0.1:1/none" }, () =>
    assert.rejects(service.requestPhoneLoginOtp("+919876543210", "203.0.113.9"), error => error instanceof service.PhoneLoginError && error.code === "DELIVERY_UNAVAILABLE" && error.status === 503));
  await withEnv(none, () => assert.rejects(service.requestPhoneLoginOtp("abc", "203.0.113.9"), error => error.code === "INVALID_PHONE", "an invalid phone is still reported first"));
  console.log("PASS SMS sign-in is available only with a complete Twilio configuration; without it the SMS API answers 503 before any database work");

  // WhatsApp OTP to any number: localhost-only switch; the default sends codes to members only.
  const fakePool = member => ({ async connect() { return { release() {}, async query(sql) {
    if (/from messaging_businesses/.test(sql)) return { rows: [{ id: "tenant-1" }], rowCount: 1 };
    if (/select created_at/.test(sql)) return { rows: [], rowCount: 0 };
    if (/count\(\*\)/.test(sql)) return { rows: [{ phone_count: 0, ip_count: 0 }], rowCount: 1 };
    if (/from messaging_auth_users/.test(sql)) return { rows: member ? [{}] : [], rowCount: member ? 1 : 0 };
    return { rows: [], rowCount: 0 };
  } }; } });
  const sent = [];
  const deps = member => ({ pool: fakePool(member), sender: async id => ({ businessId: id, phoneNumberId: "pn", template: { name: "login_code", language: "en" } }), deliver: async (_s, phone) => { sent.push(phone); } });
  const request = (member, phone) => service.requestBusinessLoginOtp("test-retail", phone, "203.0.113.9", deps(member));
  const secretEnv = { TANY_PHONE_LOGIN_SECRET: "local-test-phone-login-secret-0123456789abcdef" };
  await withEnv({ ...secretEnv, WHATSAPP_OTP_ANY_NUMBER: undefined, NODE_ENV: "development" }, async () => {
    await request(false, "+919000000001"); await request(true, "+919000000002");
  });
  assert.deepEqual(sent, ["+919000000002"], "by default only members are sent a code");
  sent.length = 0;
  await withEnv({ ...secretEnv, WHATSAPP_OTP_ANY_NUMBER: "true", NODE_ENV: "development" }, () => request(false, "+919000000003"));
  assert.deepEqual(sent, ["+919000000003"], "the switch sends to any number locally");
  sent.length = 0;
  await withEnv({ ...secretEnv, WHATSAPP_OTP_ANY_NUMBER: "true", NODE_ENV: "production" }, () => request(false, "+919000000004"));
  assert.deepEqual(sent, ["+919000000004"], "and online (production) when the Worker sets it");
  sent.length = 0;
  await withEnv({ ...secretEnv, WHATSAPP_OTP_ANY_NUMBER: "false", NODE_ENV: "production" }, () => request(false, "+919000000007"));
  assert.deepEqual(sent, [], "off unless exactly true");
  const navigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { value: { userAgent: "Cloudflare-Workers" }, configurable: true });
  try {
    assert.equal(service.whatsappOtpToAnyNumber({ WHATSAPP_OTP_ANY_NUMBER: "true", NODE_ENV: "production" }), true, "works on a Worker");
    assert.equal(service.whatsappOtpToAnyNumber({ NODE_ENV: "production" }), false, "members only when unset");
  } finally { if (navigator) Object.defineProperty(globalThis, "navigator", navigator); else delete globalThis.navigator; }
  // Per-client limits online: the request route uses Cloudflare's client IP first.
  assert.match(fs.readFileSync("app/api/auth/phone/request/route.ts", "utf8"), /headers\.get\("cf-connecting-ip"\) \?\? request\.headers\.get\("x-real-ip"\)/);
  assert.match(fs.readFileSync("wrangler.jsonc", "utf8"), /"WHATSAPP_OTP_ANY_NUMBER": "true"/, "the online Worker turns the switch on");
  // Shared sender: a business without its own number uses WHATSAPP_OTP_SHARED_SENDER_BUSINESS.
  const model = await import("../lib/auth/whatsapp-otp-model.ts");
  const retail = { businessId: "test-retail", phoneNumberId: "pn-retail", template: { name: "tany_login_code", language: "en" } };
  const eatsOwn = { businessId: "test-eats", phoneNumberId: "pn-eats", template: { name: "eats_code", language: "en" } };
  assert.equal(model.sharedSenderBusinessId({ WHATSAPP_OTP_SHARED_SENDER_BUSINESS: " test-retail " }), "test-retail");
  for (const bad of [undefined, "", "Test Retail", "../x"]) assert.equal(model.sharedSenderBusinessId({ WHATSAPP_OTP_SHARED_SENDER_BUSINESS: bad }), null);
  assert.deepEqual(model.withSharedSender("test-eats", eatsOwn, retail), eatsOwn, "a business's own number always wins");
  for (const reason of ["NOT_CONNECTED", "NO_AUTH_TEMPLATE"]) assert.deepEqual(model.withSharedSender("test-eats", reason, retail), { ...retail, shared: true }, `${reason} uses the shared sender`);
  assert.equal(model.withSharedSender("test-eats", "BUSINESS_INACTIVE", retail), "BUSINESS_INACTIVE", "an inactive business gets nothing");
  assert.equal(model.withSharedSender("test-eats", "NOT_CONNECTED", null), "NOT_CONNECTED", "no shared sender configured");
  assert.equal(model.withSharedSender("test-eats", "NOT_CONNECTED", "NO_AUTH_TEMPLATE"), "NOT_CONNECTED", "the shared sender must itself be ready");
  assert.equal(model.withSharedSender("test-retail", "NOT_CONNECTED", retail), "NOT_CONNECTED", "never marks a business's own account as shared");
  sent.length = 0;
  const viaShared = member => ({ ...deps(member), sender: async () => ({ ...retail, shared: true }) });
  await withEnv({ ...secretEnv, WHATSAPP_OTP_ANY_NUMBER: undefined }, () => service.requestBusinessLoginOtp("test-eats", "+919000000005", "203.0.113.9", viaShared(true)));
  assert.deepEqual(sent, ["+919000000005"], "a member of Test Eats gets the code from the shared sender");
  await withEnv(secretEnv, () => assert.rejects(service.requestBusinessLoginOtp("test-eats", "+919000000006", "203.0.113.9", { ...deps(true), sender: async () => retail }), error => error.code === "WHATSAPP_UNAVAILABLE", "another business's number is refused unless it is the shared sender"));
  console.log("PASS businesses without their own WhatsApp number use the shared sender (own number always wins; inactive businesses and unready shared senders send nothing)");

  const verifySource = fs.readFileSync("lib/admin/phone-login-service.ts", "utf8");
  assert.match(verifySource, /if \(!user\.rowCount \|\| !purchasedWorkspaceProducts[\s\S]{0,240}ACCOUNT_UNAVAILABLE/, "verifying still requires membership");
  console.log("PASS WhatsApp OTP goes to members only by default; WHATSAPP_OTP_ANY_NUMBER=true sends to any number, locally and on the Worker; rate limits use Cloudflare's client IP; sign-in still requires membership");

  const home = fs.readFileSync("app/page.tsx", "utf8");
  assert.match(home, /redirect\("\/admin"\)/);
  assert.doesNotMatch(home, /cashfree|\/login/i, "no Cashfree clone or generic sign-in link on /");

  const login = fs.readFileSync("app/login/page.tsx", "utf8");
  assert.match(login, /if \(!business && !smsSignInAvailable\(\)\) return/, "plain /login without SMS shows the business-link guidance, not a form");
  assert.match(login, /\/login\?business=your-business/);
  assert.match(login, /<PhoneLoginForm business=\{business\} \/>/, "the WhatsApp (business) and configured-SMS sign-in forms are kept");

  const prompts = walk("app/business").filter(file => /\.tsx$/.test(file)).flatMap(file => (fs.readFileSync(file, "utf8").match(/<DashboardAccessRequired[^>]*\/>/g) ?? []).map(tag => [file, tag]));
  assert.ok(prompts.length >= 10, "business sign-in prompts found");
  for (const [file, tag] of prompts) assert.match(tag, /businessId=\{businessId\}/, `${file}: the sign-in link goes to this business's WhatsApp sign-in`);
  const prompt = fs.readFileSync("app/admin/components/dashboard-access-required.tsx", "utf8");
  assert.match(prompt, /businessId \? `\/login\?business=\$\{encodeURIComponent\(businessId\)\}` : "\/login"/);

  // Every other route into plain /login: dashboard sessions that can't name a business keep it.
  const generic = walk("app").filter(file => /\.(tsx?|jsx?)$/.test(file)).flatMap(file => {
    const source = fs.readFileSync(file, "utf8");
    return [...source.matchAll(/["'`]\/login["'`]/g)].map(() => file.replace(/\\/g, "/"));
  });
  assert.deepEqual([...new Set(generic)].sort(), ["app/admin/components/dashboard-access-required.tsx", "app/dashboard/page.tsx", "app/dashboard/select-business/page.tsx"], "only places that cannot know the business use plain /login");
  console.log(`PASS "/" redirects to /admin; ${prompts.length} business sign-in prompts link to /login?business=<id>; plain /login is used only where no business is known and asks for the business link when SMS isn't configured`);
}

main().then(() => process.exit(0)).catch(error => { console.error(error); process.exit(1); });
