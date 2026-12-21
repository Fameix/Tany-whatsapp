# Tany's own WhatsApp number: how the auto-reply answers vendors

Vendors (shop owners and their staff) message Tany's own WhatsApp number. Every message gets exactly one reply. This page
lists, in order, how that reply is chosen and where each fact in it comes from.

## 1. Who is writing

When a message arrives, the service asks the Tany app who owns the sender's number. This is the **vendor desk**: a signed
request from the service to `POST /api/internal/vendor-desk` on the Tany app.

A number belongs to a business when it is:

- the person's sign-in number in Tany (`users.phone`), or
- a number they verified for one product (`user_product_phones`). That number reaches only that product's businesses.

The person may be the business's **owner** or a **staff** member (`dealer_users.role`). One number can belong to up to 5
businesses. Owners are listed first, then the oldest business.

If Tany can't be reached within 4 seconds, the reply is the same one anyone would get (step 3). The bot never guesses
account facts.

## 2. Account answers (live from Tany)

These are checked first. Every figure comes from Tany's database at the moment of the message.

| The vendor sends | Owner gets | Staff get |
|---|---|---|
| A greeting (hi, hello, vanakkam, menu, help) | "Hello, *shop*!" plus a one-line status: plan, days left in the trial, unpaid renewal, new orders waiting. Then a menu: Plan and billing, Pay or change plan, Today's orders, My store link, then the general topics | The same greeting, without the billing rows |
| *my plan*, *subscription*, *billing*, *trial*, *expiry*, *validity*, *due date*, or the **Plan and billing** row | The plan, and either the date it is paid until or the days left in the trial. Whether it renews by itself. A failed renewal, a cancellation, and a plan change waiting to start. A **Pay or change plan** button | The plan name. Billing is left to the owner |
| *payment failed*, *card declined*, *why is my store offline* | The same plan answer, which explains the problem | The same as above |
| *pay*, *upgrade*, *renew*, *subscribe*, *change plan*, or the **Pay or change plan** row | With several businesses: which one first. Then the plans (Starter, Growth, Pro; monthly or yearly) at this business's own prices | "Only the owner can pay" |
| A plan row in that list | A **Pay on Razorpay** button and when the money moves (see section 4) | Not offered |
| *price*, *cost*, *how much* | This business's own prices for its product, and its current plan | The general price answer (step 3) |
| *orders today*, *my orders*, *new orders*, or the **Today's orders** row | Per business: orders since midnight India time, orders open now, and how many wait to be accepted, plus a link to Orders in Tany | The same |
| *my store link*, *shop link*, *my website* | Each business's store link | The same |

A number that isn't in Tany and asks about "my" plan, orders, link or payment gets told plainly that the number isn't
linked, with how to fix it. General questions from that number ("is there a free trial?", "how do I pay?") go to step 3,
like anyone else's.

### What is never sent

- Customers' names, numbers, addresses or order contents. Only counts.
- Billing, prices or payment links to staff.
- Anything about a business the number doesn't belong to.

### Plan states, word for word

| State in Tany | What the owner reads |
|---|---|
| Free | Plan: Free. It never expires and needs no payment. |
| Trial | Plan: X, free trial. N days left, until D. Then one of: *Payment method added: the first charge is on D*, or *No payment method yet. Add one before D to keep your store online.* |
| Active | Plan: X, billed monthly or yearly. Paid until D (N days left). Then *It renews by itself on D*, or *Auto-renew is not set up*. |
| Grace (renewal unpaid, up to 3 days) | The paid period ended on D and the renewal payment has not gone through yet. The store stays online for up to 3 days while Razorpay tries again. |
| Suspended | Your store is offline: the X plan ended on D. Pay to bring it back online straight away. |
| Pilot | Plan: X, free as a pilot until D. |
| From before billing | There is nothing to pay. |
| Extra lines, when they apply | A failed renewal. A cancellation, with the date the store goes offline. A plan change waiting, with its start date. |

## 3. General answers (editable in Super Admin)

Anything that isn't an account question goes to the auto-reply set in **Super Admin → Tany sender → Auto-reply**:

1. A tap on a topic gives that topic's answer.
2. A greeting from a number not in Tany gives the welcome and the topic list.
3. A typed question is matched on keywords. Super Admin's own automations are checked first, then the built-in topics.
   The highest score wins.
4. A 4 to 8 digit number gets a warning not to share sign-in codes. Codes are never stored.
5. Nothing matched: the fallback message and the topic list.

## 4. Payments on WhatsApp (Razorpay)

1. The owner picks a plan in the list.
2. The service asks the vendor desk for a payment link. Tany checks again that this number owns the business.
3. Tany checks the plan fits what the business already has: live cars, vehicles, drivers.
4. Tany creates the same Razorpay subscription the billing page creates (same plan, same start date, same notes) and
   returns Razorpay's own link.
5. The owner taps **Pay on Razorpay** in WhatsApp. Razorpay's secure page opens inside WhatsApp. No cart, and no Tany
   website.
6. Razorpay confirms through its webhook. Tany applies the plan exactly as it does for a payment on the billing page.
   Nothing changes in Tany before that.
7. If that webhook is late or lost, Tany still finds the payment. Every link is recorded in the business's audit log
   (`billing.whatsapp_link`). Tany asks Razorpay about the business's recent links:
   - when the owner next messages (for example *my plan*), at most once a minute, for links from the last 48 hours;
   - in the daily reconcile job, for links from the last 7 days, within the job's per-run limit.

When the money moves:

- An upgrade on a paid plan is charged at once.
- A trial, or a smaller plan, starts charging when the period already covered ends. The message gives that date and
  says nothing is charged today.

Limits:

- 5 links per business per hour.
- A retried WhatsApp delivery never creates a second link.
- If payments are unavailable, the owner is told to use **Settings → Billing** in Tany.

WhatsApp's native in-chat payments (`order_details` with a Razorpay payment configuration) are not used. In India they
cover one-off payments, not the renewing mandates Tany's plans need. They also need separate onboarding in WhatsApp
Manager.

## 5. Setup

| Where | Setting |
|---|---|
| WhatsApp service | `TANY_APP_URL`: the Tany app's https origin, e.g. `https://app.tany.in`. `TANY_VENDOR_DESK_SECRET`: the desk's own key |
| Tany app | `VENDOR_DESK_SECRET`: the same key. `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and the subscription webhook (already set for the billing page) |

The key is not `MESSAGING_SERVICE_SECRET`, which has other uses on this service. Without `TANY_APP_URL` or the key, the service skips the desk. Every vendor then gets the general answers, exactly as before.

## 6. Tests

- Service: `npm run test:vendor-desk` covers every answer above, the signed request, and the failure cases.
- Tany: `tests/vendor-desk.test.ts` covers the token checks. `tests/vendor-desk.integration.test.ts` covers owner versus
  staff, product numbers, and no customer data.
