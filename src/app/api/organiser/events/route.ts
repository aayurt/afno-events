import { NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'
import configPromise from '@payload-config'
import {
  canAccessEvent,
  EVENT_ROLES,
  isModerator,
  isOrganiser,
  isPlatformAdmin,
  isPlatformStaff,
  READ_ROLES,
  tenantIdsFor,
} from '@/access/tenancy'
import { displayPriceRange } from '@/utilities/pricing'
import { parseTicketLink } from '@/utilities/ticketLink'
import { sendEventApprovalEmails } from '@/emails'

/**
 * Events owned by the signed-in organiser (across their tenants).
 * 401 signed out / 403 non-organiser.
 */
export async function POST(req: NextRequest) {
  const payload = await getPayload({ config: configPromise })

  let user: any = (req as any).user ?? null
  if (!user) {
    const result = await payload.auth({ headers: req.headers, canSetHeaders: false }).catch(() => null)
    user = result?.user ?? null
  }
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!isOrganiser(user)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const tenantIds = tenantIdsFor(user, EVENT_ROLES)
  if (!isPlatformStaff(user) && tenantIds.length === 0) {
    return NextResponse.json(
      { error: 'Your organisation role does not allow managing events' },
      { status: 403 },
    )
  }

  const body = await req.json().catch(() => null)
  if (!body || !body.title) {
    return NextResponse.json({ error: 'Title is required' }, { status: 400 })
  }

  let assignedTenant: any = tenantIds[0]
  if (body.tenantId) {
    const tid = Number(body.tenantId)
    if (isPlatformStaff(user) || tenantIds.some((id) => Number(id) === tid)) {
      assignedTenant = tid
    } else {
      return NextResponse.json({ error: 'Unauthorized tenant selection' }, { status: 403 })
    }
  }
  if (assignedTenant === undefined || assignedTenant === null) {
    return NextResponse.json({ error: 'Select an organisation for this event' }, { status: 400 })
  }

  const isExternal = body.pricing?.type === 'external'
  const isPaid = body.pricing?.type === 'paid'

  // Third-party sales: the link is the product, so it must be a real http(s) URL.
  let externalUrl: string | null = null
  if (isExternal) {
    const parsed = parseTicketLink(body.pricing?.paymentExternalLink)
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 })
    }
    externalUrl = parsed.url
  }

  let ticketTypes = isPaid ? body.pricing?.ticketTypes || [] : []

  // Preserve the free tier's limits submitted by the form (same fix as PATCH).
  const numOrNull = (v: unknown) => {
    const n = typeof v === 'string' ? Number(v) : (v as number)
    return Number.isInteger(n) && (n as number) > 0 ? (n as number) : null
  }

  if (isExternal) {
    // No in-platform tiers: nothing is sold here.
    ticketTypes = []
  } else if (!isPaid) {
    const free = (body.pricing?.ticketTypes || [])[0] as any
    ticketTypes = [
      {
        name: 'Free Admission',
        price: 0,
        description: 'General free admission',
        maxPerOrder: numOrNull(free?.maxPerOrder),
        totalStock: numOrNull(free?.totalStock),
      },
    ]
  }

  let isTenantVerified = isPlatformAdmin(user)
  let tenantDoc: any = null
  if (!isTenantVerified && assignedTenant) {
    tenantDoc = await payload.findByID({
      collection: 'tenants',
      id: assignedTenant,
      overrideAccess: true,
    }).catch(() => null)
    isTenantVerified = Boolean((tenantDoc as any)?.verified || (tenantDoc as any)?.status === 'verified')
  }

  // A moderator must never publish: their submissions queue for a super-admin
  // even inside a verified organisation.
  if (isModerator(user)) isTenantVerified = false

  const requestedPublish = body.enabled !== undefined ? !!body.enabled : (body.publish !== undefined ? !!body.publish : true)
  const finalEnabled = isTenantVerified ? requestedPublish : false
  const finalApprovalStatus = isTenantVerified ? 'approved' : (requestedPublish ? 'pending_review' : 'draft')

  const newEvent = await payload.create({
    collection: 'events',
    data: {
      title: body.title,
      description: body.description || '',
      coverImage: body.coverImage ? Number(body.coverImage) : undefined,
      startDatetime: body.startDatetime || new Date().toISOString(),
      endDatetime: body.endDatetime || new Date().toISOString(),
      location: body.location
        ? {
            location: body.location.location || '',
            mapLocation: body.location.mapLocation || body.location.location || '',
            latitude: body.location.latitude !== undefined ? Number(body.location.latitude) : undefined,
            longitude: body.location.longitude !== undefined ? Number(body.location.longitude) : undefined,
          }
        : undefined,
      tags: Array.isArray(body.tags) ? body.tags : [],
      pricing: {
        type: isExternal ? 'external' : isPaid ? 'paid' : 'free',
        priceRange: isPaid
          ? displayPriceRange(ticketTypes, body.pricing?.priceRange)
          : isExternal
            ? (body.pricing?.priceRange || '').trim() || 'Tickets available'
            : 'Free',
        ticketTypes,
        paymentExternalLink: externalUrl,
      },
      enabled: finalEnabled,
      isBookable: body.isBookable !== undefined ? !!body.isBookable : true,
      approvalStatus: finalApprovalStatus,
      tenant: typeof assignedTenant === 'string' && /^\d+$/.test(assignedTenant) ? parseInt(assignedTenant, 10) : assignedTenant,
    },
    overrideAccess: true,
  }).catch((err: any) => {
    // Temporary debug for tenant validation failures.
    console.error(
      `[organiser/events] create failed for user ${user?.id} (${user?.email}) tenantIds=${JSON.stringify(tenantIds)} assignedTenant=${JSON.stringify(assignedTenant)}:`,
      err,
    )
    throw err
  })

  // If submitted for review by an unverified organiser, send review email alerts to admins & confirmation to organiser
  if (!isTenantVerified && requestedPublish) {
    try {
      const orgName = (tenantDoc as any)?.name || 'Organiser'
      const venueStr = body.location?.location || body.location?.mapLocation || 'TBA'
      const dateStr = body.startDatetime
        ? new Date(body.startDatetime).toLocaleDateString('en-GB', {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })
        : 'TBA'

      let coverUrl: string | undefined = undefined
      if (body.coverImage) {
        const mediaDoc = await payload.findByID({
          collection: 'media',
          id: Number(body.coverImage),
          overrideAccess: true,
        }).catch(() => null)
        coverUrl = (mediaDoc as any)?.url || undefined
      }

      await sendEventApprovalEmails(user.email, {
        eventTitle: body.title,
        eventDateText: dateStr,
        eventVenue: venueStr,
        eventPriceRange: isPaid ? displayPriceRange(ticketTypes, body.pricing?.priceRange) : 'Free',
        eventId: newEvent.id,
        organisationName: orgName,
        contactName: user.name || orgName,
        contactEmail: user.email,
        contactPhone: user.phoneNumber || undefined,
        coverImageUrl: coverUrl,
      })
    } catch (emailErr) {
      console.error('Error dispatching event approval emails:', emailErr)
    }
  }

  return NextResponse.json({
    id: newEvent.id,
    pendingApproval: !isTenantVerified && requestedPublish,
  })
}

