import type { Access, Where } from 'payload'
import { getUserTenantIDs } from '@/utilities/getUserTenantIDs'

/**
 * Tenant-based permissions.
 *
 * "Organiser" is not a global role: it means the user has at least one entry in
 * `users[].tenants[]`. What they may do is decided by the role(s) on that
 * membership row. The global roles are `super-admin` (platform owner) and
 * `moderator` (platform-wide draft-event author with no publish rights).
 *
 * `user` is intentionally loosely typed (`any`): Payload hands access functions
 * a `ClientUser` that lacks the generated document's timestamps, while session
 * users carry the same tenant rows.
 */
export const TENANT_ROLES = [
  'tenant-owner',
  'tenant-admin',
  'tenant-manager',
  'tenant-check-in',
  'tenant-viewer',
] as const

export type TenantRole = (typeof TENANT_ROLES)[number]

export const TENANT_ROLE_OPTIONS: { label: string; value: TenantRole }[] = [
  { label: 'Owner', value: 'tenant-owner' },
  { label: 'Admin', value: 'tenant-admin' },
  { label: 'Manager', value: 'tenant-manager' },
  { label: 'Check-in staff', value: 'tenant-check-in' },
  { label: 'Viewer', value: 'tenant-viewer' },
]

/** Events, guests, media, event photos. */
export const EVENT_ROLES: TenantRole[] = ['tenant-owner', 'tenant-admin', 'tenant-manager']

/**
 * Money (refunds, payouts, revenue) plus the organisation profile itself:
 * `PATCH /api/organiser/tenant/[id]` gates on these same roles.
 */
export const MONEY_ROLES: TenantRole[] = ['tenant-owner', 'tenant-admin']

/** Team management and deleting the organisation. */
export const OWNER_ROLES: TenantRole[] = ['tenant-owner']

/**
 * Permanently destroying an event. Wider than the organisation itself (an owner
 * only deletes the org) but narrower than editing it: a manager runs shows and
 * edits details, yet cannot erase an event's history out from under the people
 * who sold it.
 */
export const DELETE_EVENT_ROLES: TenantRole[] = ['tenant-owner', 'tenant-admin']

/** Door: scanner + guest list. */
export const CHECK_IN_ROLES: TenantRole[] = [
  'tenant-owner',
  'tenant-admin',
  'tenant-manager',
  'tenant-check-in',
]

/** Any membership, including read-only. */
export const READ_ROLES: TenantRole[] = [...TENANT_ROLES]

/**
 * Capabilities the organiser portal uses to gate its own UI.
 *
 * `manage-profile` and `delete-organisation` deliberately mirror the role
 * checks in `PATCH`/`DELETE /api/organiser/tenant/[id]` so the portal never
 * offers an action the API would reject: the profile is editable by
 * owner/admin and only an owner may delete the organisation.
 */
export type TenantPermission =
  | 'manage-events'
  | 'manage-money'
  | 'manage-profile'
  | 'manage-team'
  | 'delete-organisation'
  | 'delete-event'
  | 'view-team'
  | 'scan'

/** The capabilities of one membership's role list. */
export const permissionsFor = (roles: TenantRole[]): TenantPermission[] => {
  const held = new Set(roles)
  const permissions: TenantPermission[] = []
  if (EVENT_ROLES.some((role) => held.has(role))) permissions.push('manage-events')
  if (MONEY_ROLES.some((role) => held.has(role)))
    permissions.push('manage-money', 'manage-profile', 'view-team')
  if (DELETE_EVENT_ROLES.some((role) => held.has(role))) permissions.push('delete-event')
  if (OWNER_ROLES.some((role) => held.has(role)))
    permissions.push('manage-team', 'delete-organisation')
  if (CHECK_IN_ROLES.some((role) => held.has(role))) permissions.push('scan')
  return permissions
}

/**
 * Capabilities a platform `moderator` gets in the organiser portal.
 *
 * Moderators work the portal like an organiser, but only on drafts: the Events
 * `beforeChange` hook and the organiser API force every write they make to
 * `draft`/`pending_review` with `enabled: false`. They never get money, the
 * organisation profile, team management or check-in — a super-admin reviews and
 * publishes their submissions.
 */
