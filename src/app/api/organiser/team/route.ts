import { NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'
import configPromise from '@payload-config'
import {
  getMembershipRoles,
  isPlatformAdmin,
  MONEY_ROLES,
  OWNER_ROLES,
  TENANT_ROLES,
  type TenantRole,
} from '@/access/tenancy'

/**
 * Organisation team management.
 *
 * GET    /api/organiser/team?tenantId=1   — members, their roles and assigned events
 * POST   /api/organiser/team              — add a member by email
 * PATCH  /api/organiser/team              — change a member's roles / assigned events
 * DELETE /api/organiser/team              — remove a member
 *
 * Mutations require `tenant-owner` on the target organisation.
 */

/** Strongest role first, so the UI's single-role select shows the highest one. */
const ROLE_PRECEDENCE: TenantRole[] = [...TENANT_ROLES]

function sortRoles(roles: TenantRole[]): TenantRole[] {
  return [...roles].sort((a, b) => ROLE_PRECEDENCE.indexOf(a) - ROLE_PRECEDENCE.indexOf(b))
}

async function resolveUser(req: NextRequest) {
  const payload = await getPayload({ config: configPromise })
  let user: any = (req as any).user ?? null
  if (!user) {
    const result = await payload.auth({ headers: req.headers, canSetHeaders: false }).catch(
      () => null,
    )
    user = result?.user ?? null
  }
  return { payload, user }
}

function membershipOf(userDoc: any, tenantId: number) {
  return (userDoc?.tenants || []).find((row: any) => {
    const id = row?.tenant && typeof row.tenant === 'object' ? row.tenant.id : row?.tenant
    return id !== null && id !== undefined && Number(id) === tenantId
  })
}

function sanitizeRoles(input: unknown): TenantRole[] {
  if (!Array.isArray(input)) return []
  return input.filter((role): role is TenantRole =>
    TENANT_ROLES.includes(role as TenantRole),
  )
}

/** Relationship values arrive as ids or populated `{ id }` objects. */
function sanitizeEventIds(input: unknown): number[] {
  if (!Array.isArray(input)) return []
  return Array.from(
    new Set(
      input
        .map((value) =>
          Number(value && typeof value === 'object' ? (value as any).id : value),
        )
        .filter((id) => Number.isInteger(id) && id > 0),
    ),
  )
}

const includesCheckIn = (roles: TenantRole[]) => roles.includes('tenant-check-in')

async function eventsBelongToTenant(
  payload: any,
  tenantId: number,
  ids: number[],
): Promise<boolean> {
  if (ids.length === 0) return true
  const found = await payload.find({
    collection: 'events',
    where: { id: { in: ids }, tenant: { equals: tenantId } },
    depth: 0,
    limit: ids.length,
    pagination: false,
    overrideAccess: true,
  })
  return found.docs.length === ids.length
}

async function ownerCount(payload: any, tenantId: number): Promise<number> {
  const owners = await payload.find({
    collection: 'users',
    where: { 'tenants.tenant': { equals: tenantId } },
    depth: 1,
    limit: 200,
    overrideAccess: true,
  })
  return owners.docs.filter((doc: any) =>
    getMembershipRoles(doc, tenantId).includes('tenant-owner'),
  ).length
}

/**
 * Build the membership row to persist. `requestedEvents` undefined means "keep
 * what was there" (a role change); an array replaces the list.
 * Returns null when an assigned event does not belong to the tenant.
 */
async function buildRow(
  payload: any,
  tenantId: number,
  roles: TenantRole[],
  requestedEvents: unknown,
  existingRow: any,
): Promise<{ tenant: number; roles: TenantRole[]; assignedEvents?: number[] } | null> {
  if (!includesCheckIn(roles)) return { tenant: tenantId, roles }
  const ids =
    requestedEvents === undefined
      ? sanitizeEventIds(existingRow?.assignedEvents)
      : sanitizeEventIds(requestedEvents)
  if (!(await eventsBelongToTenant(payload, tenantId, ids))) return null
  return ids.length > 0
    ? { tenant: tenantId, roles, assignedEvents: ids }
    : { tenant: tenantId, roles }
}

async function guard(req: NextRequest, tenantId: number, roles: TenantRole[]) {
  const { payload, user } = await resolveUser(req)
  if (!user) return { error: 'Unauthorized', status: 401 as const }
  if (!isPlatformAdmin(user) && !roles.some((r) => getMembershipRoles(user, tenantId).includes(r))) {
    return { error: 'Forbidden', status: 403 as const }
  }
  const tenants = await payload.find({
    collection: 'tenants',
    where: { id: { equals: tenantId } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (!tenants.docs.length) return { error: 'Organisation not found', status: 404 as const }
  return { payload, user }
}

function readTenantId(value: unknown): number | null {
  const id = Number(value)
  return Number.isInteger(id) && id > 0 ? id : null
}

export async function GET(req: NextRequest) {
  const tenantId = readTenantId(req.nextUrl.searchParams.get('tenantId'))
  if (!tenantId) return NextResponse.json({ error: 'tenantId is required' }, { status: 400 })

  const guarded = await guard(req, tenantId, MONEY_ROLES)
  if ('error' in guarded) {
    return NextResponse.json({ error: guarded.error }, { status: guarded.status })
  }

  const { payload } = guarded
  const result = await payload.find({
    collection: 'users',
    where: { 'tenants.tenant': { equals: tenantId } },
    depth: 0,
    limit: 200,
    overrideAccess: true,
  })

  const members = result.docs.map((doc: any) => ({
    id: doc.id,
    name: doc.name || '',
    email: doc.email || '',
    roles: sortRoles(getMembershipRoles(doc, tenantId)),
    assignedEvents: sanitizeEventIds(membershipOf(doc, tenantId)?.assignedEvents),
  }))

  return NextResponse.json({ tenantId, members })
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null)
  const tenantId = readTenantId(body?.tenantId)
  const email = typeof body?.email === 'string' ? body.email.toLowerCase().trim() : ''
  const roles = sanitizeRoles(body?.roles)

  if (!tenantId || !email || roles.length === 0) {
    return NextResponse.json(
      { error: 'tenantId, email and at least one role are required' },
      { status: 400 },
    )
  }

  const guarded = await guard(req, tenantId, OWNER_ROLES)
  if ('error' in guarded) {
    return NextResponse.json({ error: guarded.error }, { status: guarded.status })
  }

  const { payload } = guarded
  const found = await payload.find({
    collection: 'users',
    where: { email: { equals: email } },
    depth: 1,
    limit: 1,
    overrideAccess: true,
  })
  const member = found.docs[0] as any
  if (!member) {
    return NextResponse.json(
      { error: 'No account with that email. Ask them to sign up first, then add them.' },
      { status: 404 },
    )
  }

  const tenants = Array.isArray(member.tenants) ? [...member.tenants] : []
  const index = tenants.findIndex((row: any) => {
    const id = row?.tenant && typeof row.tenant === 'object' ? row.tenant.id : row?.tenant
    return Number(id) === tenantId
  })
  // Adding an existing member used to overwrite their roles (silently demoting
  // owners). Make the intent explicit instead.
  if (index >= 0) {
    return NextResponse.json(
      { error: 'They are already a member. Change their role below instead.' },
      { status: 409 },
    )
  }

  const row = await buildRow(payload, tenantId, roles, body?.assignedEvents, null)
  if (!row) {
    return NextResponse.json(
      { error: 'One or more selected events do not belong to this organisation.' },
      { status: 400 },
    )
  }
  tenants.push(row)

  await payload.update({
    collection: 'users',
    id: member.id,
    data: { tenants } as any,
    // Membership edits must not trip the "non-admins can't set role" hook.
    context: { allowRoleUpdate: true },
    overrideAccess: true,
  })

  return NextResponse.json({ success: true, userId: member.id, roles: row.roles })
}

export async function PATCH(req: NextRequest) {
  const body = await req.json().catch(() => null)
  const tenantId = readTenantId(body?.tenantId)
  const userId = readTenantId(body?.userId)
  const roles = sanitizeRoles(body?.roles)

  if (!tenantId || !userId || roles.length === 0) {
    return NextResponse.json(
      { error: 'tenantId, userId and at least one role are required' },
      { status: 400 },
    )
  }

  const guarded = await guard(req, tenantId, OWNER_ROLES)
  if ('error' in guarded) {
    return NextResponse.json({ error: guarded.error }, { status: guarded.status })
  }

  const { payload } = guarded
  const member = await payload
    .findByID({ collection: 'users', id: userId, depth: 1, overrideAccess: true })
    .catch(() => null)
  if (!member) return NextResponse.json({ error: 'User not found' }, { status: 404 })

  const tenants = Array.isArray((member as any).tenants) ? [...(member as any).tenants] : []
  const index = tenants.findIndex((row: any) => {
    const id = row?.tenant && typeof row.tenant === 'object' ? row.tenant.id : row?.tenant
    return Number(id) === tenantId
  })
  if (index < 0) {
    return NextResponse.json({ error: 'Not a member of this organisation' }, { status: 404 })
  }

  const existingRoles = getMembershipRoles(member as any, tenantId)
  const losesOwnership =
    existingRoles.includes('tenant-owner') && !roles.includes('tenant-owner')
  if (losesOwnership && (await ownerCount(payload, tenantId)) <= 1) {
    return NextResponse.json(
      { error: 'An organisation must keep at least one owner. Add another owner first.' },
      { status: 409 },
    )
  }

  const row = await buildRow(payload, tenantId, roles, body?.assignedEvents, tenants[index])
  if (!row) {
    return NextResponse.json(
      { error: 'One or more selected events do not belong to this organisation.' },
      { status: 400 },
    )
  }
  tenants[index] = row

  await payload.update({
    collection: 'users',
    id: userId,
    data: { tenants } as any,
    context: { allowRoleUpdate: true },
    overrideAccess: true,
  })

  return NextResponse.json({ success: true, userId, roles: row.roles })
}

export async function DELETE(req: NextRequest) {
  const body = await req.json().catch(() => null)
  const tenantId = readTenantId(body?.tenantId)
  const userId = readTenantId(body?.userId)

  if (!tenantId || !userId) {
    return NextResponse.json({ error: 'tenantId and userId are required' }, { status: 400 })
  }

  const guarded = await guard(req, tenantId, OWNER_ROLES)
  if ('error' in guarded) {
    return NextResponse.json({ error: guarded.error }, { status: guarded.status })
  }

  const { payload } = guarded
  const member = await payload
    .findByID({ collection: 'users', id: userId, depth: 1, overrideAccess: true })
    .catch(() => null)
  if (!member) return NextResponse.json({ error: 'User not found' }, { status: 404 })

  const existingRoles = getMembershipRoles(member as any, tenantId)
  // This applies to the sole owner removing themselves too: hand over ownership
  // first, otherwise the organisation would be left with nobody in charge.
  if (existingRoles.includes('tenant-owner') && (await ownerCount(payload, tenantId)) <= 1) {
    return NextResponse.json(
      { error: 'An organisation must keep at least one owner. Make someone else an owner first.' },
      { status: 409 },
    )
  }

  const tenants = ((member as any).tenants || []).filter((row: any) => {
    const id = row?.tenant && typeof row.tenant === 'object' ? row.tenant.id : row?.tenant
    return Number(id) !== tenantId
  })

  await payload.update({
    collection: 'users',
    id: userId,
    data: { tenants } as any,
    context: { allowRoleUpdate: true },
    overrideAccess: true,
  })

  return NextResponse.json({ success: true, userId })
}
