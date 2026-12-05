-- Remove the stray "Default" tenant memberships that sign-up used to create
-- for every new account (E2E defect D6).
--
-- Until 2026-12-06 the Users `beforeChange` hook added each new account as a
-- `tenant-viewer` of the tenant with slug 'default' (id 26). Buyers therefore
-- looked like organisers, were routed to the organiser portal at login, and
-- their singular `tenant` field pointed at an organisation they never joined.
--
-- The code no longer does this. This script cleans up the rows it left behind.
-- It is safe to re-run: it only touches memberships of the `default` tenant
-- held by global `user` accounts.
--
-- Usage (prod, from /var/www/vhosts/afnoevents.co.uk):
--   URI=$(grep '^DATABASE_URI=' .env | sed 's/^DATABASE_URI=//' | tr -d '"')
--   psql "$URI" -v ON_ERROR_STOP=1 -f scripts/cleanup-default-tenant-memberships.sql
--
-- Pass -v apply=1 to delete; without it the script only reports what it found.

\set ON_ERROR_STOP on
\if :{?apply}
\else
  \set apply 0
\endif

-- 1. What would go
SELECT count(*) AS memberships,
       count(DISTINCT ut._parent_id) AS accounts
FROM users_tenants ut
JOIN tenants t ON t.id = ut.tenant_id
JOIN users u ON u.id = ut._parent_id
WHERE t.slug = 'default'
  AND u.role = 'user';

SELECT r.value AS role, count(*) AS memberships
FROM users_tenants ut
JOIN users_tenants_roles r ON r.parent_id = ut.id
JOIN tenants t ON t.id = ut.tenant_id
JOIN users u ON u.id = ut._parent_id
WHERE t.slug = 'default'
  AND u.role = 'user'
GROUP BY r.value;

\if :apply

BEGIN;

-- 2. Keep a copy of every row we are about to drop, so the change is reversible
CREATE TABLE IF NOT EXISTS users_tenants_default_cleanup_20261206 AS
SELECT ut.*, now() AS removed_at
FROM users_tenants ut
JOIN tenants t ON t.id = ut.tenant_id
JOIN users u ON u.id = ut._parent_id
WHERE t.slug = 'default'
  AND u.role = 'user';

CREATE TABLE IF NOT EXISTS users_tenants_roles_default_cleanup_20261206 AS
SELECT r.*, now() AS removed_at
FROM users_tenants_roles r
WHERE r.parent_id IN (SELECT id FROM users_tenants_default_cleanup_20261206);

-- 3. Drop the role rows, then the membership rows
DELETE FROM users_tenants_roles
WHERE parent_id IN (SELECT id FROM users_tenants_default_cleanup_20261206);

DELETE FROM users_tenants
WHERE id IN (SELECT id FROM users_tenants_default_cleanup_20261206);

-- 4. The singular tenant field must not keep pointing at the stray organisation
UPDATE users u
SET tenant_id = NULL
WHERE u.role = 'user'
  AND u.tenant_id = (SELECT id FROM tenants WHERE slug = 'default')
  AND NOT EXISTS (
    SELECT 1 FROM users_tenants ut WHERE ut._parent_id = u.id
  );

COMMIT;

SELECT 'applied' AS status;

\else
SELECT 'dry run — re-run with -v apply=1 to delete' AS status;
\endif
