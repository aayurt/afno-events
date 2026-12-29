import type { Payload, PayloadRequest } from 'payload'

type WebhookArgs = {
  event: any
  payload: Payload
  req?: PayloadRequest
}

/**
 * Mark every ticket of an order as refunded so they can no longer be used.
 */
export async function voidOrderTickets(
  payload: Payload,
  orderId: number,
  req?: PayloadRequest,
) {
  const { docs } = await payload.find({
    collection: 'tickets',
    where: { order: { equals: orderId } },
    limit: 500,
    req,
  })

  for (const ticket of docs) {
    if (ticket.status === 'refunded') continue
    await payload.update({
      collection: 'tickets',
      id: ticket.id,
      data: { status: 'refunded' },
      req,
    })
  }
}

/**
 * Void tickets and flip the order to refunded. Used by the charge.refunded
 * webhook (refunds initiated inside Stripe) and the admin refund endpoint.
 */
export async function markOrderRefunded(
  payload: Payload,
  orderId: number,
  req?: PayloadRequest,
) {
  await voidOrderTickets(payload, orderId, req)
  await payload.update({
    collection: 'orders',
    id: orderId,
    data: { status: 'refunded' },
    req,
  })
}

export async function paymentIntentSucceeded({ event, payload, req }: WebhookArgs) {
  const paymentIntent = event.data.object as any
  const orderId = paymentIntent.metadata?.orderId

  if (!orderId) return

  const order = await payload
    .findByID({ collection: 'orders', id: orderId, depth: 0, req })
    .catch(() => null)

  // A duplicate or late event must never put a refunded, cancelled or already
  // paid order back into the paid state.
  if (!order || order.status !== 'pending') return

  await payload.update({
    collection: 'orders',
    id: orderId,
    data: {
      status: 'paid',
      stripePaymentIntentID: paymentIntent.id,
    },
    req,
  })
}

export async function checkoutSessionCompleted({ event, payload, req }: WebhookArgs) {
  const session = event.data.object as any
  const orderId = session.metadata?.orderId
  const galleryAccessId = session.metadata?.galleryAccessId

  // Delayed payment methods (for example bank debits) complete the session
  // before the money arrives. Wait for checkout.session.async_payment_succeeded
  // instead of issuing tickets for an unpaid session.
  if (session.payment_status && session.payment_status !== 'paid') return

  if (galleryAccessId) {
    await payload.update({
      collection: 'gallery-access',
      id: galleryAccessId,
      data: {
        status: 'paid',
        stripeSessionID: session.id,
      },
      req,
    })
  } else if (orderId) {
    // Keep the PaymentIntent (not only the session ID) so refunds can be
    // issued for Checkout Session sales, from the organiser button and the
    // Stripe dashboard alike (charge.refunded matches on it too).
    const paymentIntentId =
      typeof session.payment_intent === 'string'
        ? session.payment_intent
        : session.payment_intent?.id

    await payload.update({
      collection: 'orders',
      id: orderId,
      data: {
        status: 'paid',
        stripeCheckoutSessionID: session.id,
        ...(paymentIntentId ? { stripePaymentIntentID: paymentIntentId } : {}),
      },
      req,
    })
  }
}

/**
 * Fires when a charge is (fully) refunded — covers both PaymentIntent
 * (mobile sheet) and Checkout Session (web) payments, including refunds
 * issued directly from the Stripe dashboard.
 */
export async function chargeRefunded({ event, payload, req }: WebhookArgs) {
  const charge = event.data.object as any
  const paymentIntentId = charge.payment_intent as string | undefined
  if (!paymentIntentId) return

  // charge.refunded also fires for partial refunds. Only a full refund voids
  // every ticket; a partial refund leaves the order and its tickets in place.
  const isFullRefund =
    charge.refunded === true ||
    (charge.refunded === undefined &&
      (typeof charge.amount_refunded !== 'number' ||
        typeof charge.amount !== 'number' ||
        charge.amount_refunded >= charge.amount))
  if (!isFullRefund) return

  const { docs } = await payload.find({
    collection: 'orders',
    where: { stripePaymentIntentID: { equals: paymentIntentId } },
    limit: 1,
    req,
  })

  const order = docs[0]
  if (!order) return

  await markOrderRefunded(payload, order.id, req)
}
