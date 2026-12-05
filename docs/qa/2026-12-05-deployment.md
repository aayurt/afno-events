# Production deployment — 2026-12-05

Deploys the QA work from the 2026-12-05 E2E run (`2026-12-05-e2e-test-plan.md`,
`2026-12-05-e2e-test-report.md`) to <https://afnoevents.co.uk>.

- Target: `SuperVPS` (`root@82.165.181.153`), `/var/www/vhosts/afnoevents.co.uk`,
  PM2 app `multi-tenant-portfolio` (cluster, 2 × worker, port 8080).
- Method: `./build-local.sh` — local Next.js standalone build → rsync → PM2
  reload → health check (the repo's documented production path; the
  `deploy.sh` / `direct-deploy.sh` server-side builds and the GitHub workflow
  are the older, unused route).
- Commits: `53f8f22` (access fix), `94273a8` (Stripe tests), `1799598` (QA
  docs), `585eba4` (3D inline styles), `aaf8fae` + `aae38c8` (deploy
  hardening), `6b25f9a` (SEO URL normalisation).

## What shipped

| Change | Type | Verified |
| --- | --- | --- |
| `findMembership()` resolves populated tenant objects (D7) | product fix | build + local tests |
| `pnpm test:stripe` — 4242 success / 4000…0002 decline | tests | local, live Stripe test mode |
| `docs/qa/*` plan, report, 19 screenshots | docs | — |
| `build-local.sh`: linux bcrypt prebuilds + Mach-O guard + DB-backed health check | deploy tooling | proven by a second deploy |
| `getServerSideURL()` trailing-slash normalisation | SEO fix | prod HTML |

No database migrations are introduced by the change set itself.

## Incident 1 — deploy broke every dynamic route (fixed)

The first deploy made `/` return 200 while `/app/events`, `/api/*` and `/admin`
returned **500**:

```
Error: No native build was found for platform=linux arch=x64 runtime=node abi=127
  loaded from: .next/standalone/node_modules/.pnpm/bcrypt@6.0.0/node_modules/bcrypt
```

`build-local.sh` runs the build on macOS, so the traced `bcrypt` package carried
`prebuilds/darwin-arm64` only; the rsync replaced the VPS's working copy. Only
`sharp`/`@img` were protected, and the health check hit `/`, which is
prerendered HTML and stays 200 when the runtime is dead.

Fix, in `build-local.sh`:

1. cache linux-x64 bcrypt prebuilds at `.native/bcrypt-linux-x64` on the server
   (downloaded from npm the first time), restore them after every rsync and
   delete the darwin/win32 copies;
2. abort if any `Mach-O` `.node` file survives the sync;
3. health-check `/api/events?limit=1` (DB-backed) alongside `/`.

Service was restored within the same session by dropping the linux prebuild in
by hand; the hardened script then re-deployed cleanly twice.

## Incident 2 — production schema drift (fixed)

After the runtime came back, the logs showed a live `42P01`:

```
relation "users_rels" does not exist
  at … /admin/[[...segments]]/page.js   (Payload users query joining users_rels)
```

The code deployed here is 105 commits ahead of the server's git checkout, and
the Neon database never received the matching migrations:

- `users_rels` — missing entirely (backs `Users.assignedEvents`, hasMany);
- `enum_users_role` — `user,admin,super-admin`, no `moderator`;
- `enum_users_tenants_roles` — `tenant-admin,tenant-viewer`, no
  `tenant-owner`/`tenant-manager`/`tenant-check-in`.

Applied additively after a full dump
(`.db-backups/afno-prod-20261205T173325Z.sql`): created `users_rels`
(+ `order`/`events_id` indexes) and added the three tenant roles plus the
`moderator` role value. No destructive statement was run. The `42P01` errors
stopped immediately (count frozen at the pre-fix value).

Everything else the code needs already existed in Neon: `events.approval_status`
(`draft,pending_review,approved,rejected`), `events.enabled`,
`events_pricing_ticket_types.{max_per_order,total_stock}`,
`orders.stripe_payment_intent_i_d`, `subscribers`, `users_tenants*`.

## Incident 3 — localhost in production metadata (fixed)

Production HTML served `og:url = http://localhost:3000` and
`og:image = http://localhost:3000//website-template-OG.webp` — the production
build had been produced from a local `.env.production` pointing at localhost,
and `getServerSideURL()` concatenated a path onto a value that already ended in
`/`. `.env.production` now holds `https://afnoevents.co.uk` and the helper
strips trailing slashes; production now serves
`https://afnoevents.co.uk/website-template-OG.webp`.

## Verification after deploy

```
/                       200      /api/events?limit=1     200
/app/events             200      /api/organiser/events   401 (auth enforced)
/app/events/48          200      /admin, /admin/login    200
/app/tickets            200      /organiser/login        200
```

- PM2 `multi-tenant-portfolio` (88, 89) online after `pm2 reload`; `pm2 save` done.
- Standalone `public/media` symlink intact (1,197 uploaded files).
- No new `42P01` / bcrypt errors since the fix; no QA/test rows exist on Neon.
- No `localhost:3000` left in production HTML.

## Follow-up: checkout sync and migration reconciliation

The production git checkout (`/var/www/vhosts/afnoevents.co.uk`) was 105 commits
behind with 102 locally modified files (mostly formatter noise — trailing
semicolons — plus commented-out tenant-domain routing). It no longer serves
traffic, but `payload migrate:status` reads `src/migrations` from it, so its
state was misleading.

Done:

