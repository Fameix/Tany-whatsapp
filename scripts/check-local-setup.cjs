/* eslint-disable @typescript-eslint/no-require-imports */
// Local setup check: can this machine run Tany Messaging on localhost like live (real WhatsApp OTP
// sign-in and WhatsApp connect)? Read-only: never sends a message or OTP, never prints secret values.
//
//   npm run setup:check
//   npm run setup:check -- --business test-retail --phone +91XXXXXXXXXX
const fs = require("node:fs");
const path = require("node:path");
const { loadEnvConfig } = require("@next/env");

const root = path.resolve(__dirname, "..");
const args = process.argv.slice(2);
const arg = name => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const businessId = arg("business"), phone = arg("phone");
const stagingHosts = ["ep-shiny-boat-bifvzzhe.c-5.ap-southeast-1.aws.neon.tech", "ep-shiny-boat-bifvzzhe-pooler.c-5.ap-southeast-1.aws.neon.tech"];
let failures = 0, warnings = 0;
const ok = message => console.log(`  ✓ ${message}`);
const fail = (message, fix) => { failures++; console.log(`  ✗ ${message}${fix ? `\n      → ${fix}` : ""}`); };
const warn = (message, fix) => { warnings++; console.log(`  ! ${message}${fix ? `\n      → ${fix}` : ""}`); };
const mask = value => `…${String(value).slice(-4)}`;

