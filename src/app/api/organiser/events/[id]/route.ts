import { NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'
import configPromise from '@payload-config'
import {
  canAccessEvent,
  EVENT_ROLES,
  isModerator,
  isPlatformAdmin,
  tenantIdsFor,
} from '@/access/tenancy'
import { displayPriceRange } from '@/utilities/pricing'
import { parseTicketLink } from '@/utilities/ticketLink'
import { organiserSaveStatus } from '@/utilities/reviewState'
import { sendEventApprovalEmails } from '@/emails'

async function resolveAuthAndEvent(req: NextRequest, idParam: string) {
  const payload = await getPayload({ config: configPromise })
  const eventId = parseInt(idParam, 10)
  if (isNaN(eventId)) return { error: 'Invalid ID', status: 400 }

  let user: any = (req as any).user ?? null
  if (!user) {
    const result = await payload
      .auth({ headers: req.headers, canSetHeaders: false })
      .catch(() => null)
    user = result?.user ?? null
  }
  if (!user) return { error: 'Unauthorized', status: 401 }

  const event = await payload
    .findByID({ collection: 'events', id: eventId, depth: 1 })
    .catch(() => null)
  if (!event) return { error: 'Event not found', status: 404 }

  if (!canAccessEvent(user, (event as any).tenant, eventId, EVENT_ROLES)) {
    return { error: 'Forbidden', status: 403 }
  }

  return { payload, user, event, eventId }
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  const resolved = await resolveAuthAndEvent(req, id)
  if ('error' in resolved) {
    return NextResponse.json({ error: resolved.error }, { status: resolved.status })
  }
  return NextResponse.json(resolved.event)
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  const resolved = await resolveAuthAndEvent(req, id)
  if ('error' in resolved) {
    return NextResponse.json({ error: resolved.error }, { status: resolved.status })
  }

  const { payload, user, event, eventId } = resolved
  if (isModerator(user) && (event as any).approvalStatus === 'approved' && (event as any).enabled) {
    return NextResponse.json(
      { error: 'Live events can only be edited by a platform admin.' },
      { status: 403 },
    )
  }

  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'Body required' }, { status: 400 })

  const isExternal = body.pricing?.type === 'external'
  const isPaid = body.pricing?.type === 'paid'

  let externalUrl: string | null = null
  if (isExternal) {
    const parsed = parseTicketLink(body.pricing?.paymentExternalLink)
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 })
    }
    externalUrl = parsed.url
  }

  let ticketTypes = isPaid ? body.pricing?.ticketTypes || [] : []

  // Free events carry a single tier, but the organiser's limits must survive:
  // the form submits maxPerOrder/totalStock for the free tier — keep them
  // (previously they were silently discarded, and saving wiped stored limits).
  const numOrNull = (v: unknown) => {
    const n = typeof v === 'string' ? Number(v) : (v as number)
    return Number.isInteger(n) && (n as number) > 0 ? (n as number) : null
  }

  if (isExternal) {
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
  } else {
    // If ticket price changed, clear stripePriceID so beforeChange hook creates a fresh immutable price
    const existingTypes = ((event as any).pricing?.ticketTypes || []) as any[]
    ticketTypes = ticketTypes.map((tt: any) => {
      const existing = existingTypes.find((e) => e.name === tt.name)
      if (existing && existing.price !== tt.price) {
        return { ...tt, stripePriceID: null }
      }
      return tt
    })
  }

  const updateData: any = {}
  if (body.title !== undefined) updateData.title = body.title
  if (body.description !== undefined) updateData.description = body.description
  if (body.coverImage !== undefined)
    updateData.coverImage = body.coverImage ? Number(body.coverImage) : null
  if (body.startDatetime !== undefined) updateData.startDatetime = body.startDatetime
  if (body.endDatetime !== undefined) updateData.endDatetime = body.endDatetime
  if (body.location !== undefined) {
    updateData.location = body.location
      ? {
          location: body.location.location || '',
          mapLocation: body.location.mapLocation || body.location.location || '',
          latitude:
            body.location.latitude !== undefined ? Number(body.location.latitude) : undefined,
          longitude:
            body.location.longitude !== undefined ? Number(body.location.longitude) : undefined,
        }
      : null
  }
  if (body.tags !== undefined) updateData.tags = body.tags

  const tenantId = (event as any).tenant?.id || (event as any).tenant
  let isTenantVerified = user.role === 'super-admin'
  let tenantDoc: any = null
  if (!isTenantVerified && tenantId) {
    tenantDoc = await payload
      .findByID({
        collection: 'tenants',
        id: Number(tenantId),
        overrideAccess: true,
      })
      .catch(() => null)
    isTenantVerified = Boolean(
      (tenantDoc as any)?.verified || (tenantDoc as any)?.status === 'verified',
    )
  }

  // Moderators never publish, even inside a verified organisation: the write is
  // filed as pending review for a super-admin. This must come *after* the
  // verification lookup above, which would otherwise re-enable publishing.
  if (isModerator(user)) isTenantVerified = false

  let justSubmittedForReview = false
  if (body.enabled !== undefined || body.publish !== undefined) {
    const wantPublish = body.enabled !== undefined ? !!body.enabled : !!body.publish
    if (wantPublish && !isTenantVerified) {
      updateData.enabled = false
      updateData.approvalStatus = 'pending_review'
      justSubmittedForReview = true
    } else if (isTenantVerified) {
      updateData.enabled = wantPublish
      updateData.approvalStatus = 'approved'
    } else {
      updateData.enabled = false
      // Keep the existing review state: saving a rejected or pending event
      // without an explicit publish request must not erase the reviewer's
      // decision. A resubmit is the `wantPublish` branch above.
      updateData.approvalStatus = organiserSaveStatus((event as any)?.approvalStatus, false)
    }
  }

  if (body.isBookable !== undefined) updateData.isBookable = !!body.isBookable
  if (body.limitOneOrderPerAccount !== undefined) {
    updateData.limitOneOrderPerAccount = !!body.limitOneOrderPerAccount
  }

  // Only rewrite pricing when the client actually sent it: a partial update
  // (e.g. the "resubmit for review" action) must not wipe the ticket tiers by
  // falling through to a default free admission tier.
  if (body.pricing !== undefined) {
    updateData.pricing = {
      type: isExternal ? 'external' : isPaid ? 'paid' : 'free',
      priceRange: isPaid
        ? displayPriceRange(ticketTypes, body.pricing?.priceRange)
        : isExternal
          ? (body.pricing?.priceRange || '').trim() || 'Tickets available'
          : 'Free',
      ticketTypes,
      paymentExternalLink: externalUrl,
    }
  }

  const updated = await payload.update({
    collection: 'events',
    id: eventId,
    data: updateData,
    overrideAccess: true,
  })

  // If organiser submitted an unverified event for review via edit form, send approval emails
  if (justSubmittedForReview) {
    try {
      const orgName = (tenantDoc as any)?.name || 'Organiser'
      const venueStr =
        body.location?.location ||
        body.location?.mapLocation ||
        (event as any).location?.location ||
        'TBA'
      const startIso = body.startDatetime || (event as any).startDatetime
      const dateStr = startIso
        ? new Date(startIso).toLocaleDateString('en-GB', {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })
        : 'TBA'

      let coverUrl: string | undefined = undefined
      const coverId = body.coverImage || (event as any).coverImage?.id || (event as any).coverImage
      if (coverId) {
        const mediaDoc = await payload
          .findByID({
            collection: 'media',
            id: Number(coverId),
            overrideAccess: true,
          })
          .catch(() => null)
        coverUrl = (mediaDoc as any)?.url || undefined
      }

      await sendEventApprovalEmails(user.email, {
        eventTitle: body.title || (event as any).title,
        eventDateText: dateStr,
        eventVenue: venueStr,
        eventPriceRange: isPaid ? displayPriceRange(ticketTypes, body.pricing?.priceRange) : 'Free',
        eventId: updated.id,
        organisationName: orgName,
        contactName: user.name || orgName,
        contactEmail: user.email,
        contactPhone: user.phoneNumber || undefined,
        coverImageUrl: coverUrl,
      })
    } catch (emailErr) {
      console.error('Error dispatching event approval emails on update:', emailErr)
    }
  }

  return NextResponse.json({ id: updated.id })
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  const resolved = await resolveAuthAndEvent(req, id)
  if ('error' in resolved) {
    return NextResponse.json({ error: resolved.error }, { status: resolved.status })
  }

  if (
    isModerator(resolved.user) &&
    (resolved.event as any).approvalStatus === 'approved' &&
    (resolved.event as any).enabled
  ) {
    return NextResponse.json(
      { error: 'Live events can only be taken down by a platform admin.' },
      { status: 403 },
    )
  }

  await resolved.payload.update({
    collection: 'events',
    id: resolved.eventId,
    data: { enabled: false },
    overrideAccess: true,
  })

  return NextResponse.json({ success: true })
}
