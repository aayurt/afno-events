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

## Still open (needs a product/ops decision)

1. **Payments cannot go live as configured.** Production `payload.config.ts` has
   `isTestKey: true` and `.env` holds an `sk_test_…` key with an empty
   `STRIPE_WEBHOOK_SECRET`. With an empty secret `@payloadcms/plugin-stripe`
   skips signature verification *and* event handling, so real Stripe events are
   ignored: orders are only ever marked paid by the browser return trip.
   Going live needs live keys, a dashboard webhook secret in `.env`, and the
   `isTestKey` flag flipped.
2. **The server git checkout is 105 commits behind and dirty.** It is no longer
   used to serve code (only the rsync'd standalone runs), but `payload
   migrate:status` reads `src/migrations` from it, so its output is misleading.
   Re-clone or `git reset --hard` it before the next schema work.
3. **Formal migrations were never run against Neon.** The schema now satisfies
   the deployed code, but the pending-migration list should be reconciled so the
   next schema change is not another manual patch.
4. Product defects D1–D6, D8–D10 from `2026-12-05-e2e-test-report.md` remain open
   by design (they are UX/behaviour defects, not deployment blockers).
