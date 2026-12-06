import { NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'
import configPromise from '@payload-config'
import { isPlatformAdmin } from '@/access/tenancy'
import { PLATFORM_ROLES, type PlatformRole } from '@/access/platformRoles'

/**
 * People directory for the platform console. Super admins only: this lists
 * every account on the platform, including fan accounts.
 *
 * `GET /api/organiser/users?search=&page=&limit=`
 */
export async function GET(req: NextRequest) {
  const payload = await getPayload({ config: configPromise })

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

  const { searchParams } = new URL(req.url)
  const search = (searchParams.get('search') || '').trim()
  const page = Math.max(parseInt(searchParams.get('page') || '1', 10) || 1, 1)
  const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '25', 10) || 25, 1), 100)

  const result = await payload.find({
    collection: 'users',
    where: search
      ? {
          or: [{ email: { like: search } }, { name: { like: search } }],
        }
      : {},
    depth: 1,
    limit,
    page,
    sort: '-createdAt',
    overrideAccess: true,
  })

  // Role totals drive the summary strip; they are cheap counts, not page data.
  const roleCounts = await Promise.all(
    PLATFORM_ROLES.map(async (role) => {
      const { totalDocs } = await payload.count({
        collection: 'users',
        where: { role: { equals: role } },
        overrideAccess: true,
      })
      return [role, totalDocs] as const
    }),
  )

  const users = result.docs.map((doc: any) => ({
    id: doc.id,
    name: doc.name || '',
    email: doc.email || '',
    role: doc.role || 'user',
    createdAt: doc.createdAt || null,
    memberships: (Array.isArray(doc.tenants) ? doc.tenants : []).map((row: any) => {
      const tenant = row?.tenant && typeof row.tenant === 'object' ? row.tenant : null
      const tenantId = tenant?.id ?? row?.tenant ?? null
      return {
        tenantId,
        tenantName: tenant?.name || `Organisation ${tenantId ?? ''}`.trim(),
        roles: Array.isArray(row?.roles) ? row.roles : [],
      }
    }),
  }))

  return NextResponse.json({
    users,
    totalDocs: result.totalDocs,
    page: result.page,
    totalPages: result.totalPages,
    hasMore: page < result.totalPages,
    counts: Object.fromEntries(roleCounts) as Record<PlatformRole, number>,
    viewerId: user.id,
  })
}