- backed up the dirty tree to `/root/backups/checkout-dirty-20261205T175433Z.tar.gz`
  and to `git stash` (`pre-sync snapshot 20261205T175433Z`), then
  `git fetch && git reset --hard origin/main` → checkout now at `1c06d7d`, clean;
- the checkout's `node_modules` predates the new dependencies, so the Payload
  CLI cannot run there until someone runs `pnpm install` (the deployed app is
  unaffected — it runs from the rsynced standalone).

Migrations were then reconciled against Neon (dump first:
`.db-backups/afno-prod-premigrate-20261205T175316Z.sql`):

| Migration | Action | Why |
| --- | --- | --- |
| `20260210_080957` | baselined | bare `CREATE TYPE/TABLE`; schema came from the original `dev` push |
| `20260226_085456` | baselined | bare `CREATE TABLE`; tenants/users_tenants* already exist |
| `20260915_add_subscribers` | version tables created, then baselined | `subscribers` existed, `_subscribers_v*` did not |
| `20260921_model3_organiser_approval` | baselined | columns exist; its `UPDATE … SET status='verified'` would have wrongly verified the 7 pending tenants |
| `20261003_event_order_limits` | applied | `ADD COLUMN IF NOT EXISTS` |
| `20261003_ticket_max_per_order` | applied | idempotent |
| `20261003_ticket_total_stock` | applied | idempotent |
| `20261204_moderator_role` | applied | enum value |
| `20261204_tenant_roles` | applied | creates `users_tenants_assigned_events` + enum values |

`payload migrate` itself could not be used: run from a Mac it hung with no
output (interactive prompt, no TTY) and on the VPS the checkout's
`node_modules` no longer matches. The idempotent DDL of the five unapplied
migrations was executed verbatim through `psql` in a transaction and the
matching `payload_migrations` rows were written (batch 3), so
`payload migrate:status` now reports **Ran: Yes** for all 10 files.

Tenant approval state was preserved (7 `pending`, 27 `verified` before and
after). Production re-checked afterwards: `/`, `/app/events`,
`/app/events/48`, `/app/tickets`, `/admin`, `/api/events` all 200.

## Second deploy: 2026-12-06 (review-loop fixes)

Shipped commit `6472461` (D1, D1b, D2, D3, D9, D10 from the E2E report) with
`build-local.sh` after backing up the running standalone to
`/root/backups/standalone-predeploy-20261205T184353Z.tar.gz`.

The deploy log confirmed the native-binary guards worked end to end: sharp
0.32.6 and bcrypt both verified inside the Linux standalone, no `Mach-O`
binary survived, and PM2 reloaded ids 88/89 with `/` and `/api/events` both
200.

Post-deploy checks:

| Check | Result |
| --- | --- |
| `/`, `/app/events`, `/app/tickets`, `/organiser/login` | 200 |
| `/api/organiser/events?status=rejected` unauthenticated | 401 (route mounted, still guarded) |
| New edit-page code in the deployed bundle | `grep "Resubmit for review"` hits the server and client chunks |
| Production data that motivated D9 | event 39 (`paid`, `priceRange: "Coming Soon!"`, unpublished) now renders through `displayPriceRange()` |
| Production data that motivated D2 | event 49 is `pending_review`, the state the old "In Review" filter could never match |

## Third deploy: 2026-12-06 (D5, D6)

Shipped commit `1e9a062` with `build-local.sh`. No migration: `users.tenant_id`
was already nullable on Neon, and the change only makes the plugin stop
insisting on a value.

| Check | Result |
| --- | --- |
| Deploy | sharp/bcrypt verified, no `Mach-O` binaries, PM2 reloaded 88/89, health check 200 |
| `/`, `/app/events`, `/organiser/login`, `/admin/login`, `/api/events` | 200 |
| Old hook in the bundle | `grep "No \"default\" tenant found"` → no hits (hook gone) |
| New field in the bundle | the optional tenant description ships in `chunks/1612.js` |
| Live sign-up on production | new account `user`, `tenant_id` NULL, **0** memberships (then deleted again) |

### Data cleanup (D6)

`scripts/cleanup-default-tenant-memberships.sql` removed the memberships the old
hook had created: 80 `users_tenants` rows (all `tenant-viewer`, all on the empty
`Default` tenant 26, all held by global `user` accounts, none of whom had any
other organisation) plus their 80 role rows, and cleared the 80 `users.tenant_id`
values that pointed at tenant 26.

Reversible: the dropped rows are copied to `users_tenants_default_cleanup_20261206`
and `users_tenants_roles_default_cleanup_20261206` before deletion. Post-run:
13 organisation memberships remain, 0 rows reference the Default tenant.

## Still open (needs a product/ops decision)

1. **Payments cannot go live as configured.** Production `.env` holds an
   `sk_test_…` key with an empty `STRIPE_WEBHOOK_SECRET`. With an empty secret
   `@payloadcms/plugin-stripe` skips signature verification *and* event
   handling, so Stripe events are ignored entirely and orders are only ever
   marked paid by the browser return trip. Going live needs an `sk_live_…` key
   plus the dashboard webhook secret for
   `https://afnoevents.co.uk/api/stripe/webhooks`. `isTestKey: true` in
   `payload.config.ts` only changes admin UI links to the Stripe dashboard, not
   payment behaviour, but it should be flipped at the same time.
2. **The production checkout's `node_modules` is stale.** The checkout itself is
   now at `origin/main` and clean; run `pnpm install` there before using
   `payload` CLI commands on the VPS.
3. Product defects D1–D6, D8–D10 from `2026-12-05-e2e-test-report.md` remain open
   by design (they are UX/behaviour defects, not deployment blockers).
