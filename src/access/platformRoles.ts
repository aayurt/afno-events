/**
 * Platform roles (`users.role`) and the rules for changing them.
 *
 * Kept pure so the guard rails are unit-testable without a Payload request:
 * the API route owns the database work, this owns the decision.
 */

export const PLATFORM_ROLES = ['user', 'moderator', 'super-admin'] as const

export type PlatformRole = (typeof PLATFORM_ROLES)[number]

export const PLATFORM_ROLE_LABELS: Record<PlatformRole, string> = {
  user: 'User',
  moderator: 'Moderator',
  'super-admin': 'Super Admin',
}

export const PLATFORM_ROLE_DESCRIPTIONS: Record<PlatformRole, string> = {
  user: 'Fan or organiser account. Organiser access comes from organisation memberships.',
  moderator: 'Reviews and drafts events for any organisation. Cannot publish or see money.',
  'super-admin': 'Full platform access: publishes events, manages organisations and people.',
}

export const isPlatformRole = (value: unknown): value is PlatformRole =>
  typeof value === 'string' && (PLATFORM_ROLES as readonly string[]).includes(value)

export type RoleChangeInput = {
  /** The signed-in super admin performing the change. */
  actorId: string | number
  /** The account being changed. */
  targetId: string | number
  /** The target's role before the change. */
  currentRole: string | undefined
  /** The role being requested. */
  nextRole: string
  /** How many super admins exist right now (the target included). */
  superAdminCount: number
}

export type RoleChangeDecision = { ok: true; changed: boolean } | { ok: false; error: string }

/**
 * Decide whether a platform role change may go ahead.
 *
 * Rules:
 * - the role has to exist
 * - nobody edits their own platform role (a super admin can demote themselves
 *   out of the only account that can undo it — require a second admin)
 * - the platform keeps at least one super admin
 */
export const checkPlatformRoleChange = ({
  actorId,
  targetId,
  currentRole,
  nextRole,
  superAdminCount,
}: RoleChangeInput): RoleChangeDecision => {
  if (!isPlatformRole(nextRole)) {
    return { ok: false, error: `Unknown role: ${String(nextRole)}` }
  }

  if (String(actorId) === String(targetId)) {
    return { ok: false, error: 'You cannot change your own platform role.' }
  }

  if (currentRole === nextRole) {
    return { ok: true, changed: false }
  }

  if (currentRole === 'super-admin' && superAdminCount <= 1) {
    return { ok: false, error: 'There must always be at least one super admin.' }
  }

  return { ok: true, changed: true }
}
