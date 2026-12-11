import { describe, expect, it } from 'vitest'
import {
  assignedEventsFor,
  canAccessEvent,
  CHECK_IN_ROLES,
  DELETE_EVENT_ROLES,
  DRAFT_EVENT_STATUSES,
  EVENT_ROLES,
  getMembershipRoles,
  hasTenantRole,
  isModerator,
  isOrganiser,
  isPlatformAdmin,
  MONEY_ROLES,
  OWNER_ROLES,
  permissionsFor,
  tenantCreateAccess,
  tenantIdsFor,
  type TenantRole,
} from '@/access/tenancy'
import { anyone } from '@/access/anyone'
import { authenticated } from '@/access/authenticated'
import { Orders } from '@/collections/Orders/index'
import { Notifications } from '@/collections/Notifications/index'
import { Tenants } from '@/collections/Tenants/index'
import { Events } from '@/collections/Events/index'
import { Media } from '@/collections/Media'
import { Users } from '@/collections/Users'
import { updateAndDeleteAccess as tenantsUpdateDelete } from '@/collections/Tenants/access/updateAndDelete'

const req = (user: any, payload: any = { find: async () => ({ docs: [] }) }) =>
  ({ req: { user, payload } }) as any

const anon: any = null
const fan: any = { id: 1, role: 'user', tenants: [] }
const viewer: any = { id: 2, role: 'user', tenants: [{ tenant: 38, roles: ['tenant-viewer'] }] }
const checkIn: any = {
  id: 3,
  role: 'user',
  tenants: [{ tenant: 38, roles: ['tenant-check-in'], assignedEvents: [501] }],
}
const manager: any = { id: 4, role: 'user', tenants: [{ tenant: 38, roles: ['tenant-manager'] }] }
const admin: any = { id: 5, role: 'user', tenants: [{ tenant: 38, roles: ['tenant-admin'] }] }
const owner: any = { id: 6, role: 'user', tenants: [{ tenant: 38, roles: ['tenant-owner'] }] }
const superAdmin: any = { id: 7, role: 'super-admin', tenants: [] }
const moderator: any = { id: 8, role: 'moderator', tenants: [] }

const eventsAccess = Events.access as any
const ordersAccess = Orders.access as any
const notificationsAccess = Notifications.access as any
const tenantsAccess = Tenants.access as any
const mediaAccess = Media.access as any

