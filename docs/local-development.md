# Local development (like live)

Localhost runs Tany Messaging the way the live Worker does:

- **WhatsApp OTP sign-in** at `/login?business=<id>`: the code is sent on WhatsApp from that business's own connected number.
- **Connect WhatsApp** (Meta Embedded Signup) for a business, with a real Meta connection test.
- No test shortcuts: no automatic sign-in, no "manual test" activation, no demo login.

> **Shared data.** Localhost uses the same staging database and the same Google Secret Manager
> as the live Worker (`tany-whatsapp.tany-8b9.workers.dev`). Everything you do locally is live:
> OTPs are real WhatsApp messages, and connecting WhatsApp changes that business for everyone.
> Use your own test business. Never reconnect a customer's business.

## 1. Access you need (ask the Tany admin once)

| What | Why |
|---|---|
| `.env.local` values from Tany's shared secret store: `DATABASE_URL`, `MESSAGING_SERVICE_SECRET`, `META_APP_SECRET` | Database, sessions, finishing WhatsApp connect. Never commit or paste them in chat. |
| Google account with access to the Google Cloud project **tany-whatsapp**: *Secret Manager Secret Accessor* (send OTPs), *Secret Manager Admin* (connect WhatsApp), *Cloud Datastore User* (Super Admin sign-in) | WhatsApp tokens are stored in Secret Manager. |
| Facebook account added as a **Tester or Developer** of the Tany Meta app (needed while the app is in Development mode) | Lets you complete the "Connect WhatsApp" popup. |

The Meta app must list `localhost` under **App Domains** and `https://localhost:3000` under
**Allowed Domains for the JavaScript SDK** (a one-time setting in the Meta dashboard).

## 2. Set up

```bash
git clone https://github.com/Fameix/Tany-whatsapp.git
cd Tany-whatsapp
npm ci
cp .env.example .env.local        # then fill the blanks
gcloud auth application-default login
npm run setup:check
```

`setup:check` is read-only. It checks every setting and tells you exactly what to fix.
Generate your own `TANY_PHONE_LOGIN_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## 3. Run

```bash
npm run dev:https:trust   # first time only: trusts the local HTTPS certificate
npm run dev:https         # https://localhost:3000
```

HTTPS is required: Meta's Facebook SDK (Connect WhatsApp) does not work on `http://`.

**Super Admin sign-in:** with the server running, `npm run dev:admin-session` prints a one-time URL. Open it.

## 4. Get a WhatsApp OTP on your own number

**Any number (default on localhost):** with `WHATSAPP_OTP_ANY_NUMBER=true` (as in `.env.example`), open
`https://localhost:3000/login?business=test-retail`, enter any number and click **Send code on WhatsApp**:
the code arrives on WhatsApp. Verifying it signs you in only if the number is a member; otherwise you see
"This phone number does not have dashboard access." The switch works only on `next dev`, never on the live Worker.

**All three products:** Test Retail sends from its own number. Test Eats and Test Motos have no WhatsApp number
of their own, so with `WHATSAPP_OTP_SHARED_SENDER_BUSINESS=test-retail` their codes are sent from Test Retail's
number (Tany WB) with its approved `tany_login_code` template. A business that connects its own number uses
that instead. Inactive businesses never send codes.

**To sign in too**, make the number a member:

1. Add your number as a member of a business that has WhatsApp connected (Test Retail does):
   ```bash
   npm run db:postgres:provision-phone-login -- +91XXXXXXXXXX test-retail "Your Name"
   ```
2. Check that it's ready: `npm run setup:check -- --business test-retail --phone +91XXXXXXXXXX`
3. Open `https://localhost:3000/login?business=test-retail`, enter your number and click **Send code on WhatsApp**.

Limits: one code per minute and 5 per hour per number. With `WHATSAPP_OTP_ANY_NUMBER=false` (and always
on live) a number that isn't a member gets the same "Code sent" answer, but nothing is sent.

## 5. Connect WhatsApp for a new vendor (business)

1. Super Admin → **Businesses → New business** (use a clearly named test business).
2. Open `https://localhost:3000/business/<id>/whatsapp/setup` and click **Connect WhatsApp**. Finish the Meta popup with the vendor's WhatsApp Business number.
3. Run the live connection test, then activate.
4. **Templates** → submit the sign-in (Authentication) template and wait for Meta's approval.
5. Add the vendor's phone as a member (step 4.1 above with `<id>`). They sign in at `/login?business=<id>`.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `invalid_grant` / `invalid_rapt`, "We could not send a code right now", Super Admin handoff 500 | Your Google login expired: `gcloud auth application-default login`. |
| "WhatsApp sign-in isn't available for this business yet." | The business has no connected number or no approved Authentication template (`setup:check --business <id>` shows which). |
| "Code sent" but nothing arrives | Your number isn't a member, or Meta rejected the send: see the business's **Message Status** page (it shows Meta's reason, e.g. 131042 billing). |
| Connect WhatsApp popup fails / "FB.login() called from a non-https page" | Use `npm run dev:https`, and check the Meta app domains above. |
| Port 3000 is busy | Stop the other dev server; `dev`/`dev:https` always use port 3000. |
| Need the old automatic test sign-in | `TANY_LOCAL_AUTO_SIGN_IN=true` in `.env.local` (not like live). |