export const MODERATOR_PERMISSIONS: TenantPermission[] = ['manage-events']

export const isPlatformAdmin = (user: any): boolean => user?.role === 'super-admin'

/**
 * Content moderator (`moderator`). Platform-wide draft-event author: can work
 * on any organisation's unpublished events, but can never publish, manage
 * users, or change settings. Review by a super-admin is the publish gate.
 */
export const MODERATOR_ROLE = 'moderator'

export const isModerator = (user: any): boolean => user?.role === MODERATOR_ROLE

/** Either global platform role: full workspace visibility. */
export const isPlatformStaff = (user: any): boolean => isPlatformAdmin(user) || isModerator(user)

/** Event states a moderator is allowed to edit or delete (never published). */
export const DRAFT_EVENT_STATUSES = ['draft', 'pending_review', 'rejected'] as const

/** Relationship fields arrive as an id or a populated `{ id }` object. */
export const resolveId = (value: unknown): string | number | null => {
  if (value === null || value === undefined) return null
  if (typeof value === 'object') return (value as any).id ?? null
  return value as string | number
}

const findMembership = (user: any, tenantId: unknown) => {
  if (!user) return null
  // Callers often pass a populated relationship value (`{ id, name, ... }`)
  // straight from a doc fetched at depth >= 1, so normalise before comparing.
  const wantedId = resolveId(tenantId)
  if (wantedId === null) return null
  const wanted = String(wantedId)
  return (
    (user.tenants || []).find((row: any) => {
      const id = resolveId(row?.tenant)
      return id !== null && String(id) === wanted
    }) || null
  )
}

/** The roles this user holds on one tenant (`[]` when not a member). */
export const getMembershipRoles = (
  user: any,
  tenantId: string | number | null | undefined,
): TenantRole[] => {
  const membership = findMembership(user, tenantId)
  const roles = membership?.roles
  return Array.isArray(roles) ? (roles as TenantRole[]) : []
}

export const hasTenantRole = (
  user: any,
  tenantId: string | number | null | undefined,
  roles: TenantRole[],
): boolean => {
  const held = getMembershipRoles(user, tenantId)
  return roles.some((role) => held.includes(role))
}

/** Tenant IDs where the user holds any of `roles` (all memberships when omitted). */
export const tenantIdsFor = (user: any, roles?: TenantRole[]): Array<string | number> => {
  if (!user) return []
  if (!roles) return getUserTenantIDs(user)
  return getUserTenantIDs(user, roles)
}

/**
 * May use the organiser portal: any tenant membership, or a platform role.
 * Moderators belong here because they author drafts for any organisation —
 * their write ceiling is enforced separately (see `MODERATOR_PERMISSIONS`).
 */
export const isOrganiser = (user: any): boolean =>
  Boolean(isPlatformStaff(user) || tenantIdsFor(user).length > 0)

/**
 * Door-staff event scoping: the `assignedEvents` list on their membership row.
 * Empty/absent means "every event in that tenant" (owners, admins, managers).
 */
export const assignedEventsFor = (
  user: any,
  tenantId: string | number | null | undefined,
): Array<string | number> => {
  const membership = findMembership(user, tenantId)
  const assigned = membership?.assignedEvents
  if (!Array.isArray(assigned)) return []
  return assigned.map((event: any) => (event && typeof event === 'object' ? event.id : event))
}

/**
 * Can this user act on an event (given its owning tenant)?
 * `assignedEvents` is only consulted for `tenant-check-in`.
 */
export const canAccessEvent = (
  user: any,
  eventTenantId: unknown,
  eventId?: unknown,
  roles: TenantRole[] = EVENT_ROLES,
): boolean => {
  if (!user) return false
  if (isPlatformStaff(user)) return true
  if (!hasTenantRole(user, eventTenantId as any, roles)) return false
  if (eventId === undefined || eventId === null) return true
  const heldRoles = getMembershipRoles(user, eventTenantId as any)
  if (!heldRoles.includes('tenant-check-in')) return true
  const assigned = assignedEventsFor(user, eventTenantId as any)
  if (assigned.length === 0) return true
  return assigned.some((id) => String(id) === String(eventId))
}

