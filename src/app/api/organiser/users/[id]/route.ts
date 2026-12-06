import { NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'
import configPromise from '@payload-config'
import { isPlatformAdmin } from '@/access/tenancy'
import { checkPlatformRoleChange, isPlatformRole } from '@/access/platformRoles'

/**
 * Upgrade or downgrade a person's platform role. Super admins only.
 *
 * `PATCH /api/organiser/users/<id>` with `{ role: 'user' }`
 *
 * Organiser access is not a platform role: it comes from organisation
 * memberships, which are managed on the team page of that organisation.
 */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const payload = await getPayload({ config: configPromise })
  const { id } = await ctx.params

  let user: any = (req as any).user ?? null
  if (!user) {
    const result = await payload
      .auth({ headers: req.headers, canSetHeaders: false })
      .catch(() => null)
    user = result?.user ?? null
  }
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!isPlatformAdmin(user)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const targetId = Number(id)
  if (!Number.isFinite(targetId)) {
    return NextResponse.json({ error: 'Invalid user id' }, { status: 400 })
  }

  const body = await req.json().catch(() => ({}))
  if (!isPlatformRole(body?.role)) {
    return NextResponse.json(
      { error: 'Role must be one of user, moderator or super-admin.' },
      { status: 400 },
    )
  }

  const target = await payload
    .findByID({ collection: 'users', id: targetId, depth: 0, overrideAccess: true })
    .catch(() => null)
  if (!target) return NextResponse.json({ error: 'User not found' }, { status: 404 })

  const { totalDocs: superAdminCount } = await payload.count({
    collection: 'users',
    where: { role: { equals: 'super-admin' } },
    overrideAccess: true,
  })

  const decision = checkPlatformRoleChange({
    actorId: user.id,
    targetId,
    currentRole: (target as any).role,
    nextRole: body.role,
    superAdminCount,
  })
  if (!decision.ok) {
    return NextResponse.json({ error: decision.error }, { status: 400 })
  }

  if (!decision.changed) {
    return NextResponse.json({ id: targetId, role: body.role, changed: false })
  }

  // The Users beforeChange hook refuses role edits from anything that is not a
  // signed-in platform admin (it would otherwise let a user PATCH their own
  // record). Local API calls carry no request user, so the route opts in — the
  // gate above is what authorises this write.
  const updated = await payload.update({
    collection: 'users',
    id: targetId,
    data: { role: body.role },
    depth: 0,
    overrideAccess: true,
    context: { allowPlatformRoleUpdate: true },
  })

  if ((updated as any).role !== body.role) {
    // Never report a success the hook quietly turned into a no-op.
    return NextResponse.json({ error: 'The role change did not stick.' }, { status: 500 })
  }

  return NextResponse.json({ id: updated.id, role: (updated as any).role, changed: true })
}