async function main() {
  console.log("Tany Messaging local setup check (read-only)\n");
  console.log("Tools");
  const pinned = fs.existsSync(path.join(root, ".node-version")) ? fs.readFileSync(path.join(root, ".node-version"), "utf8").trim() : "";
  const major = version => Number(String(version).replace(/^v/, "").split(".")[0]);
  !pinned || major(process.version) === major(pinned) ? ok(`Node.js ${process.version}${pinned ? ` (repo pins ${pinned})` : ""}`) : fail(`Node.js ${process.version}, but the repo uses ${pinned}`, `Install Node.js ${major(pinned)}.x.`);
  fs.existsSync(path.join(root, "node_modules", "next", "package.json")) ? ok("dependencies installed") : fail("dependencies are not installed", "Run: npm ci");

  console.log("\nEnvironment");
  if (!fs.existsSync(path.join(root, ".env.local"))) fail(".env.local is missing", "Copy .env.example to .env.local and fill in the values from Tany's shared secret store (never from git).");
  loadEnvConfig(root);
  const env = process.env;
  const need = (name, test, fix) => test(env[name] ?? "") ? ok(name) : fail(`${name} is missing or invalid`, fix);
  need("DATABASE_URL", value => { try { return stagingHosts.includes(new URL(value).hostname); } catch { return false; } }, "Use the shared staging DATABASE_URL (Neon ep-shiny-boat-bifvzzhe).");
  need("MESSAGING_DATABASE", value => value === "postgres" || value === "dual-write", "Set MESSAGING_DATABASE=postgres (same as live).");
  need("MESSAGING_POSTGRES_TARGET", value => value === "staging", "Set MESSAGING_POSTGRES_TARGET=staging.");
  need("MESSAGING_SERVICE_SECRET", value => value.length >= 32, "Use the shared value (at least 32 characters).");
  need("TANY_PHONE_LOGIN_SECRET", value => value.length >= 32, "Generate your own: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\"");
  need("META_APP_SECRET", value => value.length >= 16, "Use the shared Meta app secret (needed to finish WhatsApp connect).");
  need("NEXT_PUBLIC_META_APP_ID", value => /^\d{6,}$/.test(value), "Use the Tany Meta app ID.");
  need("NEXT_PUBLIC_META_EMBEDDED_SIGNUP_CONFIG_ID", value => /^\d{6,}$/.test(value), "Use the Tany Embedded Signup configuration ID.");
  need("WHATSAPP_TOKEN_SECRET_PROJECT", value => value === "tany-whatsapp", "Set WHATSAPP_TOKEN_SECRET_PROJECT=tany-whatsapp.");
  need("WHATSAPP_SETUP_LIVE_TESTS", value => value === "true", "Set WHATSAPP_SETUP_LIVE_TESTS=true (real connection test, like live).");

  console.log("\nLike live (no test shortcuts)");
  for (const [name, effect] of [["WHATSAPP_SETUP_ALLOW_MANUAL_TEST", "WhatsApp connect can be activated without Meta"], ["DEMO_AUTH_MODE", "/connect/whatsapp skips the real sign-in"], ["TANY_LOCAL_AUTO_SIGN_IN", "localhost signs you in automatically"]])
    env[name] === "true" ? warn(`${name}=true: ${effect}`, `Set ${name}=false (live uses false).`) : ok(`${name} is off`);
  console.log(env.WHATSAPP_OTP_ANY_NUMBER === "true" ? "  i WHATSAPP_OTP_ANY_NUMBER=true: any number entered gets the WhatsApp code (localhost only); sign-in still needs membership" : "  i WHATSAPP_OTP_ANY_NUMBER is off: only members get the WhatsApp code");

  console.log("\nDatabase");
  const { Client } = require("pg");
  let db;
  try {
    db = new Client({ connectionString: env.DATABASE_URL }); await db.connect();
    await db.query("begin read only");
    await db.query("select 1"); ok("staging database reachable (read-only)");
  } catch (error) { fail(`cannot reach the database (${error.code ?? error.name})`, "Check DATABASE_URL and your internet connection."); db = null; }
  if (db) {
    try {
      const journal = JSON.parse(fs.readFileSync(path.join(root, "drizzle-postgres", "meta", "_journal.json"), "utf8")).entries;
      const applied = Number((await db.query("select count(*)::int as n from drizzle.__drizzle_migrations")).rows[0].n);
      applied >= journal.length ? ok(`database migrations up to date (${applied}/${journal.length})`) : fail(`database is missing migrations (${applied}/${journal.length} applied)`, "Ask before applying: npm run db:postgres:migrate (the online Worker uses the same database).");
    } catch (error) { warn(`could not read the migration history (${error.code ?? error.name})`); }
  }

  console.log("\nGoogle Cloud (WhatsApp tokens live in Secret Manager, project tany-whatsapp)");
  let google;
  try {
    const { GoogleAuth } = require("google-auth-library");
    google = await new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] }).getClient();
    await google.getAccessToken();
    ok("Google Application Default Credentials work");
  } catch { fail("no Google Application Default Credentials", "Run: gcloud auth application-default login   (with the Google account Tany gave Secret Manager access)."); google = null; }
  if (google) {
    try {
      // Read-only probe: list at most one document id (no fields). Super Admin sign-in stores its handoff in Firestore.
      const project = env.WHATSAPP_TOKEN_SECRET_PROJECT || "tany-whatsapp";
      await google.request({ url: `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/businesses?pageSize=1&mask.fieldPaths=__name__` });
      ok("Firestore readable (Super Admin sign-in)");
    } catch (error) { fail(`cannot read Firestore (HTTP ${error.response?.status ?? error.name})`, "Ask the project owner for roles/datastore.user on tany-whatsapp (needed by npm run dev:admin-session)."); }
  }

  if (businessId) {
    console.log(`\nBusiness ${businessId}`);
    if (!db) fail("skipped: no database");
    else {
      const q = async (sql, values) => (await db.query(sql, values)).rows;
      const load = async id => {
        const [row] = await q("select b.id,b.name,b.status,b.whatsapp_phone_number_id as number,a.status as account_status,a.phone_number_id as account_number,a.token_secret_name from messaging_businesses b left join whatsapp_accounts a on a.messaging_business_id=b.id where b.legacy_business_id=$1", [id]);
        if (!row) return null;
        const templates = await q("select name from whatsapp_templates where messaging_business_id=$1 and status='approved' and lower(coalesce(category,definition->>'category',''))='authentication'", [row.id]);
        return { ...row, templates: templates.map(t => t.name), connected: row.account_status === "connected" && !!row.number && row.account_number === row.number };
      };
      const own = await load(businessId);
      if (!own) fail("business not found", "Create it in Super Admin → Businesses → New business.");
      else {
        own.status === "active" ? ok(`${own.name} is active`) : fail(`business status is ${own.status}`, "Super Admin → Businesses → Activate business.");
        const sharedId = (env.WHATSAPP_OTP_SHARED_SENDER_BUSINESS ?? "").trim();
        const shared = !(own.connected && own.templates.length) && own.status === "active" && sharedId && sharedId !== businessId ? await load(sharedId) : null;
        let b = own;
        if (shared && shared.status === "active" && shared.connected && shared.templates.length) {
          ok(`no WhatsApp number of its own: codes are sent by the shared sender ${sharedId} (number ID ${mask(shared.number)}, template ${shared.templates.join(", ")})`);
          b = shared;
        } else {
          own.connected ? ok(`WhatsApp number connected (number ID ${mask(own.number)})`) : fail(`WhatsApp is not connected (account: ${own.account_status ?? "none"})`, `Connect it at https://localhost:3000/business/${businessId}/whatsapp/setup, or set WHATSAPP_OTP_SHARED_SENDER_BUSINESS to a ready business (e.g. test-retail).`);
          own.templates.length ? ok(`approved Authentication template: ${own.templates.join(", ")}`) : fail("no approved Authentication (sign-in code) template", "Submit one from the business's Templates page and wait for Meta approval.");
          if (sharedId && shared) fail(`the shared sender ${sharedId} is not ready either`, `npm run setup:check -- --business ${sharedId}`);
        }
        if (google && b.token_secret_name) {
          try {
            const project = env.WHATSAPP_TOKEN_SECRET_PROJECT || "tany-whatsapp";
            const secret = await google.request({ url: `https://secretmanager.googleapis.com/v1/projects/${project}/secrets/${encodeURIComponent(b.token_secret_name)}/versions/latest:access` });
            ok("WhatsApp token readable from Secret Manager");
            const token = Buffer.from(secret.data.payload.data, "base64").toString("utf8");
            const meta = await fetch(`https://graph.facebook.com/${env.META_GRAPH_VERSION || "v26.0"}/${encodeURIComponent(b.number)}?fields=display_phone_number,quality_rating`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) });
            const body = await meta.json().catch(() => ({}));
            meta.ok ? ok(`Meta accepts the token for ${mask(String(body.display_phone_number ?? b.number).replace(/D/g, ""))} (quality ${body.quality_rating ?? "unknown"})`) : fail(`Meta rejected the token (HTTP ${meta.status}${body.error?.code ? `, code ${body.error.code}` : ""})`, "Reconnect WhatsApp for this business.");
          } catch (error) { fail(`cannot read the WhatsApp token (HTTP ${error.response?.status ?? error.name})`, "Ask Tany to grant your Google account 'Secret Manager Secret Accessor' on project tany-whatsapp."); }
        }
        if (phone) {
          const [member] = await q("select 1 from messaging_auth_users u join messaging_auth_user_businesses ub on ub.user_id=u.id where u.phone=$1 and u.status='active' and ub.messaging_business_id=$2", [phone, own.id]);
          const anyNumber = env.WHATSAPP_OTP_ANY_NUMBER === "true";
          if (member) ok(`${mask(phone)} is a member: the OTP will be sent and it can sign in`);
          else if (anyNumber) warn(`${mask(phone)} is not a member: the OTP will be sent (WHATSAPP_OTP_ANY_NUMBER=true), but signing in needs membership`, `npm run db:postgres:provision-phone-login -- ${phone} ${businessId} "Your Name"`);
          else fail(`${mask(phone)} is not a member, so no OTP is sent`, `Set WHATSAPP_OTP_ANY_NUMBER=true (localhost) or: npm run db:postgres:provision-phone-login -- ${phone} ${businessId} "Your Name"`);
        }
      }
    }
  }
  if (db) { await db.query("rollback").catch(() => undefined); await db.end(); }

  console.log(`\n${failures ? `✗ ${failures} problem(s)` : "✓ Ready"}${warnings ? `, ${warnings} warning(s)` : ""}.`);
  if (!failures) console.log(`  Start with: npm run dev:https   then open https://localhost:3000/login${businessId ? `?business=${businessId}` : "?business=<your-business>"}`);
  process.exitCode = failures ? 1 : 0;
}

main().catch(error => { console.error("setup check failed:", error.message); process.exitCode = 1; });