describe('tenant role primitives', () => {
  it('anonymous has no identity or organiser access', () => {
    expect(authenticated(req(anon))).toBe(false)
    expect(isOrganiser(anon)).toBe(false)
    expect(isPlatformAdmin(anon)).toBe(false)
    expect((anyone as any)(req(anon))).toBe(true)
  })

  it('a fan with no membership is not an organiser', () => {
    expect(authenticated(req(fan))).toBe(true)
    expect(isOrganiser(fan)).toBe(false)
    expect(getMembershipRoles(fan, 38)).toEqual([])
  })

  it('any membership makes an organiser', () => {
    for (const user of [viewer, checkIn, manager, admin, owner]) {
      expect(isOrganiser(user)).toBe(true)
      expect(tenantIdsFor(user)).toEqual([38])
    }
    expect(isOrganiser(superAdmin)).toBe(true)
    // Moderators use the organiser portal too (drafts only, every organisation),
    // but they hold no membership anywhere.
    expect(isOrganiser(moderator)).toBe(true)
    expect(tenantIdsFor(moderator)).toEqual([])
  })

  it('moderator is a platform role, not a super-admin and not a member', () => {
    expect(isModerator(moderator)).toBe(true)
    expect(isModerator(superAdmin)).toBe(false)
    expect(isModerator(fan)).toBe(false)
    expect(isPlatformAdmin(moderator)).toBe(false)
    expect(getMembershipRoles(moderator, 38)).toEqual([])
    expect(tenantIdsFor(moderator)).toEqual([])
  })

  it('roles are per tenant, not global', () => {
    expect(hasTenantRole(owner, 38, OWNER_ROLES)).toBe(true)
    expect(hasTenantRole(owner, 99, OWNER_ROLES)).toBe(false)
    expect(hasTenantRole(admin, 38, MONEY_ROLES)).toBe(true)
    expect(hasTenantRole(manager, 38, MONEY_ROLES)).toBe(false)
    expect(hasTenantRole(viewer, 38, EVENT_ROLES)).toBe(false)
    expect(getMembershipRoles(checkIn, 38)).toEqual(['tenant-check-in'])
  })

  it('door staff are scoped to assigned events', () => {
    expect(assignedEventsFor(checkIn, 38)).toEqual([501])
    expect(canAccessEvent(checkIn, 38, 501, CHECK_IN_ROLES)).toBe(true)
    expect(canAccessEvent(checkIn, 38, 502, CHECK_IN_ROLES)).toBe(false)
    // Owners/managers are not limited by assignedEvents.
    expect(canAccessEvent(manager, 38, 502, CHECK_IN_ROLES)).toBe(true)
    expect(canAccessEvent(checkIn, 99, 501, CHECK_IN_ROLES)).toBe(false)
    expect(canAccessEvent(superAdmin, 99, 501, CHECK_IN_ROLES)).toBe(true)
  })

  it('accepts a populated tenant relationship as well as its id', () => {
    // Docs fetched at depth >= 1 hand access checks `{ id, name, ... }`.
    const populatedTenant = { id: 38, name: 'Moon Events', slug: 'moon-events' }

    expect(hasTenantRole(owner, populatedTenant, OWNER_ROLES)).toBe(true)
    expect(hasTenantRole(owner, { id: 99 }, OWNER_ROLES)).toBe(false)
    expect(getMembershipRoles(owner, populatedTenant)).toEqual(['tenant-owner'])
    expect(canAccessEvent(owner, populatedTenant, 501, EVENT_ROLES)).toBe(true)
    expect(canAccessEvent(viewer, populatedTenant, 501, EVENT_ROLES)).toBe(false)
    expect(canAccessEvent(checkIn, populatedTenant, 501, CHECK_IN_ROLES)).toBe(true)
    expect(canAccessEvent(checkIn, populatedTenant, 502, CHECK_IN_ROLES)).toBe(false)
    expect(assignedEventsFor(checkIn, populatedTenant)).toEqual([501])
    expect(canAccessEvent(owner, null, 501, EVENT_ROLES)).toBe(false)
  })
})

describe('capabilities', () => {
  it('derives the organiser permissions from the membership roles', () => {
    expect(permissionsFor(['tenant-owner'])).toEqual([
      'manage-events',
      'manage-money',
      'manage-profile',
      'view-team',
      'delete-event',
      'manage-team',
      'delete-organisation',
      'scan',
    ])
    expect(permissionsFor(['tenant-admin'])).toEqual([
      'manage-events',
      'manage-money',
      'manage-profile',
      'view-team',
      'delete-event',
      'scan',
    ])
    expect(permissionsFor(['tenant-manager'])).toEqual(['manage-events', 'scan'])
    expect(permissionsFor(['tenant-check-in'])).toEqual(['scan'])
    expect(permissionsFor(['tenant-viewer'])).toEqual([])
  })

  // Deleting an event is narrower than editing one: a manager runs shows and
  // edits details, but only an owner or admin may destroy the record. The
  // portal hides the control and the DELETE route re-checks DELETE_EVENT_ROLES.
  it('restricts deleting an event to owners and admins', () => {
    for (const role of DELETE_EVENT_ROLES) {
      expect(permissionsFor([role])).toContain('delete-event')
    }
    for (const role of EVENT_ROLES.filter((r) => !DELETE_EVENT_ROLES.includes(r))) {
      expect(permissionsFor([role])).toContain('manage-events')
      expect(permissionsFor([role])).not.toContain('delete-event')
    }
  })

  // The organiser portal's read-only profile leans on these two: they are the
  // UI mirror of PATCH/DELETE /api/organiser/tenant/[id]. If the API gate ever
  // moves, this test is where the mismatch shows up.
  it('derives profile editing and deletion from the same role groups as the API', () => {
    // Assert against the constants the tenant route itself checks, so a change
    // to MONEY_ROLES/OWNER_ROLES can never silently desync the portal's gates.
    const otherRoles: TenantRole[] = ['tenant-manager', 'tenant-check-in', 'tenant-viewer']

    for (const role of MONEY_ROLES) {
      expect(permissionsFor([role])).toContain('manage-profile')
    }
    for (const role of OWNER_ROLES) {
      expect(permissionsFor([role])).toContain('delete-organisation')
    }
    for (const role of otherRoles) {
      expect(permissionsFor([role])).not.toContain('manage-profile')
      expect(permissionsFor([role])).not.toContain('delete-organisation')
    }

    // Deletion is the narrower right: an admin may edit the profile but only an
    // owner may delete the organisation (PATCH = MONEY_ROLES, DELETE = OWNER_ROLES).
    for (const role of MONEY_ROLES.filter((r) => !OWNER_ROLES.includes(r))) {
      expect(permissionsFor([role])).not.toContain('delete-organisation')
    }
  })
})

