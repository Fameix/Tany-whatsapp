# Tany admin integration

The primary UI is in the separate TanyApps app under /admin/messaging. This service retains all Firebase Admin and messaging domain ownership. Existing standalone dashboards remain for development.

Configure MESSAGING_SERVICE_SECRET (one random private value of at least 32 characters) identically in both server deployments. Configure MESSAGING_SERVICE_URL in the main app to this service HTTPS origin; loopback HTTP is supported locally. Never expose the secret using NEXT_PUBLIC. Existing Firebase/Meta credentials remain unchanged.

/api/integration/v1/businesses supplies a safe directory. Business resource endpoints expose overview, conversations, templates, status, webhook, setup and local test validation. Short-lived HMAC credentials bind every business request to a businessId; directory credentials cannot access business resources. Responses are private/no-store. Setup edits reuse existing uniqueness and input validation, preserve unrelated settings and expose no access tokens. Test validation never sends messages.

The main app checks existing Super Admin authorization on each read/action. It uses service business IDs directly rather than guessing mappings to main app dealer IDs. Provider health/template synchronization remain pending setup when unavailable.

Verify: node scripts/test-integration-api.cjs; node scripts/test-whatsapp-dashboard.cjs; node scripts/test-admin-services.cjs; node scripts/test-all-flows.cjs; npx tsc --noEmit; npm run lint; npm run build.

## Vendor sign-in codes

`POST /api/integration/v1/businesses/<businessId>/sign-in-code` with `{ "phone": "+91XXXXXXXXXX", "code": "123456" }` and the usual business-scoped credential delivers a one-time code on WhatsApp from that business's connected number, using its approved Authentication template. A business without its own number or template uses the shared sender (`WHATSAPP_OTP_SHARED_SENDER_BUSINESS`, Tany's own `tany-platform`): its number and template. Tany's main app makes the code, limits requests and checks the answer; this service only delivers it, so the WhatsApp token stays in Secret Manager. Answers: 200 sent; 409 with `BUSINESS_INACTIVE`, or `NOT_CONNECTED` / `NO_AUTH_TEMPLATE` when no shared sender is ready either; 502 `SEND_FAILED` when Meta refuses (the reason is in the service log). Every send shows in the sending business's Message Status (the shared sender's, when it is used).

`GET` on the same address sends nothing and reports the sender: `{ ready, problem, sender, template, number, last7Days }`. `problem` is one of the 409 reasons; `last7Days` counts sign-in codes sent from that number by their latest known result. Tany's admin shows it under Vendor OTP access.

Deploy this service before a Tany release that uses it. Test: `npm run test:integration-sign-in-code`.

## Vendor messages

`POST /api/integration/v1/businesses/tany-platform/vendor-message` with `{ "phone": "+91XXXXXXXXXX", "template": "eats_welcome_trial", "parameters": ["..."] }` sends one approved English vendor template from Tany's own number. `parameters` fill `{{1}}`, `{{2}}`, ... in order. Only the Tany sender can use it, and only for Utility templates. Tany's main app decides who gets a message and makes sure it goes once.

A template can have a header picture instead of a text header, added on its page. It is stored with the template, uploaded to Meta when the template is submitted, and downloaded by WhatsApp from the public `GET /api/public/template-images/<id>` on each send, so the caller changes nothing. The id is the picture's SHA-256. Shops' templates can't have one. Banner sources are in `docs/banners`.

Answers: 200 sent. 409, nothing was sent: `NOT_CONNECTED`, `TEMPLATE_NOT_APPROVED`, `TEMPLATE_NOT_UTILITY` (Meta moved it to Marketing), or `TEMPLATE_CHANGED` (the number of values differs). 502 `SEND_FAILED`: Meta refused it. 502 `SEND_UNKNOWN`: no clear answer; it may have arrived, so do not repeat it.

Deploy this service before a Tany release that uses it. Test: `npm run test:vendor-message`.