/**
 * Events owned by the signed-in organiser (across their tenants).
 * 401 signed out / 403 non-organiser.
 */
export async function GET(req: NextRequest) {
  const payload = await getPayload({ config: configPromise })

  let user: any = (req as any).user ?? null
  if (!user) {
    try {
      const result = await payload.auth({ headers: req.headers, canSetHeaders: false })
      user = result?.user ?? null
    } catch {
      user = null
    }
  }

  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!isOrganiser(user)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  // Every member can list events (viewers read-only); check-in staff are then
  // narrowed to their assigned events by canAccessEvent below.
  const tenantIds = tenantIdsFor(user, READ_ROLES)

  const { searchParams } = new URL(req.url)
  const limit = Math.min(parseInt(searchParams.get('limit') || '50', 10) || 50, 100)
  const page = parseInt(searchParams.get('page') || '1', 10) || 1
  const search = searchParams.get('search') || ''
  const status = searchParams.get('status') || 'all'
  const sort = searchParams.get('sort') || '-createdAt'

  const where: Record<string, unknown> = {}
  if (!isPlatformStaff(user) || tenantIds.length > 0) {
    where.tenant = { in: tenantIds }
  }

  // Optional narrow to one organisation (the team page's event picker).
  const requestedTenant = Number(searchParams.get('tenantId'))
  if (Number.isInteger(requestedTenant) && requestedTenant > 0) {
    if (!isPlatformStaff(user) && !tenantIds.some((id) => Number(id) === requestedTenant)) {
      return NextResponse.json({ error: 'Unauthorized tenant selection' }, { status: 403 })
    }
    where.tenant = { equals: requestedTenant }
  }

  if (search) {
    where.title = { contains: search }
  }

  if (status !== 'all') {
    // Filter on the review state, not on `enabled`: a submission awaiting
    // review is deliberately unpublished, so an `enabled=true` clause here
    // could never match anything.
    if (status === 'published') {
      where.enabled = { equals: true }
      where.approvalStatus = { equals: 'approved' }
    } else if (status === 'draft') {
      where.enabled = { equals: false }
      where.approvalStatus = { equals: 'draft' }
    } else if (status === 'pending_review' || status === 'scheduled') {
      where.approvalStatus = { equals: 'pending_review' }
    } else if (status === 'rejected') {
      where.approvalStatus = { equals: 'rejected' }
    }
  }

  const result = await payload.find({
    collection: 'events',
    where: where as any,
    depth: 1,
    limit,
    page,
    sort,
    overrideAccess: true,
  })

  const visibleDocs = result.docs.filter((doc: any) =>
    canAccessEvent(user, doc.tenant, doc.id, READ_ROLES),
  )
  const hasMore = page < result.totalPages

  return NextResponse.json({
    events: visibleDocs,
    totalDocs: result.totalDocs,
    page: result.page,
    totalPages: result.totalPages,
    hasMore,
  })
}
