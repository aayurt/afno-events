import {
  canAccessEvent,
  EVENT_ROLES,
  eventScopedAccess,
  isPlatformAdmin,
  MONEY_ROLES,
  resolveId,
  tenantIdsFor,
} from '@/access/tenancy'
import { checkRateLimit, rateLimitedResponse } from '@/utilities/rateLimit'
import type { CollectionConfig } from 'payload'
import crypto from 'crypto'
import { getStripe } from '@/utilities/stripe'
import { getServerSideURL } from '@/utilities/getURL'
import { markOrderRefunded } from '@/utilities/stripeWebhooks'
import { sendOrderEmails, sendOrderStatusEmails } from '@/utilities/sendOrderEmails'
import {
  getEventTierAvailability,
  hasActiveOrder,
  validateOrderStock,
} from '@/utilities/ticketAvailability'
import { priceOrderItems } from '@/utilities/orderPricing'
import { formatPurchaseTime, publishNtfy } from '@/utilities/ntfy'

export const Orders: CollectionConfig = {
  slug: 'orders',
  access: {
    create: () => true,
    delete: eventScopedAccess(MONEY_ROLES),
    read: async ({ req: { user, payload } }) => {
      if (!user) return false
      if (isPlatformAdmin(user)) return true
      const tenantIds = tenantIdsFor(user, EVENT_ROLES)
      if (tenantIds.length === 0) return { buyer: { equals: user.id } } as any
      const events = await payload.find({
        collection: 'events',
        where: { tenant: { in: tenantIds } },
        depth: 0,
        limit: 1000,
        pagination: false,
        overrideAccess: true,
      })
      return {
        or: [
          { buyer: { equals: user.id } },
          { event: { in: events.docs.map((doc: any) => doc.id) } },
        ],
      } as any
    },
    update: eventScopedAccess(EVENT_ROLES),
  },
  hooks: {
    beforeValidate: [
      ({ data }) => {
        // Better Auth sessions hand back serial IDs as strings ("1"), but the
        // postgres adapter validates relationships as numbers — a string buyer
        // fails with "invalid relationships". Coerce numeric strings up front
        // so ticket purchase (and any API client) can't trip on ID types.
        if (data) {
          for (const field of ['buyer', 'event'] as const) {
            const value = (data as any)[field]
            if (typeof value === 'string' && /^\d+$/.test(value)) {
              ;(data as any)[field] = parseInt(value, 10)
            }
          }
        }
        return data
      },
    ],
    beforeChange: [
      async ({ data, req, originalDoc, operation }) => {
        // Enforce organiser limits: per-order caps AND total tier stock
        // (client clamps too — this stops direct API abuse and oversells).
        const items = (data as any)?.items
        const eventRef = (data as any)?.event
        if (Array.isArray(items) && items.length > 0 && eventRef != null) {
          const eventId = typeof eventRef === 'object' ? eventRef.id : eventRef
          const availability = await getEventTierAvailability(req.payload, eventId).catch(
            () => [],
          )
          const eventDoc = await req.payload
            .findByID({
              collection: 'events',
              id: eventId,
              depth: 0,
              overrideAccess: true,
            })
            .catch(() => null)
          const singleTicket = Boolean((eventDoc as any)?.limitOneOrderPerAccount)
          // Never trust prices or the total sent by the client. Recompute from
          // the event's own ticket tiers so a tampered request can't underpay.
          const priced = priceOrderItems(
            ((eventDoc as any)?.pricing?.ticketTypes || []) as any[],
            items as any[],
          )
          ;(data as any).items = priced.items
          ;(data as any).totalAmount = priced.totalAmount
          // One order per account: reject before stock checks (more specific).
          const buyerRef = (data as any)?.buyer
          const buyerId = buyerRef !== null && typeof buyerRef === 'object' ? buyerRef.id : buyerRef
          if (buyerId != null) {
            if (singleTicket) {
              const where: any = {
                and: [
                  { buyer: { equals: buyerId } },
                  { event: { equals: eventId } },
                  { status: { in: ['pending', 'paid'] } },
                ],
              }
              if (operation === 'update' && (originalDoc as any)?.id != null) {
                where.and.push({ id: { not_equals: (originalDoc as any).id } })
              }
              const existing = await req.payload.find({
                collection: 'orders',
                where,
                depth: 0,
                limit: 1,
                overrideAccess: true,
              })
              if (hasActiveOrder(existing.docs, buyerId)) {
                throw new Error('You already have an order for this event — one order per account.')
              }
            }
          }
          const tiers = availability.map((a) => ({
            name: a.name,
            maxPerOrder: a.maxPerOrder,
            totalStock: a.totalStock,
          }))
          const soldByTier: Record<string, number> = {}
          for (const a of availability) soldByTier[a.name] = a.sold
          // On update the hook sees the merged doc (items always present, id
          // is not) — use originalDoc for identity. Exclude this order's own
          // previous quantities so edits don't count stock twice, and skip
          // entirely when items are untouched (status-only updates like
          // pending → paid must never strand a paying customer — this also
          // covers the afterChange ticket-attach update).
          if (operation === 'update') {
            const prevItems = ((originalDoc as any)?.items || []) as any[]
            if (JSON.stringify(prevItems) === JSON.stringify(items)) return data
            for (const prev of prevItems) {
              if (typeof prev?.ticketType === 'string') {
                soldByTier[prev.ticketType] = Math.max(
                  0,
                  (soldByTier[prev.ticketType] ?? 0) - Math.max(0, Number(prev.quantity) || 0),
                )
              }
            }
          }
          // Booking paused by the organiser: refuse new/changed ticket items.
          // (Status-only updates returned early above, so pending → paid
          // transitions for already-placed orders still go through.)
          if ((eventDoc as any)?.isBookable === false) {
            throw new Error('Booking is paused for this event.')
          }
          // Tickets sold through a third-party link are not ours to issue: the
          // buyer pays on another site, so an order here would be a phantom
          // booking with no money behind it.
          if (
            (eventDoc as any)?.pricing?.type === 'external' ||
            (eventDoc as any)?.pricing?.paymentExternalLink
          ) {
            throw new Error('Tickets for this event are sold through the organiser’s external link.')
          }
          const violation = validateOrderStock(tiers, items, soldByTier, singleTicket)
          if (violation) throw new Error(violation)
        }
        return data
      },
    ],
    afterChange: [      async ({ doc, operation, req, previousDoc }) => {
        // Only generate tickets when an order is created or updated to 'paid'
        // and doesn't already have tickets generated
        if (
          (operation === 'create' || operation === 'update') &&
          doc.status === 'paid' &&
          (!doc.tickets || doc.tickets.length === 0)
        ) {
          const generatedTickets: number[] = []

          // Webhook payments (Stripe Checkout) run without a logged-in user,
          // so fall back to the order's buyer. Otherwise web-sold tickets
          // would show up as "Guest" with no email.
          const buyerRef = (doc as any).buyer
          const buyerDoc =
            buyerRef !== null && typeof buyerRef === 'object'
              ? buyerRef
              : await req.payload
                  .findByID({ collection: 'users', id: buyerRef, depth: 0, overrideAccess: true })
                  .catch(() => null)
          const attendeeName =
            (req.user as any)?.name || (buyerDoc as any)?.name || 'Guest'
          const attendeeEmail =
            (req.user as any)?.email || (buyerDoc as any)?.email || ''

          if (doc.items && Array.isArray(doc.items)) {
            for (const item of doc.items) {
              for (let i = 0; i < item.quantity; i++) {
                const ticket = await req.payload.create({
                  collection: 'tickets',
                  data: {
                    event: doc.event,
                    order: doc.id,
                    attendeeName,
                    attendeeEmail,
                    status: 'unused',
                    code: crypto.randomBytes(16).toString('hex'), // Ensure code is generated
                  },
                  req,
                })
                generatedTickets.push(ticket.id)
              }
            }

            // Update the order with the generated tickets
            // We use req.payload.update to avoid triggering this hook again infinitely
            // though the doc.tickets check above should prevent it too.
            await req.payload.update({
              collection: 'orders',
              id: doc.id,
              data: {
                tickets: generatedTickets,
              },
              req,
            })
          }
        }

        // Purchase alert (ntfy): fire once when the order becomes paid —
        // not on the later ticket-attach update (status already paid there).
        if (doc.status === 'paid' && (previousDoc as any)?.status !== 'paid') {
          try {
            const buyerId = (doc as any).buyer
            const buyer =
              buyerId !== null && typeof buyerId === 'object'
                ? buyerId
                : await req.payload
                    .findByID({ collection: 'users', id: buyerId, depth: 0, overrideAccess: true })
                    .catch(() => null)
            const eventRef = (doc as any).event
            const event =
              eventRef !== null && typeof eventRef === 'object'
                ? eventRef
                : await req.payload
                    .findByID({ collection: 'events', id: eventRef, depth: 0, overrideAccess: true })
                    .catch(() => null)
            const items = (((doc as any).items || []) as any[])
              .map((i: any) => `${i.quantity} × ${i.ticketType}`)
              .join(', ')
            const total =
              (doc as any).totalAmount != null ? `£${Number((doc as any).totalAmount).toFixed(2)}` : 'Free'
            const lines = [
              `Name: ${(buyer as any)?.name || 'Guest'}`,
              `Email: ${(buyer as any)?.email || '-'}`,
              `Time: ${formatPurchaseTime((doc as any).updatedAt || (doc as any).createdAt)}`,
              `Event: ${(event as any)?.title || `#${(event as any)?.id ?? '?'}`}`,
              `Tickets: ${items || '-'}`,
              `Total: ${total} (Order #${doc.id})`,
            ]
            await publishNtfy({
              title: `New ticket purchase — ${(event as any)?.title || `Order #${doc.id}`}`,
              message: lines.join('\n'),
              tags: ['ticket'],
              click: `${getServerSideURL()}/admin/collections/orders/${doc.id}`,
            })
          } catch {
            // Alerts must never break order processing.
          }

          // Buyer gets their passes, the organisation gets a sales notice.
          // Best-effort on purpose: a Resend hiccup must not fail the purchase.
          try {
            await sendOrderEmails(req.payload, doc)
          } catch {
            // Mail is never allowed to break order processing.
          }
        }

        // Refunds and cancellations, whichever route produced them: the
        // organiser refund button, a refund in Stripe's dashboard (webhook),
        // or an admin editing the order. Both audiences are told once.
        const terminal = doc.status === 'refunded' || doc.status === 'cancelled'
        if (terminal && (previousDoc as any)?.status !== doc.status) {
          // The notice we send promises the passes are dead, so make it true:
          // cancelling a paid order must also void its tickets, otherwise a
          // refunded-but-cancelled QR would still open the door.
          if (doc.status === 'cancelled') {
            for (const t of (doc.tickets || []) as any[]) {
              const ticketId = typeof t === 'object' ? t?.id : t
              if (ticketId == null) continue
              await req.payload
                .update({
                  collection: 'tickets',
                  id: ticketId,
                  data: { status: 'cancelled' },
                  req,
                })
                .catch(() => {})
            }
          }

          try {
            await sendOrderStatusEmails(req.payload, doc, doc.status as 'refunded' | 'cancelled')
          } catch {
            // Mail is never allowed to break order processing.
          }
        }
      },
    ],
  },
  admin: {
    useAsTitle: 'id',
    group: 'Events',
    hidden: ({ user }) => !isPlatformAdmin(user),
  },
  endpoints: [
    {
      path: '/:id/initiate-checkout',
      method: 'post',
      handler: async (req) => {
        const { payload, user } = req
        const id = (req.routeParams as any)?.id

        if (!user) {
          return Response.json({ error: 'Unauthorized' }, { status: 401 })
        }

        const ip = req.headers.get('x-forwarded-for') ?? `checkout:${id}`
        const rl = checkRateLimit(`initiate-checkout:${ip}`, 10)
        if (!rl.allowed) return rateLimitedResponse()

        try {
          const order = await payload.findByID({
            collection: 'orders',
            id,
            depth: 0,
          })

          if (!order) {
            return Response.json({ error: 'Order not found' }, { status: 404 })
          }

          if (order.buyer !== user.id) {
            return Response.json({ error: 'Forbidden' }, { status: 403 })
          }

          if (order.status === 'paid') {
            return Response.json({ clientSecret: null })
          }
          if (order.status === 'cancelled' || order.status === 'refunded') {
            return Response.json({ error: 'This order is no longer payable.' }, { status: 400 })
          }

          // Free order — mark as paid immediately, no Stripe needed
          if (!order.totalAmount || order.totalAmount === 0) {
            await payload.update({
              collection: 'orders',
              id: order.id,
              data: { status: 'paid' },
              req,
            })
            return Response.json({ clientSecret: null })
          }

          const stripe = getStripe()
          const amount = Math.round(order.totalAmount * 100)

          // The same order can be paid in the app or on the website. Close an
          // open Checkout Session before starting the mobile PaymentIntent so
          // the buyer cannot complete both.
          if (order.stripeCheckoutSessionID) {
            try {
              const session = await stripe.checkout.sessions.retrieve(
                order.stripeCheckoutSessionID,
              )
              if (session.status === 'complete') {
                await payload.update({
                  collection: 'orders',
                  id: order.id,
                  data: { status: 'paid' },
                  req,
                })
                return Response.json({ clientSecret: null })
              }
              if (session.status === 'open') {
                await stripe.checkout.sessions.expire(
                  order.stripeCheckoutSessionID,
                )
              }
            } catch (error: any) {
              req.payload.logger.warn(
                `Could not close existing Checkout Session for order ${order.id}: ${error.message}`,
              )
              if (error?.code !== 'resource_missing') {
                return Response.json(
                  { error: 'Unable to switch payment method. Please try again.' },
                  { status: 409 },
                )
              }
            }
          }

          // Retries, double taps and app restarts must not create a second
          // PaymentIntent (and potentially a second charge). Reuse the one
          // already attached to this order while it is still payable.
          if (order.stripePaymentIntentID) {
            try {
              const existing = await stripe.paymentIntents.retrieve(
                order.stripePaymentIntentID,
              )

              if (existing.status === 'succeeded') {
                await payload.update({
                  collection: 'orders',
                  id: order.id,
                  data: { status: 'paid' },
                  req,
                })
                return Response.json({ clientSecret: null })
              }

              const sameAmount =
                existing.amount === amount &&
                existing.currency === 'gbp' &&
                existing.metadata?.orderId === order.id.toString()
              if (
                existing.status !== 'canceled' &&
                sameAmount &&
                existing.client_secret
              ) {
                return Response.json({ clientSecret: existing.client_secret })
              }
            } catch (error: any) {
              req.payload.logger.warn(
                `Could not retrieve existing PaymentIntent for order ${order.id}: ${error.message}`,
              )
            }
          }

          const paymentIntent = await stripe.paymentIntents.create(
            {
              amount,
              currency: 'gbp',
              metadata: {
                orderId: order.id.toString(),
              },
              receipt_email: user.email,
              // Cards, Apple Pay and other wallets enabled in the Stripe
              // dashboard. Web Checkout gets the same methods automatically.
              automatic_payment_methods: { enabled: true },
            },
            order.stripePaymentIntentID
              ? undefined
              : { idempotencyKey: `order-${order.id}-payment` },
          )

          // Remember the PaymentIntent so confirm-payment can verify it server-side.
          await payload.update({
            collection: 'orders',
            id: order.id,
            data: { stripePaymentIntentID: paymentIntent.id },
            req,
          })

          return Response.json({ clientSecret: paymentIntent.client_secret })
        } catch (error: any) {
          req.payload.logger.error(`Error initiating payment: ${error.message}`)
          return Response.json({ error: 'Payment processing failed' }, { status: 500 })
        }
      },
    },
    {
      path: '/:id/checkout-session',
      method: 'post',
      handler: async (req) => {
        const { payload, user } = req
        const id = (req.routeParams as any)?.id

        if (!user) {
          return Response.json({ error: 'Unauthorized' }, { status: 401 })
        }

        const ip = req.headers.get('x-forwarded-for') ?? `checkout-session:${id}`
        const rl = checkRateLimit(`checkout-session:${ip}`, 10)
        if (!rl.allowed) return rateLimitedResponse()

        try {
          const order = await payload.findByID({
            collection: 'orders',
            id,
            depth: 0,
          })

          if (!order) {
            return Response.json({ error: 'Order not found' }, { status: 404 })
          }

          if (order.buyer !== user.id) {
            return Response.json({ error: 'Forbidden' }, { status: 403 })
          }

          if (order.status === 'paid') {
            return Response.json({ url: null })
          }
          if (order.status === 'cancelled' || order.status === 'refunded') {
            return Response.json({ error: 'This order is no longer payable.' }, { status: 400 })
          }

          // Free order — mark as paid immediately, no Stripe needed.
          if (!order.totalAmount || order.totalAmount === 0) {
            await payload.update({
              collection: 'orders',
              id: order.id,
              data: { status: 'paid' },
              req,
            })
            return Response.json({ url: null })
          }

          const stripe = getStripe()

          // Close an unfinished in-app PaymentIntent before opening website
          // Checkout. A completed one means the order is already paid.
          if (order.stripePaymentIntentID) {
            try {
              const intent = await stripe.paymentIntents.retrieve(
                order.stripePaymentIntentID,
              )
              if (intent.status === 'succeeded') {
                await payload.update({
                  collection: 'orders',
                  id: order.id,
                  data: { status: 'paid' },
                  req,
                })
                return Response.json({ url: null })
              }
              if (intent.status !== 'canceled') {
                try {
                  await stripe.paymentIntents.cancel(order.stripePaymentIntentID)
                } catch (cancelError: any) {
                  req.payload.logger.warn(
                    `Could not cancel in-app PaymentIntent for order ${order.id}: ${cancelError.message}`,
                  )
                  return Response.json(
                    {
                      error:
                        'An in-app payment is still in progress. Finish or dismiss it, then try website checkout again.',
                    },
                    { status: 409 },
                  )
                }
              }
            } catch (error: any) {
              req.payload.logger.warn(
                `Could not inspect existing PaymentIntent for order ${order.id}: ${error.message}`,
              )
              if (error?.code !== 'resource_missing') {
                return Response.json(
                  { error: 'Unable to switch payment method. Please try again.' },
                  { status: 409 },
                )
              }
            }
          }

          // Reuse an unfinished Checkout Session instead of creating a second
          // session for the same order.
          if (order.stripeCheckoutSessionID) {
            try {
              const existingSession = await stripe.checkout.sessions.retrieve(
                order.stripeCheckoutSessionID,
              )
              if (existingSession.status === 'complete') {
                await payload.update({
                  collection: 'orders',
                  id: order.id,
                  data: { status: 'paid' },
                  req,
                })
                return Response.json({ url: null })
              }
              if (existingSession.status === 'open' && existingSession.url) {
                return Response.json({ url: existingSession.url })
              }
            } catch (error: any) {
              req.payload.logger.warn(
                `Could not inspect existing Checkout Session for order ${order.id}: ${error.message}`,
              )
              if (error?.code !== 'resource_missing') {
                return Response.json(
                  { error: 'Unable to start website checkout. Please try again.' },
                  { status: 409 },
                )
              }
            }
          }

          const session = await stripe.checkout.sessions.create({
            mode: 'payment',
            line_items: (order.items || []).map((item: any) => ({
              quantity: item.quantity,
              price_data: {
                currency: 'gbp',
                unit_amount: Math.round(item.price * 100),
                product_data: {
                  name: item.ticketType,
                },
              },
            })),
            metadata: {
              orderId: order.id.toString(),
            },
            customer_email: user.email,
            success_url: `${getServerSideURL()}/app/orders/${order.id}/success`,
            cancel_url: `${getServerSideURL()}/app/orders/${order.id}/cancel`,
          })

          await payload.update({
            collection: 'orders',
            id: order.id,
            data: { stripeCheckoutSessionID: session.id },
            req,
          })

          return Response.json({ url: session.url })
        } catch (error: any) {
          req.payload.logger.error(`Error creating checkout session: ${error.message}`)
          return Response.json({ error: 'Payment processing failed' }, { status: 500 })
        }
      },
    },
    {
      path: '/:id/refund',
      method: 'post',
      handler: async (req) => {
        const { payload, user } = req
        const id = (req.routeParams as any)?.id

        if (!user) {
          return Response.json({ error: 'Forbidden' }, { status: 403 })
        }

        const ip = req.headers.get('x-forwarded-for') ?? `refund:${id}`
        const rl = checkRateLimit(`refund:${ip}`, 20)
        if (!rl.allowed) return rateLimitedResponse()

        try {
          const order = await payload.findByID({
            collection: 'orders',
            id,
            depth: 0,
          })

          if (!order) {
            return Response.json({ error: 'Order not found' }, { status: 404 })
          }

          if (!isPlatformAdmin(user)) {
            const eventId = resolveId((order as any).event)
            const event = eventId
              ? await payload
                  .findByID({ collection: 'events', id: eventId, depth: 0, overrideAccess: true })
                  .catch(() => null)
              : null
            if (!event || !canAccessEvent(user, event.tenant, eventId, MONEY_ROLES)) {
              return Response.json({ error: 'Forbidden' }, { status: 403 })
            }
          }

          if (order.status !== 'paid') {
            return Response.json(
              { error: 'Only paid orders can be refunded' },
              { status: 400 },
            )
          }

          if (!order.stripePaymentIntentID) {
            return Response.json(
              { error: 'No Stripe payment found for this order' },
              { status: 400 },
            )
          }

          const stripe = getStripe()
          await stripe.refunds.create({
            payment_intent: order.stripePaymentIntentID,
          })

          await markOrderRefunded(payload, order.id, req)

          return Response.json({ success: true })
        } catch (error: any) {
          req.payload.logger.error(`Error refunding order: ${error.message}`)
          return Response.json({ error: 'Refund failed' }, { status: 500 })
        }
      },
    },
    {
      path: '/:id/confirm-payment',
      method: 'post',
      handler: async (req) => {
        const { payload, user } = req
        const id = (req.routeParams as any)?.id

        if (!user) {
          return Response.json({ error: 'Unauthorized' }, { status: 401 })
        }

        const ip = req.headers.get('x-forwarded-for') ?? `confirm:${id}`
        const rl = checkRateLimit(`confirm-payment:${ip}`, 10)
        if (!rl.allowed) return rateLimitedResponse()

        try {
          const order = await payload.findByID({
            collection: 'orders',
            id,
            depth: 0,
          })

          if (!order) {
            return Response.json({ error: 'Order not found' }, { status: 404 })
          }

          if (order.buyer !== user.id) {
            return Response.json({ error: 'Forbidden' }, { status: 403 })
          }

          if (order.status === 'paid') {
            return Response.json({ success: true })
          }

          // Never trust the client: verify the PaymentIntent actually succeeded
          // with Stripe before marking the order as paid.
          if (!order.stripePaymentIntentID) {
            return Response.json(
              { error: 'No payment found for this order' },
              { status: 400 },
            )
          }

          const stripe = getStripe()
          const paymentIntent = await stripe.paymentIntents.retrieve(
            order.stripePaymentIntentID,
          )

          if (paymentIntent.status !== 'succeeded') {
            return Response.json(
              { error: 'Payment not completed' },
              { status: 400 },
            )
          }

          await payload.update({
            collection: 'orders',
            id: order.id,
            data: { status: 'paid' },
            req,
          })

          return Response.json({ success: true })
        } catch (error: any) {
          req.payload.logger.error(`Error confirming payment: ${error.message}`)
          return Response.json({ error: 'Payment confirmation failed' }, { status: 500 })
        }
      },
    },
  ],
  fields: [
    {
      name: 'buyer',
      type: 'relationship',
      relationTo: 'users',
      required: true,
    },
    {
      name: 'event',
      type: 'relationship',
      relationTo: 'events',
      // required: true,
    },

    { name: 'totalAmount', type: 'number' },

    {
      name: 'status',
      type: 'select',
      options: ['pending', 'paid', 'cancelled', 'refunded'],
      defaultValue: 'pending',
    },

    {
      name: 'tickets',
      type: 'relationship',
      relationTo: 'tickets',
      hasMany: true,
      admin: {
        position: 'sidebar',
      },
    },
    {
      name: 'stripeCheckoutSessionID',
      type: 'text',
      admin: {
        position: 'sidebar',
        readOnly: true,
      },
    },
    {
      name: 'stripePaymentIntentID',
      type: 'text',
      admin: {
        position: 'sidebar',
        readOnly: true,
      },
    },
    {
      name: 'items',
      type: 'array',
      required: true,
      fields: [
        {
          name: 'ticketType',
          type: 'text',
          required: true,
        },
        {
          name: 'quantity',
          type: 'number',
          required: true,
          min: 1,
        },
        {
          name: 'price',
          type: 'number',
          required: true,
        },
      ],
    },
  ],
}