/* --------------------------------------------------------------------------
 * Payload access factories
 * ------------------------------------------------------------------------ */

/** Boolean access: platform admin or a member with one of `roles`. */
export const tenantMemberAccess =
  (roles: TenantRole[] = EVENT_ROLES): Access =>
  ({ req }) => {
    if (!req.user) return false
    if (isPlatformAdmin(req.user)) return true
    return tenantIdsFor(req.user as any, roles).length > 0
  }

/**
 * Create access that also checks the tenant being written, so a manager of
 * organisation A cannot create a document inside organisation B through the
 * REST collection endpoint.
 */
export const tenantCreateAccess =
  (roles: TenantRole[] = EVENT_ROLES): Access =>
  ({ req, data }) => {
    if (!req.user) return false
    if (isPlatformAdmin(req.user)) return true
    if (tenantIdsFor(req.user as any, roles).length === 0) return false
    const target = resolveId((data as any)?.tenant)
    if (target === null) return true
    return hasTenantRole(req.user as any, target, roles)
  }

/** Scoped access for collections that carry the multi-tenant `tenant` field. */
export const tenantScopedAccess =
  (roles: TenantRole[] = EVENT_ROLES): Access =>
  ({ req }) => {
    if (!req.user) return false
    if (isPlatformAdmin(req.user)) return true
    const ids = tenantIdsFor(req.user as any, roles)
    if (ids.length === 0) return false
    return { tenant: { in: ids } } as Where
  }

/**
 * Scoped access for collections that belong to a tenant through `event`
 * (orders, tickets, gallery-access) — resolves the tenant's event IDs.
 */
export const eventScopedAccess =
  (roles: TenantRole[] = EVENT_ROLES): Access =>
  async ({ req }) => {
    if (!req.user) return false
    if (isPlatformAdmin(req.user)) return true
    const ids = tenantIdsFor(req.user as any, roles)
    if (ids.length === 0) return false
    const events = await req.payload.find({
      collection: 'events',
      where: { tenant: { in: ids } },
      depth: 0,
      limit: 1000,
      pagination: false,
      overrideAccess: true,
    })
    return { event: { in: events.docs.map((doc: any) => doc.id) } } as Where
  }

/* --------------------------------------------------------------------------
 * Event draft workflow access
 * ------------------------------------------------------------------------ */

/**
 * Read access for events. Platform staff (super-admin/moderator) see every
 * status; everyone else — including signed-in fans and anonymous REST callers —
 * only sees events that are both enabled and approved. This keeps drafts and
 * pending submissions out of the public API/mobile app.
 */
export const draftEventReadAccess: Access = ({ req }) => {
  if (isPlatformStaff(req.user)) return true
  return {
    and: [{ enabled: { equals: true } }, { approvalStatus: { equals: 'approved' } }],
  } as Where
}

/**
 * Create access for events. Moderators may draft events for any organisation;
 * everyone else keeps the tenant-scoped rules.
 */
export const draftEventCreateAccess: Access = (args) => {
  if (isModerator(args.req.user)) return true
  return tenantCreateAccess(EVENT_ROLES)(args)
}

/**
 * Update/delete access for events. Moderators may only mutate events that have
 * not been published. The draft-status coercion itself is enforced in the
 * Events `beforeChange` hook (`moderatorRules.ts`).
 */
export const draftEventWriteAccess: Access = ({ req }) => {
  if (!req.user) return false
  if (isPlatformAdmin(req.user)) return true
  if (isModerator(req.user)) {
    // Drafts and submissions, plus approved events that were never switched on —
    // those are still unpublished mistakes a moderator should be able to fix.
    return {
      or: [
        { approvalStatus: { in: [...DRAFT_EVENT_STATUSES] } },
        {
          and: [{ approvalStatus: { equals: 'approved' } }, { enabled: { equals: false } }],
        },
      ],
    } as Where
  }
  return tenantScopedAccess(EVENT_ROLES)({ req } as any)
}
