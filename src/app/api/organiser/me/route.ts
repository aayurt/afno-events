import { NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'
import configPromise from '@payload-config'
import {
  assignedEventsFor,
  getMembershipRoles,
  isModerator,
  isOrganiser,
  isPlatformAdmin,
  isPlatformStaff,
  MODERATOR_PERMISSIONS,
  permissionsFor,
  READ_ROLES,
  tenantIdsFor,
} from '@/access/tenancy'

/**
 * Session/tenant info for the organiser portal.
 * Returns 401 when signed out, 403 when signed in without the organiser role.
 */
export async function GET(req: NextRequest) {
  const payload = await getPayload({ config: configPromise })

  let user: any = (req as any).user ?? null
  if (!user) {
    // Next route handlers don't auto-run Payload auth strategies — resolve the
    // (Better Auth) session from cookies via Payload's auth operation.
    try {
      const result = await payload.auth({
        headers: req.headers,
        canSetHeaders: false,
      })
      user = result?.user ?? null
    } catch {
      user = null
    }
  }

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const role = user.role
  if (!isOrganiser(user)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const tenantIds = tenantIdsFor(user)
  let tenants: {
    id: number
    name: string
    slug: string
    contactInfo: { phone?: string | null; email?: string | null } | null
    description: string | null
    organisationImage: unknown
  }[] = []

  // Platform staff act across every organisation: no memberships means the
  // full tenant list (powers the organisation picker in the portal). Moderators
  // need it too — they author drafts for any organisation, but with a narrower
  // capability set than a super-admin (see MODERATOR_PERMISSIONS).
  const listAll = isPlatformStaff(user) && tenantIds.length === 0
  if (listAll || tenantIds.length > 0) {
    const result = await payload.find({
      collection: 'tenants',
      where: listAll ? {} : { id: { in: tenantIds } },
      // depth 1 populates the organisation logo (and a membership row's
      // tenant/assignedEvents) so the read-only profile has no second fetch.
      depth: 1,
      limit: listAll ? 100 : 20,
      sort: 'name',
      overrideAccess: true,
    })
    tenants = result.docs.map((t: any) => ({
      id: t.id,
      name: t.name,
      slug: t.slug,
      contactInfo: t.contactInfo ?? null,
      description: t.description ?? null,
      organisationImage: t.organisationImage ?? null,
      verified: Boolean(t.verified || t.status === 'verified'),
      status: t.status || (t.verified ? 'verified' : 'pending'),
      roles: getMembershipRoles(user, t.id),
      permissions: isPlatformAdmin(user)
        ? permissionsFor(READ_ROLES)
        : isModerator(user)
          ? MODERATOR_PERMISSIONS
          : permissionsFor(getMembershipRoles(user, t.id)),
      assignedEvents: assignedEventsFor(user, t.id),
      // The portal needs to tell "member of this organisation" apart from the
      // super-admin's "sees every organisation" view.
      isMembership: !listAll,
    }))
  }

  return NextResponse.json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role,
      isPlatformAdmin: isPlatformAdmin(user),
      isModerator: isModerator(user),
    },
    tenants,
  })
}
