# E2E Test Plan — Organiser Review, Moderator Drafts, Stripe Payment

- **Date:** 2026-12-05 (Asia/Katmandu)
- **Environment:** local dev, `http://localhost:3000`, Postgres `afno_events_local`
- **Browser tooling:** `agent-browser` 0.38.1 (Chrome/CDP)
- **Status:** approved plan — run report: [`2026-12-05-e2e-test-report.md`](./2026-12-05-e2e-test-report.md)
- **Evidence:** [`evidence/2026-12-05/`](./evidence/2026-12-05/)

## 1. Goal & Success Criteria

Three end-to-end flows are verified in the UI, in Postgres, and via the public/Stripe APIs. Deviations are captured with severity, repro steps, and screenshots.

1. **Organiser → Review:** a new organiser registers, creates two events (`pending_review`), the super-admin approves one and rejects the other; the approved event appears in public listings and the rejected one does not; the organiser portal shows both with distinguishable states.
2. **Moderator → Review:** the super-admin provisions a `moderator`; the moderator logs into the Payload admin, sees all events, cannot edit a published event, creates/edits drafts, submits them for review, and the super-admin approves them.
3. **Stripe payment:** a buyer pays for a paid ticket through hosted Stripe Checkout **in test mode** with card `4242 4242 4242 4242`; the payment settles, the order becomes `paid`, and a ticket is issued. A declined card (`4000 0000 0000 0002`) leaves the order `pending` with no ticket.

## 2. Environment & Access

| Item | Value |
|---|---|
| App | `http://localhost:3000` (dev server) |
| Database | Postgres `afno_events_local` on `127.0.0.1:5432` (URI from `Repo/server/.env`) |
| Super admin account | `super+admin@gmail.com` / *<stored in the password manager>* |
| Stripe | test-mode secret key in `.env`; hosted Checkout; currency GBP |
| Public surfaces | `/app/events` (+ `?q=`), `/app/events/[id]`, `/app/organisers/[slug]`, `/api/events` |

### Local Stripe settlement prerequisite

Webhooks are handled by `@payloadcms/plugin-stripe` at `POST /api/stripe/webhooks`. When
`STRIPE_WEBHOOK_SECRET` is empty the plugin silently ignores every event, so an order can never
leave `pending` in local dev. Verified by probe (bogus signature returned `200 {"received":true}`).

Workaround used for this run:

1. generate a local secret (`whsec_qa_local_1205`) and set `STRIPE_WEBHOOK_SECRET` in the
   gitignored `Repo/server/.env`;
2. restart the dev server so the secret is loaded;
3. after the hosted Checkout completes, forward the real `checkout.session.completed` event with a
   locally generated signature (`t=<ts>,v1=HMAC_SHA256(secret, "<ts>.<payload>")`). This is
   functionally identical to `stripe listen` forwarding; the Stripe CLI is not installed locally.

## 3. Test Data

All QA data uses a `QA … 1205` prefix and Mailinator addresses so it is easy to identify and clean up.

| Entity | Value |
|---|---|
| Organiser | name `QA Organiser`, org `QA Review Org 1205`, `qa.organiser.1205@mailinator.com` / *<QA test password, not recorded here>* |
| Event A | `QA Approved Event 1205` — free pricing, `QA Hall London`, 2027-02-14 18:00 |
| Event B | `QA Rejected Event 1205` — free pricing, `QA Hall London`, 2027-02-14 18:00 |
| Moderator | name `QA Moderator`, `qa.moderator.1205@mailinator.com` / *<QA test password, not recorded here>* (signup, then role change) |
| Moderator Event C | `QA Moderator Edit 1205` — created attempting "Approved" (coercion check), then edited to "Pending Admin Review" |
| Moderator Event D | `QA Moderator Create 1205` — created directly as "Pending Admin Review" |
| Buyer | `qa.buyer.1205@mailinator.com` / *<QA test password, not recorded here>* (created in the checkout modal) |
| Paid event | existing **event 35 `Babaal Fest 2026`** — paid, approved, enabled, £15, 2026-12-12, General Admission |

## 4. Test 1 — Organiser Registration → Super-admin Review → Visibility

| # | Step | Expected |
|---|---|---|
| 1.1 | Open `/organiser/register`, submit org/name/email/password | Account + tenant created (`verified=false`, `status=pending`), owner membership, redirected to `/organiser/dashboard`, verification banner shown |
| 1.2 | Create Event A at `/organiser/events/new` (free, future date), click the primary CTA (labelled "SUBMIT FOR REVIEW") | Success; dashboard shows **In Review**; DB `approval_status=pending_review`, `enabled=false` |
| 1.3 | Repeat for Event B | Same as 1.2 |
| 1.4 | Fresh session → `/admin/login` as super-admin → `/admin/collections/events`; open Event A, set **Approval Status = Approved**, save | DB `approved` + `enabled=true` |
| 1.5 | Open Event B, set **Approval Status = Rejected**, save | DB `rejected` + `enabled=false` |
| 1.6 | Anonymous: `/app/events?q=QA Approved Event 1205` / `?q=QA Rejected Event 1205`, event detail, organiser public page, unauthenticated `GET /api/events?where[title][like]=QA` | Approved visible everywhere; rejected absent from all public surfaces |
| 1.7 | Re-login as brand account; dashboard unfiltered + each status filter; open B's edit page | Both events listed; A = **Published**; B should be clearly rejected (record actual badge); filters behave; check for rejection reason/feedback |

