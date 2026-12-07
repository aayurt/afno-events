import { NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'
import configPromise from '@payload-config'
import {
  canAccessEvent,
  CHECK_IN_ROLES,
  hasTenantRole,
  isModerator,
  isPlatformAdmin,
  MONEY_ROLES,
  tenantIdsFor,
} from '@/access/tenancy'

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const payload = await getPayload({ config: configPromise })
  const { id } = await ctx.params
  const eventId = parseInt(id, 10)

  if (isNaN(eventId)) {
    return NextResponse.json({ error: 'Invalid event ID' }, { status: 400 })
  }

  let user: any = (req as any).user ?? null
  if (!user) {
    const result = await payload.auth({ headers: req.headers, canSetHeaders: false }).catch(() => null)
    user = result?.user ?? null
  }
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const event = await payload.findByID({ collection: 'events', id: eventId, depth: 0 }).catch(() => null)
  if (!event) return NextResponse.json({ error: 'Event not found' }, { status: 404 })

  if (!canAccessEvent(user, (event as any).tenant, eventId, CHECK_IN_ROLES)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  // Door staff and managers see the guest list but not takings.
  const canSeeRevenue =
    isPlatformAdmin(user) || hasTenantRole(user, (event as any).tenant, MONEY_ROLES)

  const tickets = await payload.find({
    collection: 'tickets',
    where: { event: { equals: eventId } },
    depth: 2,
    limit: 1000,
    sort: '-createdAt',
    overrideAccess: true,
  })

  let totalRevenue = 0
  const processedOrders = new Set<number>()

  const docs = tickets.docs.map((t: any) => {
    const order = typeof t.order === 'object' ? t.order : null
    const buyer = order && typeof order.buyer === 'object' ? order.buyer : null

    // Track order revenue once per order for paid orders
    if (order && order.id && !processedOrders.has(order.id)) {
      processedOrders.add(order.id)
      if (order.status === 'paid' && typeof order.totalAmount === 'number') {
        totalRevenue += order.totalAmount
      }
    }

    return {
      id: t.id,
      code: t.code,
      status: t.status,
      checkedInAt: t.checkedInAt ?? null,
      attendeeName: t.attendeeName || buyer?.name || 'Guest',
      attendeeEmail: t.attendeeEmail || buyer?.email || '',
      orderId: order?.id ?? null,
      orderStatus: order?.status ?? null,
      eventName: event.title,
    }
  })

  const summary = {
    total: docs.length,
    checkedIn: docs.filter((d) => d.status === 'checked-in').length,
    revenue: canSeeRevenue ? totalRevenue : 0,
  }

  return NextResponse.json({
    event: {
      id: event.id,
      title: event.title,
      startDatetime: event.startDatetime,
      // Externally sold events have no roster here: buyers never touch our orders.
      soldElsewhere:
        (event as any).pricing?.type === 'external' ||
        Boolean((event as any).pricing?.paymentExternalLink),
      ticketLink: (event as any).pricing?.paymentExternalLink || null,
    },
    summary,
    docs,
  })
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const payload = await getPayload({ config: configPromise })
  const { id } = await ctx.params
  const eventId = parseInt(id, 10)

  if (isNaN(eventId)) {
    return NextResponse.json({ error: 'Invalid event ID' }, { status: 400 })
  }

  let user: any = (req as any).user ?? null
  if (!user) {
    const result = await payload.auth({ headers: req.headers, canSetHeaders: false }).catch(() => null)
    user = result?.user ?? null
  }
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const event = await payload.findByID({ collection: 'events', id: eventId, depth: 0 }).catch(() => null)
  if (!event) return NextResponse.json({ error: 'Event not found' }, { status: 404 })

  if (!canAccessEvent(user, (event as any).tenant, eventId, CHECK_IN_ROLES)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  if (isModerator(user)) {
    return NextResponse.json(
      { error: 'Moderators can review the guest list but not check guests in.' },
      { status: 403 },
    )
  }

  const body = await req.json().catch(() => ({}))
  const { ticketId, status } = body

  if (!ticketId || (status !== 'checked-in' && status !== 'unused')) {
    return NextResponse.json({ error: 'Invalid ticketId or status' }, { status: 400 })
  }

  const ticket = await payload.findByID({ collection: 'tickets', id: ticketId, depth: 0 }).catch(() => null)
  if (!ticket) return NextResponse.json({ error: 'Ticket not found' }, { status: 404 })

  const ticketEventId = typeof ticket.event === 'object' ? (ticket.event as any)?.id : ticket.event
  if (Number(ticketEventId) !== eventId) {
    return NextResponse.json({ error: 'Ticket does not belong to this event' }, { status: 400 })
  }

  const updated = await payload.update({
    collection: 'tickets',
    id: ticketId,
    data: {
      status,
      checkedInAt: status === 'checked-in' ? new Date().toISOString() : null,
    },
    overrideAccess: true,
  })

  return NextResponse.json({
    id: updated.id,
    status: updated.status,
    checkedInAt: (updated as any).checkedInAt ?? null,
  })
}
