# Local development (like the online service)

Localhost runs Tany Messaging the way the online Worker does:

- **WhatsApp OTP sign-in** at `/login?business=<id>`: the code is sent on WhatsApp from that business's own
  connected number, or, for a business without one, from the shared sender (`WHATSAPP_OTP_SHARED_SENDER_BUSINESS`).
- **Connect WhatsApp** (Meta Embedded Signup) for a business, with a real Meta connection test.
- No test shortcuts: no automatic sign-in, no "manual test" activation, no demo login.

> **Shared data.** Localhost uses the same staging database and the same Google Secret Manager as the online
> Worker (`tany-whatsapp.tany-8b9.workers.dev`). Everything you do locally is real: OTPs are real WhatsApp
> messages, and connecting WhatsApp changes that business for everyone. Use a test business. Never
> reconnect a customer's business.

Every key and access, with who provides it: [handover.md](handover.md).

## 1. Before you start

- **Node.js 24** (the repo pins `24.22.1` in `.node-version`; any 24.x works), Git, and the
  [Google Cloud CLI](https://cloud.google.com/sdk/docs/install) (`gcloud`).
- **Values for `.env.local`** from Tany's shared secret store (handed over offline, never by chat or git):
  `DATABASE_URL`, `MESSAGING_SERVICE_SECRET`, `META_APP_SECRET`, and `META_WEBHOOK_VERIFY_TOKEN` if you
  receive webhooks.
- **Google account** with these roles on the Google Cloud project `tany-whatsapp`:
  `roles/secretmanager.secretAccessor` (send OTPs), `roles/secretmanager.admin` (Connect WhatsApp),
  `roles/datastore.user` (Super Admin sign-in).
- **Facebook account** added as **Tester or Developer** of the Tany Meta app (for Connect WhatsApp).
  The Meta app must list `localhost` under App Domains and `https://localhost:3000` under Allowed Domains
  for the JavaScript SDK.

## 2. Set up

```bash
git clone https://github.com/Fameix/Tany-whatsapp.git
cd Tany-whatsapp
npm ci
cp .env.example .env.local                    # then fill the empty values
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"   # paste as TANY_PHONE_LOGIN_SECRET
gcloud auth application-default login         # pick the Google account that has the roles above
npm run setup:check -- --business test-retail
```

`setup:check` is read-only and never prints values. It checks your settings, Node version, database and
migrations, Google login, Firestore and Secret Manager access, and that Meta accepts the business's token,
and says exactly what to fix.

## 3. Run

```bash
npm run dev               # http://localhost:3000 — enough for OTP sign-in
npm run dev:https         # https://localhost:3000 — needed for Connect WhatsApp (Meta's SDK requires HTTPS)
npm run dev:https:trust   # optional, once: trusts the local certificate (installs a local root CA)
```

Without `dev:https:trust`, the browser warns about the certificate: choose Advanced → Proceed to localhost.

**Super Admin sign-in:** with the server running, `npm run dev:admin-session` prints a one-time URL. Open it.
For the online service, use `npm run admin:online-link` (see [handover.md](handover.md#super-admin-sign-in-online)).

## 4. Get a WhatsApp OTP

Open one of these and click **Send code on WhatsApp**:

- `http://localhost:3000/login?business=test-retail` (its own number)
- `http://localhost:3000/login?business=test-eats` and `…=test-motos` (the shared sender: Test Retail's number)

With `WHATSAPP_OTP_ANY_NUMBER=true` (the `.env.example` default, also set on the online Worker) **any number**
receives the code. Verifying it signs you in only if the number is a **member** of that business; otherwise you see
"This phone number does not have dashboard access." To make a number a member:

```bash
npm run db:postgres:provision-phone-login -- +91XXXXXXXXXX test-retail "Your Name"
npm run setup:check -- --business test-retail --phone +91XXXXXXXXXX
```

Limits: one code per minute and 5 per hour per number and business, and 20 per hour per client network.
With the switch off, a number that isn't a member gets the same "Code sent" answer, but nothing is sent.

## 5. Connect WhatsApp for a new vendor (business)

1. Super Admin → **Businesses → New business** (use a clearly named test business), then **Activate**.
2. With `npm run dev:https`, open `https://localhost:3000/business/<id>/whatsapp/setup` → **Connect WhatsApp**,
   and finish the Meta popup with the vendor's WhatsApp Business number.
3. Run the live connection test, then activate.
4. **Templates** → submit the sign-in (Authentication) template and wait for Meta's approval. Until then the
   business uses the shared sender.
5. Add the vendor's phone as a member (section 4). They sign in at `/login?business=<id>`.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `Port 3000 is occupied by PID …, which is not a Tany Messaging Next dev server` | Another checkout (or app) holds port 3000. Stop that server, then run again; `dev`/`dev:https` always use port 3000. |
| `setup:check`: "no Google Application Default Credentials", or `invalid_grant` / `invalid_rapt` | Your Google login is missing or expired: `gcloud auth application-default login`. |
| `setup:check`: "cannot read the WhatsApp token (HTTP 403)"; "We could not send a code right now" | Wrong Google account chosen at login, or the account lacks `roles/secretmanager.secretAccessor`. Log in again with the right account, or ask the project owner for the role. |
| Super Admin handoff (`dev:admin-session`) fails with 500 | Google login expired or the account lacks `roles/datastore.user`. |
| "WhatsApp sign-in isn't available for this business yet." | The business is inactive, or it has no number/template and the shared sender is not set or not ready (`setup:check --business <id>` shows which). |
| "Code sent" but nothing arrives | The number isn't a member (switch off), or Meta rejected the send: the sending business's **Message Status** shows Meta's reason (e.g. 131042 billing). |
| Connect WhatsApp popup fails / "FB.login() called from a non-https page" | Use `npm run dev:https`, and check the Meta app domains (section 1). |
| `setup:check`: "database is missing migrations" | Someone must apply them: `npm run db:postgres:migrate` (staging only; coordinate first — the online Worker uses the same database). |
| OTP tests fail with `RESEND_COOLDOWN` or a missing expiry rejection | Your computer clock is off; sync it (Windows: Settings → Time & language → Sync now). |
| Old behaviour after a teammate's change | `git pull`, then `npm ci` if `package-lock.json` changed. |
| Type check errors only in `.next/types/validator.ts` after running `npm run build` and `npm run build:vinext` | Build-output mismatch, not your code: delete `.next/types` (or type-check before building). |
| Need the old automatic test sign-in | `TANY_LOCAL_AUTO_SIGN_IN=true` in `.env.local` (not like the online service). |
