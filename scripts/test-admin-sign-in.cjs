/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { createHmac } = require("node:crypto");
const { NextRequest } = require("next/server");
const { createHarness } = require("./messaging-test-helpers.cjs");
const { createAdminLink } = require("./create-online-admin-link.cjs");

const online = "https://tany-whatsapp.tany-8b9.workers.dev";
const secret = "admin-sign-in-test-service-secret-2026";

async function main() {
  // The online Worker's settings.
  Object.assign(process.env, {
    NODE_ENV: "production", TANY_DEPLOYMENT_ENV: "staging", MESSAGING_POSTGRES_TARGET: "staging", MESSAGING_DATABASE: "postgres",
    DATABASE_URL: "postgresql://ep-shiny-boat-bifvzzhe-pooler.c-5.ap-southeast-1.aws.neon.tech/neondb", MESSAGING_SERVICE_SECRET: secret,
  });
  const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { value: { userAgent: "Cloudflare-Workers" }, configurable: true });
  try {
    const h = createHarness({ seedFixtures: false });
    const { proxy } = h.load("proxy.ts");
    const { GET } = h.load("app/api/dashboard/admin-link/route.ts");
    const { resolveDashboardSession } = h.load("lib/admin/dashboard-access.ts");
    const { signIntegrationAccess } = h.load("lib/integration/access.ts");
    const { dashboardSessionCookieName: cookie } = h.load("lib/admin/dashboard-cookie.ts");

    for (const path of ["/admin", "/admin/businesses", "/admin/products/retail/whatsapp", "/admin?_staging_session=1"]) {
      const response = await proxy(new NextRequest(online + path));
      assert.equal(response.headers.get("set-cookie"), null, `${path} gives a signed-out visitor no session`);
    }
    const old = await signIntegrationAccess("tany-whatsapp-staging-directory-v1:" + secret, { kind: "directory" }, Date.now(), "tany-dashboard-v1", 3600);
    assert.equal(await resolveDashboardSession(secret, old), null, "sessions signed with the retired key are rejected");
    console.log("PASS /admin never creates a session; the retired signing key is rejected");

    const open = url => GET(new NextRequest(url));
    const response = await open(createAdminLink(secret));
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), "/admin");
    for (const flag of ["__Host-tany-dashboard=", "Secure", "HttpOnly", "Path=/", "Max-Age=3600"]) assert.ok(response.headers.get("set-cookie").includes(flag), flag);
    assert.deepEqual(await resolveDashboardSession(secret, response.cookies.get(cookie).value), { role: "admin" });

    const link = token => `${online}/api/dashboard/admin-link?token=${token}`;
    const forge = claims => { const p = Buffer.from(JSON.stringify(claims)).toString("base64url"); return `${p}.${createHmac("sha256", secret).update(p).digest("base64url")}`; };
    const soon = Math.floor(Date.now() / 1000) + 60;
    for (const [name, url] of Object.entries({
      "no token": `${online}/api/dashboard/admin-link`,
      "another secret": createAdminLink("x".repeat(40)),
      "expired": createAdminLink(secret, Date.now() - 121_000),
      "too long-lived": link(forge({ aud: "tany-admin-link-v1", exp: soon + 3600, scope: { kind: "directory" } })),
      "business scope": link(forge({ aud: "tany-admin-link-v1", exp: soon, scope: { kind: "business", businessId: "test-retail" } })),
      "API credential": link(await signIntegrationAccess(secret, { kind: "directory" })),
      "dashboard session": link(await signIntegrationAccess(secret, { kind: "directory" }, Date.now(), "tany-dashboard-v1")),
    })) {
      const rejected = await open(url);
      assert.equal(rejected.status, 401, name);
      assert.equal(rejected.headers.get("set-cookie"), null, name);
    }
    const token = new URL(createAdminLink(secret)).searchParams.get("token");
    assert.equal(await resolveDashboardSession(secret, token), null, "a link token is not itself a session");
    console.log("PASS a signed two-minute link opens /admin; forged, expired, long-lived and other credentials are refused");
  } finally {
    Object.defineProperty(globalThis, "navigator", navigatorDescriptor);
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
