# Handover: keys, access and deployment

Everything a new developer needs to run Tany Messaging locally (WhatsApp OTP sign-in and Connect WhatsApp)
and to deploy it. **No values are in this repository.** Values are handed over offline from Tany's shared
secret store. Local steps: [local-development.md](local-development.md).

## Settings (`.env.local`)

"Must match online" = the value must be the same as on the `tany-whatsapp` Cloudflare Worker, because
local and online share the same database and sessions. "Own value OK" = each person may generate their own.

| Setting | What it is for | Where to get it | Must match online | Own value OK |
|---|---|---|---|---|
| `DATABASE_URL` | Connection to the shared staging Postgres (Neon) | Tany secret store | Yes (same database) | No |
| `MESSAGING_DATABASE` | Storage mode; `postgres` like online | `.env.example` | Yes (`postgres`) | No |
| `MESSAGING_POSTGRES_TARGET` | Safety guard for scripts: `staging` | `.env.example` | Yes | No |
| `MESSAGING_SERVICE_SECRET` | Signs dashboard sessions and handoffs (also `npm run dev:admin-session`) | Tany secret store | Yes | No |
| `TANY_PHONE_LOGIN_SECRET` | HMAC for sign-in codes | Generate (see `.env.example`) | No | **Yes** |
| `META_APP_SECRET` | Finishes Connect WhatsApp; verifies Meta webhook signatures | Meta app → Settings → Basic (Tany admin) | Yes | No |
| `META_WEBHOOK_VERIFY_TOKEN` | Meta webhook verification (only to receive webhooks) | Tany secret store | Yes | No |
| `NEXT_PUBLIC_META_APP_ID`, `NEXT_PUBLIC_META_EMBEDDED_SIGNUP_CONFIG_ID` | Public IDs of the Tany Meta app and its Embedded Signup configuration | Already in `.env.example` | Yes | No |
| `WHATSAPP_TOKEN_SECRET_PROJECT` | Google Cloud project with the WhatsApp token secrets (`tany-whatsapp`) | `.env.example` | Yes | No |
| `WHATSAPP_SETUP_LIVE_TESTS` | Real Meta connection test before activation (`true`) | `.env.example` | Yes | No |
| `WHATSAPP_OTP_SHARED_SENDER_BUSINESS` | Whose number sends codes for businesses without one (`tany-platform`, Tany's own sender) | `.env.example` | Yes (set in `wrangler.jsonc`) | No |
| `WHATSAPP_OTP_ANY_NUMBER` | `true`: send the sign-in code to any number, not only members (sign-in still needs membership; rate limits apply) | `.env.example` | Yes (set in `wrangler.jsonc`) | Yes |
| `WHATSAPP_SETUP_ALLOW_MANUAL_TEST`, `DEMO_AUTH_MODE`, `TANY_LOCAL_AUTO_SIGN_IN` | Test shortcuts; keep `false` | `.env.example` | Yes (`false`) | No |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER` | Optional SMS sign-in on plain `/login`; not configured online today | Twilio account (to confirm: none exists yet) | — | — |
| `AUTOMATION_WORKER_SECRET` | Scheduled automation worker (only if you run it) | Tany secret store | Yes | No |
| `GOOGLE_APPLICATION_CREDENTIALS` | Optional path to a service-account JSON instead of `gcloud` login | Not needed if you use `gcloud` | — | — |

Not read by the code (safe to delete from old `.env.local` files): `META_PHONE_NUMBER_ID`, `META_WABA_ID`,
`META_EMBEDDED_SIGNUP_APP_ID`, `META_EMBEDDED_SIGNUP_CONFIG_ID`, `NEXT_PUBLIC_FIREBASE_*`,
`TANY_RETAIL_META_TOKEN`. `META_ACCESS_TOKEN`, `WHATSAPP_TOKEN_SECRET_NAMES` and
`WHATSAPP_TOKEN_SECRET_BINDINGS` are used only in the old Firestore mode.

## Account access

| Access | What it is for | Who grants it |
|---|---|---|
| GitHub: read (and push for PRs) on `Fameix/Tany-whatsapp` | Clone, branches, pull requests | Fameix GitHub org admin |
| Google Cloud project `tany-whatsapp`: **Secret Manager Secret Accessor** (`roles/secretmanager.secretAccessor`) | Read WhatsApp tokens to send OTPs | Project owner |
| Google Cloud project `tany-whatsapp`: **Secret Manager Admin** (`roles/secretmanager.admin`) | Store the token when connecting WhatsApp | Project owner |
| Google Cloud project `tany-whatsapp`: **Cloud Datastore User** (`roles/datastore.user`) | Firestore access used by Super Admin sign-in (`dev:admin-session`) | Project owner |
| Meta: **Tester or Developer** on the Tany Meta app | Complete the Connect WhatsApp popup while the app is in Development mode | Meta app admin |
| Cloudflare account **Tany**: Workers edit | Only for deploying | Cloudflare account admin |

To confirm: these three Google roles were checked against the code, but the working setup used a project
owner account; verify once with a non-owner account (`npm run setup:check -- --business test-retail`).
Granting a role (project owner runs it):

```bash
gcloud projects add-iam-policy-binding tany-whatsapp --member=user:<email> --role=roles/secretmanager.secretAccessor --condition=None
```

One-time Meta app settings for Connect WhatsApp on localhost (Meta app "Tany WA" → Settings → Basic →
**App Domains**: `localhost`; Facebook Login for Business → Settings → **Allowed Domains for the JavaScript SDK**:
`https://localhost:3000`). Checked 2026-12-16: App Domains is **empty**; the JavaScript SDK list cannot be read
through the API (to confirm in the Meta dashboard).

**Tany sender:** Tany's own number is the business `tany-platform`, managed only in Super Admin → **Tany sender**.
It sends vendors' sign-in codes and answers their questions about Tany (`lib/messaging/vendor-assistant.ts`). Its
answers repeat facts published on tany.in, so change both together. It is not a shop: no shop login, workspace,
automation or product report includes it. Connecting the number creates the record and links the approved
`tany_login_code` template. Tany's main app must use `WHATSAPP_OTP_BUSINESS_ID=tany-platform`.

**Vendor templates:** Super Admin → a live product → **Vendor templates** manages what Tany sends that product's
vendors. All products share the Tany sender's WhatsApp account, so the template name starts with the product
(`retail_new_order`) and that prefix decides which product page shows it. Utility is for facts about a
vendor's account or orders; Meta treats persuasive wording as Marketing and restricts accounts that mislabel it.
Marketing needs a "Stop offers" button, because offers share the number that sends sign-in codes. Do not send any
until vendors' consent is recorded and that button is handled. Keep a shop's customer details out of them.
Approving a template sends nothing: Tany's main app sends Utility ones through the `vendor-message` endpoint. The product's **Templates** page is
different: it belongs to that product's test shop and its customers.

**WhatsApp token expiry:** Connect WhatsApp uses the configuration "Tany WhatsApp Embedded Signup"
(`1550663447108336`), whose token never expires. Nothing renews stored tokens, so do not switch to an expiring
configuration. A number connected with an earlier configuration keeps its old token until it is disconnected and
connected again; the `[EMBEDDED_SIGNUP] TOKEN_SCOPES` log line then shows `expires: "never"`. The configuration ID
is built into the Worker, so a change needs a build and deploy.

## Data the local setup relies on (shared staging database, not in the repo)

- Test Retail, Test Eats and Test Motos: active, no number of their own (Tany's number was disconnected from Test
  Retail on 2026-12-17). Their sign-in codes use the shared Tany sender once it is connected.
- Members (who can sign in) are added with `npm run db:postgres:provision-phone-login -- <+E164> <business-id> "<name>"`.

## Main Tany app (sends vendors' sign-in codes through this service)

These settings belong to **Tany's main app**, not to this repository. The main app makes the code, limits
requests and checks the answer; this service only delivers it on WhatsApp.

| Main app setting | Value / what it is | Must match this service |
|---|---|---|
| `TANY_MESSAGING_API_URL` | Base URL of this service: `https://tany-whatsapp.tany-8b9.workers.dev` (online), or `http://localhost:3000` when this repo runs locally with `npm run dev` (it always uses port 3000; avoid a port clash with the main app). Not `http://localhost:3002`. | — |
| `WHATSAPP_OTP_BUSINESS_ID` | The business whose WhatsApp sender delivers vendor codes: `tany-platform`, Tany's own sender | Must be an active business in this service |
| `MESSAGING_SERVICE_SECRET` | Signs the short-lived credential below (server-only; never `NEXT_PUBLIC_`) | **Yes, identical** to the Worker's secret, or every call returns 401 |
| `TANY_MESSAGING_BUSINESS_BINDINGS` | Optional explicit map of main-app dealer IDs to business IDs, e.g. `{"<dealer-uuid>":"test-retail"}` (see `docs/client-whatsapp-operations.md`) | Business IDs must exist here |

To confirm: `docs/messaging-integration.md` names the base-URL setting `MESSAGING_SERVICE_URL`, while the main
app's own check uses `TANY_MESSAGING_API_URL`. Use the name the main app's code reads.

**The call:**

```http
POST {TANY_MESSAGING_API_URL}/api/integration/v1/businesses/{WHATSAPP_OTP_BUSINESS_ID}/sign-in-code
Authorization: Bearer <credential>
Content-Type: application/json

{ "phone": "+91XXXXXXXXXX", "code": "123456" }
```

- `phone`: an Indian mobile number with `+91`; `code`: six digits.
- `<credential>` = `base64url(JSON claims) + "." + base64url(HMAC-SHA256(MESSAGING_SERVICE_SECRET, base64url(JSON claims)))`,
  without `=` padding, where the claims are
  `{ "aud": "tany-messaging-v1", "exp": <unix seconds, at most 120 s ahead>, "scope": { "kind": "business", "businessId": "<same id as in the URL>" } }`.
  This is `signIntegrationAccess` in `lib/integration/access.ts`.
- Answers: `200 {"version":1,"data":{"sent":true}}`; `400` invalid input; `401` wrong or expired credential
  (usually a different `MESSAGING_SERVICE_SECRET`); `409` `BUSINESS_INACTIVE` / `NOT_CONNECTED` /
  `NO_AUTH_TEMPLATE`; `502` `SEND_FAILED` (Meta refused; the reason is in this service's log and Message Status).
- Every call that passes validation sends a **real WhatsApp message**.

## Super Admin sign-in online

`/admin` on the online service needs a sign-in link. Run `npm run admin:online-link` with the online
`MESSAGING_SERVICE_SECRET` in `.env.local`, and open the printed link within two minutes. The session lasts
one hour. Never share the link: until it expires, anyone who has it can sign in as Super Admin.

## Deployment

The online service is the Cloudflare Worker **`tany-whatsapp`** in the Cloudflare account **Tany**
(account ID in `wrangler.jsonc`), served at `https://tany-whatsapp.tany-8b9.workers.dev`. It is the live
service used by Tany's main app, even though its settings say `staging`. Deployments so far were manual
Wrangler uploads; pushing to GitHub does **not** deploy (no CI).

**Secrets that must already exist on the Worker** (names; check with `npx wrangler secret list --name tany-whatsapp`):
`DATABASE_URL`, `MESSAGING_SERVICE_SECRET`, `TANY_PHONE_LOGIN_SECRET`, `META_APP_SECRET`,
`META_WEBHOOK_VERIFY_TOKEN`, `GCP_SERVICE_ACCOUNT_EMAIL`, `GCP_SERVICE_ACCOUNT_PRIVATE_KEY_ID`,
`GCP_SERVICE_ACCOUNT_PRIVATE_KEY`. Plain settings come from `vars` in `wrangler.jsonc` (`keep_vars` keeps
dashboard-set vars). Bindings in `wrangler.jsonc`: R2 bucket `tany-messaging-response-store-cache-bodies`,
Durable Object `CacheMetadata`, Images, static assets.

**Migrations:** none pending. As of 2026-12-16 the staging database has all 11 migrations in
`drizzle-postgres/` (last `0010_whatsapp_otp_login`). If a future change adds one, apply it **before**
deploying: `npm run db:postgres:migrate` (refuses anything but `MESSAGING_POSTGRES_TARGET=staging`).

**Deploy:**

```bash
npx wrangler login                                   # account with Workers edit on "Tany"
npx wrangler deployments list --name tany-whatsapp   # note the current version ID (for rollback)
npm run deploy:vinext -- --dry-run                   # validates; no build, no deploy
npm run deploy:vinext                                # builds with Vite and deploys wrangler.jsonc
```

Staged option: `npm run deploy:vinext -- --no-promote` uploads a version without sending traffic to it;
promote it later with `npx wrangler versions deploy`.

**Health of the current version** (`ffa6f88b`, deployed 2026-12-15 19:01 UTC from `main` `9016fa1`): no
`exceededResources` or `scriptThrewException` in Cloudflare analytics up to 2026-12-16.

**Check after deploying:** `https://tany-whatsapp.tany-8b9.workers.dev/login?business=test-retail` shows
"Send code on WhatsApp"; Cloudflare analytics for the Worker show no new `exceededResources` or
`scriptThrewException` errors.

**Roll back:**

```bash
npx wrangler deployments list --name tany-whatsapp
npx wrangler rollback <previous-version-id> --name tany-whatsapp
```

Rollback restores the code, not the database; no migration is involved today.