describe('events access', () => {
  it('events are publicly readable only once published and approved', () => {
    const publishedOnly = {
      and: [{ enabled: { equals: true } }, { approvalStatus: { equals: 'approved' } }],
    }
    expect(eventsAccess.read(req(anon))).toEqual(publishedOnly)
    expect(eventsAccess.read(req(fan))).toEqual(publishedOnly)
    expect(eventsAccess.read(req(owner))).toEqual(publishedOnly)
    // Platform staff see every workflow state in the admin panel.
    expect(eventsAccess.read(req(superAdmin))).toBe(true)
    expect(eventsAccess.read(req(moderator))).toBe(true)
  })

  it('only tenant event roles can create', () => {
    expect(eventsAccess.create(req(anon))).toBe(false)
    expect(eventsAccess.create(req(fan))).toBe(false)
    expect(eventsAccess.create(req(viewer))).toBe(false)
    expect(eventsAccess.create(req(manager))).toBe(true)
    expect(eventsAccess.create(req(superAdmin))).toBe(true)
    expect(eventsAccess.create(req(moderator))).toBe(true)
  })

  it('a create cannot target another organisation', () => {
    const create = tenantCreateAccess(EVENT_ROLES)
    expect(create({ req: { user: manager }, data: { tenant: 38 } } as any)).toBe(true)
    expect(create({ req: { user: manager }, data: { tenant: 99 } } as any)).toBe(false)
    expect(create({ req: { user: viewer }, data: { tenant: 38 } } as any)).toBe(false)
    expect(create({ req: { user: anon }, data: { tenant: 38 } } as any)).toBe(false)
    expect(create({ req: { user: superAdmin }, data: { tenant: 99 } } as any)).toBe(true)
  })

  it('updates and deletes are scoped to the member tenants', () => {
    expect(eventsAccess.update(req(fan))).toBe(false)
    expect(eventsAccess.update(req(checkIn))).toBe(false)
    expect(eventsAccess.update(req(manager))).toEqual({ tenant: { in: [38] } })
    expect(eventsAccess.delete(req(admin))).toEqual({ tenant: { in: [38] } })
    expect(eventsAccess.update(req(superAdmin))).toBe(true)
  })

  it('moderators may only mutate unpublished events', () => {
    // Drafts and submissions, plus approved events that were never switched on:
    // those are still unpublished mistakes a moderator should be able to repair.
    const unpublishedOnly = {
      or: [
        { approvalStatus: { in: [...DRAFT_EVENT_STATUSES] } },
        {
          and: [{ approvalStatus: { equals: 'approved' } }, { enabled: { equals: false } }],
        },
      ],
    }
    expect(eventsAccess.update(req(moderator))).toEqual(unpublishedOnly)
    expect(eventsAccess.delete(req(moderator))).toEqual(unpublishedOnly)
  })
})

