import { describe, expect, it } from 'vitest'
import { checkPlatformRoleChange, isPlatformRole, PLATFORM_ROLES } from '@/access/platformRoles'

const admin = { actorId: 1, targetId: 2, superAdminCount: 2 }

describe('platform role vocabulary', () => {
  it('knows exactly three roles', () => {
    expect(PLATFORM_ROLES).toEqual(['user', 'moderator', 'super-admin'])
  })

  it('rejects anything else', () => {
    expect(isPlatformRole('moderator')).toBe(true)
    expect(isPlatformRole('tenant-owner')).toBe(false)
    expect(isPlatformRole('')).toBe(false)
    expect(isPlatformRole(undefined)).toBe(false)
  })
})

describe('platform role changes', () => {
  it('lets a super admin promote a fan to moderator', () => {
    const decision = checkPlatformRoleChange({
      ...admin,
      currentRole: 'user',
      nextRole: 'moderator',
    })
    expect(decision).toEqual({ ok: true, changed: true })
  })

  it('lets a super admin demote a moderator back to a fan', () => {
    const decision = checkPlatformRoleChange({
      ...admin,
      currentRole: 'moderator',
      nextRole: 'user',
    })
    expect(decision).toEqual({ ok: true, changed: true })
  })

  it('lets a super admin mint another super admin', () => {
    const decision = checkPlatformRoleChange({
      ...admin,
      currentRole: 'moderator',
      nextRole: 'super-admin',
    })
    expect(decision).toEqual({ ok: true, changed: true })
  })

  it('treats an unchanged role as a no-op, not an edit', () => {
    const decision = checkPlatformRoleChange({ ...admin, currentRole: 'user', nextRole: 'user' })
    expect(decision).toEqual({ ok: true, changed: false })
  })

  it('refuses an unknown role', () => {
    const decision = checkPlatformRoleChange({ ...admin, currentRole: 'user', nextRole: 'root' })
    expect(decision.ok).toBe(false)
    if (!decision.ok) expect(decision.error).toMatch(/Unknown role/)
  })

  it('refuses to let a super admin change their own role', () => {
    const decision = checkPlatformRoleChange({
      actorId: 7,
      targetId: 7,
      currentRole: 'super-admin',
      nextRole: 'user',
      superAdminCount: 3,
    })
    expect(decision.ok).toBe(false)
    if (!decision.ok) expect(decision.error).toMatch(/your own platform role/)
  })

  it('compares ids as strings, so a numeric/string mismatch cannot slip through', () => {
    const decision = checkPlatformRoleChange({
      actorId: '170',
      targetId: 170,
      currentRole: 'super-admin',
      nextRole: 'user',
      superAdminCount: 3,
    })
    expect(decision.ok).toBe(false)
  })

  it('refuses to demote the last remaining super admin', () => {
    const decision = checkPlatformRoleChange({
      actorId: 1,
      targetId: 2,
      currentRole: 'super-admin',
      nextRole: 'moderator',
      superAdminCount: 1,
    })
    expect(decision.ok).toBe(false)
    if (!decision.ok) expect(decision.error).toMatch(/at least one super admin/)
  })

  it('allows demoting a super admin while another remains', () => {
    const decision = checkPlatformRoleChange({
      actorId: 1,
      targetId: 2,
      currentRole: 'super-admin',
      nextRole: 'moderator',
      superAdminCount: 2,
    })
    expect(decision).toEqual({ ok: true, changed: true })
  })
})
