/**
 * One-off, idempotent migration to the tenant-role model.
 *
 * For every user that still carries the retired global `admin` role:
 *  - ensure they have a membership on their `tenant` / first tenant
 *  - promote that membership to `tenant-owner` (keeping any roles they had)
 *  - set the global role back to `user`
 *
 * Run manually after the migration, never on boot:
 *   pnpm payload run scripts/backfill-tenant-roles.ts
 */
import { getPayload } from 'payload'
import config from '@payload-config'

const OWNER = 'tenant-owner'

async function run() {
  const payload = await getPayload({ config })
  let examined = 0
  let changed = 0

  const result = await payload.find({
    collection: 'users',
    where: { role: { equals: 'admin' } },
    depth: 0,
    limit: 1000,
    pagination: false,
    overrideAccess: true,
  })

  for (const user of result.docs as any[]) {
    examined += 1
    const tenants = Array.isArray(user.tenants) ? [...user.tenants] : []
    const targetTenant =
      (user.tenant && typeof user.tenant === 'object' ? user.tenant.id : user.tenant) ??
      (tenants[0]?.tenant && typeof tenants[0].tenant === 'object'
        ? tenants[0].tenant.id
        : tenants[0]?.tenant) ??
      null

    if (targetTenant) {
      const index = tenants.findIndex((row: any) => {
        const id = row?.tenant && typeof row.tenant === 'object' ? row.tenant.id : row?.tenant
        return id !== null && id !== undefined && String(id) === String(targetTenant)
      })
      const roles: string[] = index >= 0 && Array.isArray(tenants[index].roles)
        ? [...tenants[index].roles]
        : []
      if (!roles.includes(OWNER)) roles.push(OWNER)
      if (!roles.includes('tenant-viewer')) roles.push('tenant-viewer')

      const row = { ...(index >= 0 ? tenants[index] : {}), tenant: targetTenant, roles }
      if (index >= 0) tenants[index] = row
      else tenants.push(row)
    }

    await payload.update({
      collection: 'users',
      id: user.id,
      data: { role: 'user', ...(targetTenant ? { tenants } : {}) } as any,
      overrideAccess: true,
    })
    changed += 1
    payload.logger.info(
      `[backfill] ${user.email}: role admin -> user, tenant ${targetTenant ?? 'none'} -> ${OWNER}`,
    )
  }

  payload.logger.info(`[backfill] examined ${examined}, updated ${changed}`)
  process.exit(0)
}

run().catch((error) => {
  console.error('[backfill] failed', error)
  process.exit(1)
})