describe('user membership guard', () => {
  const beforeChange = (Users.hooks?.beforeChange as any[])[0]
  const makeReq = (user: any, context: Record<string, unknown> = {}) => ({
    user,
    context,
    payload: {
      find: async () => ({ docs: [{ id: 38 }] }),
      logger: { warn: () => {} },
    },
  })

  it('strips tenants[] and role from a self-service profile update', async () => {
    const data: any = {
      role: 'super-admin',
      tenant: 99,
      tenants: [{ tenant: 99, roles: ['tenant-owner'] }],
    }
    const result = await beforeChange({ data, req: makeReq(fan), operation: 'update' })
    expect(result.role).toBe('user')
    expect(result.tenants).toBeUndefined()
    expect(result.tenant).toBeUndefined()
  })

  it('preserves a moderator role on self-update (and still blocks escalation)', async () => {
    const data: any = { role: 'super-admin' }
    const result = await beforeChange({ data, req: makeReq(moderator), operation: 'update' })
    expect(result.role).toBe('moderator')
  })

  it('keeps memberships for trusted server writes', async () => {
    const data: any = { tenants: [{ tenant: 99, roles: ['tenant-owner'] }] }
    const result = await beforeChange({
      data,
      req: makeReq(fan, { allowRoleUpdate: true }),
      operation: 'update',
    })
    expect(result.tenants).toHaveLength(1)
  })

  it('lets a platform admin manage memberships', async () => {
    const data: any = { tenants: [{ tenant: 99, roles: ['tenant-owner'] }] }
    const result = await beforeChange({ data, req: makeReq(superAdmin), operation: 'update' })
    expect(result.tenants).toHaveLength(1)
  })
})

describe('orders access', () => {
  it('anyone can create an order, members read their tenants, fans their own', async () => {
    expect(ordersAccess.create(req(anon))).toBe(true)
    expect(await ordersAccess.read(req(anon))).toBe(false)
    expect(await ordersAccess.read(req(fan))).toEqual({ buyer: { equals: 1 } })
    expect(await ordersAccess.read(req(superAdmin))).toBe(true)
  })

  it('refunds are admin/owner only (delete access)', async () => {
    expect(await ordersAccess.delete(req(manager))).toBe(false)
    expect(await ordersAccess.delete(req(viewer))).toBe(false)
    expect(await ordersAccess.delete(req(superAdmin))).toBe(true)
  })
})

describe('notifications access', () => {
  it('only platform admins can create', () => {
    expect(notificationsAccess.create(req(fan))).toBe(false)
    expect(notificationsAccess.create(req(owner))).toBe(false)
    expect(notificationsAccess.create(req(superAdmin))).toBe(true)
  })

  it('fans read/update only their own', () => {
    expect(notificationsAccess.read(req(anon))).toBe(false)
    expect(notificationsAccess.read(req(fan))).toEqual({ user: { equals: 1 } })
    expect(notificationsAccess.read(req(superAdmin))).toBe(true)
  })
})

describe('tenants access', () => {
  it('only platform admins can create tenants', () => {
    expect(tenantsAccess.create(req(owner))).toBe(false)
    expect(tenantsAccess.create(req(superAdmin))).toBe(true)
  })

  it('update/delete: owner/admin only, scoped to their tenants', () => {
    expect(tenantsUpdateDelete({ req: { user: anon } } as any)).toBe(false)
    expect(tenantsUpdateDelete({ req: { user: superAdmin } } as any)).toBe(true)
    expect(tenantsUpdateDelete({ req: { user: admin } } as any)).toEqual({ id: { in: [38] } })
    expect(tenantsUpdateDelete({ req: { user: manager } } as any)).toEqual({ id: { in: [] } })
    expect(tenantsUpdateDelete({ req: { user: viewer } } as any)).toEqual({ id: { in: [] } })
  })
})

describe('media access', () => {
  it('media is publicly readable and uploadable by signed-in users', () => {
    expect(mediaAccess.read(req(anon))).toBe(true)
    expect(mediaAccess.create(req(anon))).toBe(false)
    expect(mediaAccess.create(req(fan))).toBe(true)
  })

  it('the admin panel hides media from organisers', () => {
    const hidden = Media.admin?.hidden as any
    expect(hidden({ user: anon })).toBe(true)
    expect(hidden({ user: owner })).toBe(true)
    expect(hidden({ user: superAdmin })).toBe(false)
    expect(hidden({ user: moderator })).toBe(false)
  })
})
