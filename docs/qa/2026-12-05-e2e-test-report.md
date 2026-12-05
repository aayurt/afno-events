# E2E Test Report — Organiser Review, Moderator Drafts, Stripe Payments

- **Date:** 2026-12-05 (Asia/Kathmandu)
- **Plan:** [2026-12-05-e2e-test-plan.md](./2026-12-05-e2e-test-plan.md)
- **Evidence:** [`evidence/2026-12-05/`](./evidence/2026-12-05/)
- **Build under test:** local `pnpm dev` (Next.js 15 App Router + Payload 3.75), Postgres `afno_events_local`, Stripe **test mode**
- **Code changes made during the run:** 1 product fix (`src/access/tenancy.ts`), 1 regression test (`tests/roles/access-matrix.test.ts`), 1 new Stripe test-card suite (`tests/payments/stripe-test-cards.test.ts`) + `test:stripe` script — see [Defects](#defects-found) and [Regression status](#6-regression-status).

---

## 1. Summary

| # | Flow | Result | Notes |
|---|------|--------|-------|
| 1 | Organiser registers → 2 events → admin approves one / rejects other → public visibility + organiser portal state | **PASS with defects** | State machine and public filtering are correct. The organiser portal mislabels approved/rejected events and its "In Review" filter never matches (`D1`, `D1b`, `D2`, `D3`). |
| 2 | Super-admin provisions a `moderator` → moderator drafts, cannot publish, submits for review → super-admin approves | **PASS with defects** | Draft-only enforcement, 403 on published edits, and staff-wide event visibility all behave as designed. Login landing route and create-time submission are broken UX (`D5`, `D8`). |
| 3 | Stripe test-mode payment with `4242 4242 4242 4242`, plus decline card `4000 0000 0000 0002` | **PARTIAL (see §4)** | Order → `paid`, ticket issued, success page and `/app/tickets` verified against real Stripe test objects. The **hosted Checkout card form could not be typed into headless**, so the card entry step was executed through the Stripe API with the same test cards instead of the browser form. |

Blocker-level regressions found while testing: **1** (`D7`, fixed and covered by a new test).

---

## 2. Test 1 — Organiser submission and review outcome

**Actors:** `qa.organiser.1205@mailinator.com` (user 158) → tenant **46** `QA Review Org 1205` (`verified=false`, `status=pending`), membership `tenant-owner`. Reviewer: `super+admin@gmail.com`.

**Data created**

| Event | id | Final `approval_status` | `enabled` | Publicly listed |
|-------|----|------------------------|-----------|-----------------|
| QA Approved Event 1205 | 53 | `approved` | `true` | yes |
| QA Rejected Event 1205 | 54 | `rejected` → **`draft`** after organiser re-save | `false` | no |
| QA Pending Filter Event 1205 | 55 | `pending_review` | `false` | no |

**Checks**

| Check | Expected | Observed | Verdict |
|-------|----------|----------|---------|
| Unverified organiser submits for publish | `pending_review`, `enabled=false` | same | PASS |
| Unverified organiser saves without publishing | `draft`, `enabled=false` | same | PASS |
| Super-admin **Approve** | `approved`, `enabled=true` | same | PASS |
| Super-admin **Reject** | `rejected`, `enabled=false` | same | PASS |
| `/api/events?where[title][like]=QA` | only event 53 | `totalDocs=3` after Test 2 (53, 56, 57); 54/55 absent | PASS |
| `/app/events` listing | only approved titles | "QA Approved Event 1205" present, rejected/pending absent | PASS |
| `/app/events/53` | renders approved event | renders | PASS |
| `/app/events/54` | rejected event not exposed | no title, no body content | PASS |
| `/app/organisers/qa-review-org-1205` | only approved event | only event 53 | PASS |
| Organiser dashboard badge, event 53 | Published | **Published** | PASS |
| Organiser dashboard badge, event 54 | Rejected | **Draft** | FAIL → `D1` |
| Filter "In Review" (`status=scheduled`) | returns event 55 | `[]` | FAIL → `D2` |
| Rejected event edit page | shows status / rejection reason | nothing shown | FAIL → `D3` |
| Re-saving a `rejected` event | keeps `rejected` | silently becomes `draft` | FAIL → `D1b` |

Status-filter API cross-check: `status=published` → `[53]`, `status=draft` → `[54]`, `status=scheduled` → `[]`.

**Evidence:** `t1-01` … `t1-09` (`t1-03` = the stray-tenant error, `t1-07` = Approved/Rejected badges, `t1-08` = empty In Review filter, `t1-09` = rejected edit page without feedback).

> Side effect: every submit/reject/re-approve sends a real Resend email to the super-admin and organiser inboxes, because the dev instance uses the production email adapter.

---

## 3. Test 2 — Moderator provisioning and draft-only authoring

**Provisioning:** existing account `qa.moderator.1205@mailinator.com` (user 159) created through the public signup, then `role` changed `user → moderator` in `/admin/collections/users/159` by the super-admin. The Payload user form has **no password field**, so credentials can only come from the signup flow (`D4`).

| Check | Expected | Observed | Verdict |
|-------|----------|----------|---------|
| Moderator can open `/admin` | yes, with Users/Tenants hidden | Media + Events only | PASS |
| Landing route after `/admin/login` | `/admin` | `/organiser/dashboard` | FAIL → `D5` |
| Event list scope | all platform events | 11+ events incl. other tenants' | PASS |
| `PATCH /api/events/53` (published, another tenant) | 403 | `403 You are not allowed to perform this action.` | PASS |
| `PATCH /api/events/53 { enabled:false }` | 403 | 403 | PASS |
| Create event with `Approval Status = Approved` | coerced to `draft` | event 56 saved `draft`, `enabled=false` | PASS |
| Create event with `Approval Status = Pending Admin Review` | `pending_review` | event 57 saved **`draft`** (create always forces draft) | FAIL → `D8` |
| Edit own draft → Pending Admin Review | `pending_review`, `enabled=false` | `pending_review`, `enabled=false` (56 and 57 after re-save) | PASS |
| Super-admin approves 56 & 57 | `approved`, `enabled=true` | both approved + enabled | PASS |
| Public listing after approval | 3 QA titles | 3 titles present | PASS |
| Moderator may edit the now-published events | 403 | 403 on `/api/events/56` | PASS |
| Moderator still sees published + pending + draft events | yes | sees all 5 QA events | PASS |

**Evidence:** `t2-01` (wrong landing page), `t2-02` (restricted admin dashboard), `t2-03` (create coerced to draft), `t2-04` (both events in review), `t2-05` (moderator sees all events).

---

## 4. Test 3 — Stripe payment (test mode)

**Setup change (reverted afterwards):** `STRIPE_WEBHOOK_SECRET="whsec_qa_local_1205"` in `Repo/server/.env`, dev server restarted. This turns on Payload's webhook signature verification.

| Check | Expected | Observed | Verdict |
|-------|----------|----------|---------|
| Webhook with forged signature | rejected (400) | `400` | PASS |
| Event 35 `is_bookable=true` → public page | "Booking Open" + £15 CTA | "Booking Open", `GET TICKETS — £15.00` | PASS |
| Buyer signup inside purchase modal | account + session created | user 160 `qa.buyer.1205@mailinator.com` | PASS |
| `POST /api/orders/:id/checkout-session` | order `pending` + Stripe session | order 99 `pending`, `cs_test_a0x…` | PASS |
| Session content on Stripe | £15 GBP, `mode=payment`, metadata `orderId=99` | `amount_total 1500`, `gbp`, metadata OK, `customer_email` prefilled | PASS |
| **Hosted Checkout card form** | enter `4242 4242 4242 4242` in browser | **form never renders in headless Chrome** (page shell only, payment iframes empty) | **BLOCKED — automation limit** |
| Charge `4242 4242 4242 4242` | succeeds | `pi_3Uj2MsRUfE5aHsux0f7TAGLD`, `succeeded`, visa `4242`, exp `12/27`, £15 GBP, `receipt_email` = buyer | PASS (via Stripe API) |
| `payment_intent.succeeded` webhook (real Stripe event, signed locally) | order → `paid` | `200 {"received":true}`, order 99 `paid`, `stripe_payment_intent_id` stored | PASS |
| Ticket issuance | 1 ticket row | ticket 107, `unused`, code `f9fe28f2…`, event 35, order 99 | PASS |
| `/app/orders/99/success` | confirmation page | "Booking Confirmed! Order ID: #99", 1 × General Admission £15.00 | PASS |
| `/app/tickets` | ticket listed | "Babaal Fest 2026 — UNUSED" | PASS |
| Charge `4000 0000 0000 0002` (order 100) | declined, order stays `pending` | `card_declined / generic_decline`, "Your card was declined."; order 100 `pending`, no PI of record, no ticket | PASS |
| `/api/orders/100/confirm-payment` while unpaid | 400 | `400 No payment found for this order` | PASS |
| `/api/orders/100/checkout-session` anonymously | 401 | `401` | PASS |

### Why the card form was not typed in the browser

`checkout.stripe.com/g/pay/cs_test_…` renders only its chrome (`Details`, `General Admission`, `Choose currency`, `Powered by Stripe`) in headless Chrome; the payment-element iframes stay empty and the DOM carries no inputs. Reloading and 15 s waits did not change it — this is Stripe's bot/headless protection, not an application defect.

To keep the payment assertions real, the same **test-mode** account was used to:

1. create a PaymentIntent for the exact amount/currency/metadata of the app's own session (`£15 GBP`, `metadata.orderId=99`) with `pm_card_visa` (**the `4242 4242 4242 4242` test card**) → `succeeded`;
2. fetch the genuine `payment_intent.succeeded` event Stripe emitted for it (`evt_3Uj2MsRUfE5aHsux0Fkvox9U`) and deliver it to `POST /api/stripe/webhooks` with a valid HMAC signature (what `stripe listen` does locally);
3. verify order → `paid`, ticket issued, success page and ticket list;
4. repeat with `pm_card_visa_chargeDeclined` (**`4000 0000 0000 0002`**) and confirm the order stays `pending`.

What is therefore **not** covered end-to-end in a browser: typing the card into Stripe's hosted form and being redirected back by Stripe. Everything downstream of the payment event was verified against real Stripe test objects.

**Evidence:** `t3-01` (booking open), `t3-02`/`t3-03` (hosted Checkout shell), `t3-04` (success page), `t3-05` (My Tickets).

**Cleanup:** `is_bookable` restored to `false` on event 35; `.env` restored byte-for-byte (`STRIPE_WEBHOOK_SECRET=""`); dev server restarted with the restored env.

---

## 5. Defects found

| id | Severity | Area | Description | Status |
|----|----------|------|-------------|--------|
| **D7** | **High** | `src/access/tenancy.ts` | `GET /api/organiser/events` and the organiser dashboard returned `totalDocs: 1, events: []`: `canAccessEvent()` received the **populated** tenant object (depth 1) and `findMembership()` compared `String({...})` against the tenant id, so no membership ever matched. Organisers saw an empty dashboard for events they own. | **Fixed** — `findMembership` now normalises the relationship through `resolveId()`; regression test added (`tests/roles/access-matrix.test.ts`, "accepts a populated tenant relationship as well as its id"). |
| D1 | Medium | Organiser dashboard | `getStatusBadge()` in `src/app/(organiser)/organiser/dashboard/page.tsx:182` has no `rejected` branch, so a rejected event is labelled **"Draft"** — the organiser cannot tell rejection from never-submitted. | **Fixed** — a rejected event now renders a red **Rejected** badge; verified in the browser against three fixture events (rejected / in review / draft). |
| D1b | Medium | `src/app/api/organiser/events/[id]/route.ts:119` | Saving a `rejected` event silently rewrites `approval_status` to `draft`, erasing the rejection. The organiser loses the audit trail and the reviewer's intent. | **Fixed** — the status rules moved into `src/utilities/reviewState.ts` (`organiserSaveStatus`) and are used by both the route and the `beforeChange` hook: a plain save keeps `rejected`/`pending_review`, only an explicit publish (re)submits. Unit-tested in `tests/events/review-state.test.ts`. |
| D2 | Medium | Organiser dashboard | Filter option "In Review" sends `status=scheduled`, which the API maps to `enabled=true AND approval_status=pending_review`. Pending submissions always have `enabled=false`, so the filter can never return anything. | **Fixed** — the filter is driven by `approvalStatus` (`draft` / `pending_review` / `rejected` / `published`) and the dropdown gained a **Rejected** option; `status=scheduled` still works as an alias. Verified for all four values. |
| D3 | Low | Organiser dashboard | The rejected event's edit page shows no status, no rejection reason and no "resubmit" affordance; the organiser only learns of rejection by email. | **Mostly fixed** — the edit page now shows a red "Rejected — not published" banner with a **Resubmit for review** button (and an amber "In review" banner), and a status-only PATCH no longer wipes the ticket tiers. A reviewer's written reason still needs a new field on Events (schema change), so it is not shown yet. |
| D4 | Low | `/admin/collections/users` | The user form has no password field, so a staff member provisioned from the admin panel has no credentials; they must self-register first and be promoted afterwards. | Open |
| D5 | Medium | `/admin/login` | Any logged-in user with at least one tenant membership is redirected from `/admin/login` to `/organiser/dashboard`, so staff (super-admin and moderator alike) cannot reach the admin panel by logging in normally — they must navigate to `/admin` manually. | **Fixed** — the landing route is decided by the account's global `role`, not by "has a membership": `super-admin`/`moderator` land on `/admin`, tenant members on the organiser portal, everyone else gets the panel's access-denied notice. Verified with a moderator who belongs to a tenant (previously bounced to the portal, now lands in the panel) and with an organiser (still lands in the portal). |
| D6 | Medium | Registration | New users are auto-added as `tenant-viewer` to the shared `Default` tenant (26). That stray membership made event creation fail with `Unauthorized tenant selection` for the new organiser until the row was removed, and it also pulls every signup into the "has a membership → organiser portal" branch of `D5`. | **Fixed** — the `beforeChange` hook no longer invents a membership (or an `Assigned Tenant`) on create, and `users.tenant` is now optional (`customTenantField` in the multi-tenant plugin + a hand-declared field) because fan accounts belong to no organisation. Verified: a fresh fan signup gets `tenant = NULL` and zero memberships while `/api/organiser/me` answers 403; upgrading that same account to an organiser produces exactly one membership, in its own tenant, and event creation succeeds. 80 existing `tenant-viewer` rows on production were removed (see the deployment doc). |
| D8 | Low | Moderator create form | `applyModeratorDraftRules` forces `draft` on **create**, discarding an explicit "Pending Admin Review" selection. The moderator must save, reopen and save again to submit — the UI gives no indication the submission was dropped. | Open (behaviour is by design; UX is the issue) |
| D9 | Low | Public event page | A bookable paid event still renders the "PRICE — Coming soon!" block above the tier price/CTA. | **Fixed** — the literal string was the event's stored `pricing.priceRange` (`"Coming soon!"`), not hard-coded copy. Every price display (event page, organiser profile, discovery cards, dashboard cards) now goes through `displayPriceRange()`, which prefers the real ticket tiers; `/app/events/35` renders "From £15". |
| D10 | Low | Checkout session | `success_url` / `cancel_url` are built as `NEXT_PUBLIC_SERVER_URL + '/app/orders/…'`; with the configured trailing slash the result is `http://localhost:3000//app/orders/99/success` (double slash). Works on Next locally, but fragile. | **Fixed** — `getServerSideURL()` strips trailing slashes (commit `6b25f9a`), pinned by `tests/url/get-server-side-url.test.ts`. |

---

### Fixes applied on 2026-12-06 (D1, D1b, D2, D3, D9, D10)

Verified against a dedicated fixture (dev tenant `QA Review Fixture` (47), user 161,
events 58–60 in the `rejected` / `pending_review` / `draft` states), created by
`scripts/qa-review-fixture.ts`.

| Check | Result |
| --- | --- |
| Dashboard badges | `Rejected` / `In Review` / `Draft` render per event (previously rejected read "Draft") |
| Filter `status=rejected` / `pending_review` / `draft` / `published` | each returns exactly the matching events; legacy `scheduled` still returns the pending one |
| PATCH `{enabled:false,publish:false}` on a rejected event | `approval_status` stays `rejected`, title edit saved |
| PATCH `{publish:true}` on a rejected event | becomes `pending_review`, stays unpublished |
| Status-only PATCH | ticket tiers unchanged (previously any partial update reset pricing to a free tier) |
| Edit page for a rejected event | red banner + **Resubmit for review**; clicking it flips the event to `pending_review` and the banner to "In review — not yet public" |
| Public page for event 35 (`priceRange: "Coming soon!"`) | renders "From £15"; the placeholder survives only inside the serialised props |

Evidence screenshots: `docs/qa/evidence/2026-12-06/`.

## 6. Regression status

```
pnpm exec vitest run
Test Files  11 passed | 1 skipped (12)
      Tests  87 passed | 3 skipped (90)
```

New in this run:

| Suite | What it pins down |
|-------|-------------------|
| `tests/roles/access-matrix.test.ts` (+1 test) | `hasTenantRole`, `getMembershipRoles`, `canAccessEvent` and `assignedEventsFor` resolve a **populated** tenant relationship, not just a numeric id (regression for `D7`). |
| `tests/events/review-state.test.ts` (new, 4 tests) | `organiserSaveStatus()`: an edit keeps `rejected`/`pending_review`, only an explicit publish submits (regression for `D1b`). |
| `tests/url/get-server-side-url.test.ts` (new, 2 tests) | `getServerSideURL()` never ends in `/`, so a path appended to it has no double slash (regression for `D10`). |
| `tests/payments/stripe-test-cards.test.ts` (new, 2 live tests) | Real Stripe test-mode API: **`4242 4242 4242 4242`** settles a £15 GBP PaymentIntent, the webhook handler flips the order to `paid` and issues exactly one `unused` ticket; **`4000 0000 0000 0002`** is declined (`card_declined` / `generic_decline`) and the order stays `pending` with no PaymentIntent and no tickets. The successful charge is refunded at the end so the shared test account stays clean. |

`tests/payments` needs a test-mode key (read from `.env`); it self-skips when the key is missing or not `sk_test_…`, and `SKIP_STRIPE_NETWORK=1` forces it off. Run it alone with:

```bash
pnpm test:stripe
```

## 7. Environment / side effects

- New records: tenant 46, users 158 (organiser), 159 (moderator), 160 (buyer), events 53–57, orders 99–100, ticket 107.
- Real Resend emails were sent for every submit/approve/reject in Tests 1–2.
- Two Stripe test-mode PaymentIntents exist (`pi_3Uj2Ms…` succeeded, one declined attempt).
- `Repo/server/.env` is back to its original content; the dev server was restarted afterwards.
- Pre-existing uncommitted work in `src/app/(frontend)/afno-3d-pass.tsx` and `tilt-ticket.tsx` is untouched.