## 5. Test 2 — Super-admin Creates Moderator → Draft → Review

| # | Step | Expected |
|---|---|---|
| 2.1 | Signup moderator at `/app/auth/register`; super-admin sets **Role = Moderator** in `/admin/collections/users` | DB `role=moderator`. Record: admin user-create has no password field (moderators must sign up first) |
| 2.2 | Moderator `/admin/login` → inspect landing page and `/admin/collections/events` | Panel access granted; all events visible; Users/Tenants hidden. Record actual login landing |
| 2.3 | Negative: open an existing **approved** event, change title, save | Save blocked (403 "Published events can only be edited by a platform admin"), no data change |
| 2.4 | Create Event C in admin (tenant Moon Events, future date, free) attempting **Approved** | Saved with `approval_status=draft`, `enabled=false` (moderator coercion) |
| 2.5 | Edit Event C → **Pending Admin Review** → save | DB `pending_review`, `enabled=false`; notification email dispatched |
| 2.6 | Create Event D directly as **Pending Admin Review** | DB `pending_review`, `enabled=false` |
| 2.7 | Super-admin approves C and D via `/admin/collections/events` | DB `approved` + `enabled=true` for both |
| 2.8 | Moderator refreshes list; tries to edit approved C; public listing/API checks | Visible but edit blocked; C and D visible publicly; no draft/pending leaks |

## 6. Test 3 — Stripe Payment with Test Card 4242

| # | Step | Expected |
|---|---|---|
| 3.1 | Set webhook secret, restart dev server, probe webhook with bad signature | `400` (verification active); app/login still healthy |
| 3.2 | Super-admin edits event 35, ensures **Open for booking** is checked | Detail page shows **Booking Open** |
| 3.3 | Anonymous `/app/events/35` → 1 × General Admission → **Get Tickets** → signup (`qa.buyer.1205@…`) | Order created (`pending`, £15), redirected to hosted Stripe Checkout |
| 3.4 | Checkout: card `4242 4242 4242 4242`, expiry `12/34`, CVC `123`, pay | Redirect to `/app/orders/<id>/success`; Stripe session `payment_status=paid`, `amount_total=1500`, visa 4242 |
| 3.5 | Forward signed `checkout.session.completed` webhook | `200 {"received":true}`; DB order `paid`; `tickets` row `unused`; success page shows **Booking Confirmed**; `/app/tickets` lists it; `GET /api/orders/<id>` = paid |
| 3.6 | Repeat with decline card `4000 0000 0000 0002` | Stripe shows decline; order stays `pending`; no ticket; `/app/orders/<id>/cancel` shows retry UI |
| 3.7 | Negative/API: unauth checkout-session (`401`), other buyer (`403`), bad webhook signature (`400`) | Documented |

### Fallbacks

- Stripe's cross-origin card iframe resists automation → try `agent-browser frame` / click+keyboard typing; if still blocked, complete the same £15 charge through the app's own PaymentIntent path (`pm_card_visa` + `/api/orders/:id/confirm-payment`) and mark the card-entry step as automation-limited.
- Dev server cannot be restarted → stop Test 3 and report the blocker (no fake "paid" outcomes).

## 7. Verification Matrix

- **DB:** `events(approval_status, enabled, is_bookable)`, `tenants(verified,status)`, `users(role)`, `users_tenants`, `orders(status, total_amount, stripe_checkout_session_i_d)`, `tickets(status, order_id)`.
- **API:** anonymous `/api/events` leak checks; `/api/orders/:id`; webhook 200/400.
- **Unit guardrails (read-only):** `pnpm exec vitest run tests/roles` and `pnpm exec vitest run src/utilities/stripeWebhooks.test.ts src/collections/Orders/stock.integration.test.ts`.

## 8. Known Findings to Watch (report, don't fix mid-run)

- **D1** Rejected event renders as **Draft** on the organiser dashboard (no rejected branch in `getStatusBadge`).
- **D2** Organiser "In Review" filter queries `enabled=true AND pending_review`, but pending events are `enabled=false` → likely empty.
- **D3** No rejection reason/feedback surfaced in the organiser portal.
- **D4** Payload admin user-create has no password field (moderator must sign up first).
- **D5** Moderator with Default-tenant membership may be sent to `/organiser/dashboard` rather than `/admin` at login.
- **D6** Local Stripe cannot settle payments without `STRIPE_WEBHOOK_SECRET` + webhook forwarding (environment gap).

## 9. Side Effects & Cleanup

- Submitting organiser/moderator events sends real approval emails through Resend to the configured admin addresses.
- New tenant/users/events/orders/tickets are left in place for inspection and listed in the report; no destructive cleanup.
- Event 35's **Open for booking** flag is reverted to its original value after the payment tests.
- The local `STRIPE_WEBHOOK_SECRET` value stays in `.env` (gitignored) so repeat runs work.

## 10. Out of Scope

Source-code changes, migrations, refunds, stock-limit/multi-ticket scenarios, production data, and fixes for defects found during the run (separate approval).
