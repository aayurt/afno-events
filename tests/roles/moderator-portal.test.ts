import { describe, expect, it } from 'vitest'
import {
  canAccessEvent,
  isOrganiser,
  MODERATOR_PERMISSIONS,
  permissionsFor,
} from '@/access/tenancy'

/**
 * Moderators work the organiser portal without a membership: they need door
 * access to every organisation's events, but a narrower capability set than a
 * member (no money, profile, team, delete or scanning). Publishing is gated by
 * the Events hook + organiser API, not by these capabilities.
 */

const moderator = { id: 1, role: 'moderator', tenants: [] }
const superAdmin = { id: 2, role: 'super-admin', tenants: [] }
const fan = { id: 3, role: 'user', tenants: [] }
const viewer = {
  id: 4,
  role: 'user',
  tenants: [{ tenant: 7, roles: ['tenant-viewer'] }],
}
const manager = {
  id: 5,
  role: 'user',
  tenants: [{ tenant: 7, roles: ['tenant-manager'] }],
}

describe('moderator portal access', () => {
  it('may enter the organiser portal without a membership', () => {
    expect(isOrganiser(moderator)).toBe(true)
  })

  it('keeps fan accounts out', () => {
    expect(isOrganiser(fan)).toBe(false)
  })

  it('keeps existing members and super-admins in', () => {
    expect(isOrganiser(viewer)).toBe(true)
    expect(isOrganiser(superAdmin)).toBe(true)
  })

  it('reaches events in organisations it does not belong to', () => {
    expect(canAccessEvent(moderator, 999, 42)).toBe(true)
  })

  it('does not widen access for ordinary accounts', () => {
    expect(canAccessEvent(manager, 999, 42)).toBe(false)
    expect(canAccessEvent(manager, 7, 42)).toBe(true)
    expect(canAccessEvent(viewer, 7, 42)).toBe(false)
  })
})

describe('moderator portal capabilities', () => {
  it('may manage events but nothing else', () => {
    expect(MODERATOR_PERMISSIONS).toEqual(['manage-events'])
  })

  it('withholds money, profile, team, delete and scanning', () => {
    const forbidden = [
      'manage-money',
      'manage-profile',
      'manage-team',
      'delete-organisation',
      // A moderator may clear their own drafts through the events route (which
      // refuses live events), but never holds the portal's delete capability.
      'delete-event',
      'scan',
    ]
    for (const permission of forbidden) {
      expect(MODERATOR_PERMISSIONS).not.toContain(permission)
    }
  })

  it('leaves member capabilities untouched', () => {
    expect(permissionsFor(['tenant-viewer'])).toEqual([])
    // Managers also hold the door (scan), which is why the moderator set is
    // declared explicitly rather than derived from a role.
    expect(permissionsFor(['tenant-manager'])).toEqual(['manage-events', 'scan'])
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
  })
})
