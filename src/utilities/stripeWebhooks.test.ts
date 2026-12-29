import { describe, expect, it, beforeAll, afterAll } from 'vitest'
import { buildConfig, getPayload, type Payload } from 'payload'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { Orders } from '../collections/Orders/index'
import { Tickets } from '../collections/Tickets/index'
import {
  paymentIntentSucceeded,
  checkoutSessionCompleted,
  chargeRefunded,
} from './stripeWebhooks'

// A minimal real Payload instance on in-memory SQLite so the Orders
// afterChange hook (which generates tickets) runs for real.
const testConfig = buildConfig({
  secret: 'test-secret',
  db: sqliteAdapter({
    client: { url: 'file::memory:?cache=shared' },
  }),
  collections: [
    {
      slug: 'users',
      auth: true,
      fields: [{ name: 'name', type: 'text' }],
    },
    {
      slug: 'events',
      fields: [
        { name: 'title', type: 'text' },
        { name: 'startDatetime', type: 'date' },
        { name: 'endDatetime', type: 'date' },
      ],
    },
    Orders,
    Tickets,
  ],
})

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config: testConfig })
})

afterAll(async () => {
  await payload.destroy()
})

async function createPendingOrder(totalAmount: number, items: any[]) {
  const user = await payload.create({
    collection: 'users',
    data: {
      email: `buyer-${Date.now()}-${Math.random()}@test.com`,
      password: 'test1234',
      name: 'Test Buyer',
    } as any,
  })

  const order = await payload.create({
    collection: 'orders',
    data: {
      buyer: user.id,
      totalAmount,
      status: 'pending',
      items,
    },
  })
  return order
}

describe('Stripe webhook handlers', () => {
  it('generates tickets ONLY after an order is marked paid', async () => {
    const order = await createPendingOrder(50, [
      { ticketType: 'General', quantity: 2, price: 25 },
      { ticketType: 'VIP', quantity: 1, price: 0 },
    ])

    // While pending: no tickets may exist yet.
    const pending = await payload.findByID({ collection: 'orders', id: order.id })
    expect(pending.status).toBe('pending')
    expect((pending.tickets as any[] | undefined) || []).toHaveLength(0)

    // Simulate Stripe firing payment_intent.succeeded for this order.
    await paymentIntentSucceeded({
      event: {
        type: 'payment_intent.succeeded',
        data: {
          object: { id: 'pi_test_123', metadata: { orderId: String(order.id) } },
        },
      },
      payload,
    })

    const paid = await payload.findByID({
      collection: 'orders',
      id: order.id,
      depth: 1,
    })
    expect(paid.status).toBe('paid')
    expect(paid.stripePaymentIntentID).toBe('pi_test_123')

    // One ticket per item quantity (2 + 1 = 3).
    const tickets = (paid.tickets as any[] | undefined) || []
    expect(tickets).toHaveLength(3)
    for (const ticket of tickets) {
      expect(ticket.status).toBe('unused')
    }
  })

  it('marks the order paid via checkout.session.completed (web Checkout Session)', async () => {
    const order = await createPendingOrder(10, [
      { ticketType: 'GA', quantity: 1, price: 10 },
    ])

    await checkoutSessionCompleted({
      event: {
        type: 'checkout.session.completed',
        data: {
          object: {
            id: 'cs_test_123',
            payment_intent: 'pi_test_checkout',
            metadata: { orderId: String(order.id) },
          },
        },
      },
      payload,
    })

    const paid = await payload.findByID({
      collection: 'orders',
      id: order.id,
      depth: 1,
    })
    expect(paid.status).toBe('paid')
    expect(paid.stripeCheckoutSessionID).toBe('cs_test_123')
    // PaymentIntent must be stored or organiser/dashboard refunds fail.
    expect(paid.stripePaymentIntentID).toBe('pi_test_checkout')
    expect((paid.tickets as any[] | undefined) || []).toHaveLength(1)

    // Webhook tickets must carry the buyer's name and email, not "Guest".
    const buyer = order.buyer as any
    for (const ticket of paid.tickets as any[]) {
      expect(ticket.attendeeName).toBe('Test Buyer')
      expect(ticket.attendeeEmail).toBe(buyer.email)
    }
  })

  it('stores an expanded payment_intent object from the Checkout Session', async () => {
    const order = await createPendingOrder(10, [
      { ticketType: 'GA', quantity: 1, price: 10 },
    ])

    await checkoutSessionCompleted({
      event: {
        type: 'checkout.session.completed',
        data: {
          object: {
            id: 'cs_test_expanded',
            payment_intent: { id: 'pi_test_expanded', object: 'payment_intent' },
            metadata: { orderId: String(order.id) },
          },
        },
      },
      payload,
    })

    const paid = await payload.findByID({ collection: 'orders', id: order.id, depth: 1 })
    expect(paid.stripePaymentIntentID).toBe('pi_test_expanded')
  })

  it('does not double-generate tickets when the webhook fires twice', async () => {
    const order = await createPendingOrder(20, [
      { ticketType: 'GA', quantity: 1, price: 20 },
    ])

    for (let i = 0; i < 2; i++) {
      await paymentIntentSucceeded({
        event: {
          type: 'payment_intent.succeeded',
          data: {
            object: { id: 'pi_test_456', metadata: { orderId: String(order.id) } },
          },
        },
        payload,
      })
    }

    const paid = await payload.findByID({
      collection: 'orders',
      id: order.id,
      depth: 1,
    })
    expect(paid.status).toBe('paid')
    expect((paid.tickets as any[] | undefined) || []).toHaveLength(1)
  })

  it('refunds a web Checkout order through charge.refunded', async () => {
    const order = await createPendingOrder(15, [
      { ticketType: 'GA', quantity: 1, price: 15 },
    ])

    await checkoutSessionCompleted({
      event: {
        type: 'checkout.session.completed',
        data: {
          object: {
            id: 'cs_test_refund',
            payment_intent: 'pi_test_web_refund',
            metadata: { orderId: String(order.id) },
          },
        },
      },
      payload,
    })

    await chargeRefunded({
      event: {
        type: 'charge.refunded',
        data: { object: { id: 'ch_test_web', payment_intent: 'pi_test_web_refund' } },
      },
      payload,
    })

    const refunded = await payload.findByID({ collection: 'orders', id: order.id })
    expect(refunded.status).toBe('refunded')
  })

  it('voids tickets and marks the order refunded via charge.refunded', async () => {
    const order = await createPendingOrder(30, [
      { ticketType: 'General', quantity: 2, price: 15 },
    ])

    await paymentIntentSucceeded({
      event: {
        type: 'payment_intent.succeeded',
        data: {
          object: { id: 'pi_test_789', metadata: { orderId: String(order.id) } },
        },
      },
      payload,
    })

    await chargeRefunded({
      event: {
        type: 'charge.refunded',
        data: {
          object: { id: 'ch_test_789', payment_intent: 'pi_test_789' },
        },
      },
      payload,
    })

    const refunded = await payload.findByID({
      collection: 'orders',
      id: order.id,
      depth: 1,
    })
    expect(refunded.status).toBe('refunded')

    const { docs } = await payload.find({
      collection: 'tickets',
      where: { order: { equals: order.id } },
      limit: 100,
    })
    expect(docs).toHaveLength(2)
    for (const ticket of docs) {
      expect(ticket.status).toBe('refunded')
    }
  })

  it('keeps the order and tickets when charge.refunded is only a partial refund', async () => {
    const order = await createPendingOrder(30, [
      { ticketType: 'General', quantity: 2, price: 15 },
    ])

    await paymentIntentSucceeded({
      event: {
        type: 'payment_intent.succeeded',
        data: {
          object: { id: 'pi_test_partial', metadata: { orderId: String(order.id) } },
        },
      },
      payload,
    })

    await chargeRefunded({
      event: {
        type: 'charge.refunded',
        data: {
          object: {
            id: 'ch_test_partial',
            payment_intent: 'pi_test_partial',
            refunded: false,
            amount: 3000,
            amount_refunded: 1000,
          },
        },
      },
      payload,
    })

    const stillPaid = await payload.findByID({ collection: 'orders', id: order.id, depth: 1 })
    expect(stillPaid.status).toBe('paid')
    const { docs } = await payload.find({
      collection: 'tickets',
      where: { order: { equals: order.id } },
      limit: 100,
    })
    expect(docs).toHaveLength(2)
    for (const ticket of docs) {
      expect(ticket.status).toBe('unused')
    }
  })

  it('does not re-mark a refunded order as paid when a late event arrives', async () => {
    const order = await createPendingOrder(12, [
      { ticketType: 'GA', quantity: 1, price: 12 },
    ])

    await paymentIntentSucceeded({
      event: {
        type: 'payment_intent.succeeded',
        data: {
          object: { id: 'pi_test_late', metadata: { orderId: String(order.id) } },
        },
      },
      payload,
    })
    await chargeRefunded({
      event: {
        type: 'charge.refunded',
        data: { object: { id: 'ch_test_late', payment_intent: 'pi_test_late', refunded: true } },
      },
      payload,
    })

    await paymentIntentSucceeded({
      event: {
        type: 'payment_intent.succeeded',
        data: {
          object: { id: 'pi_test_late', metadata: { orderId: String(order.id) } },
        },
      },
      payload,
    })

    const refunded = await payload.findByID({ collection: 'orders', id: order.id })
    expect(refunded.status).toBe('refunded')
  })

  it('waits for async_payment_succeeded when a Checkout Session is still unpaid', async () => {
    const order = await createPendingOrder(10, [
      { ticketType: 'GA', quantity: 1, price: 10 },
    ])

    await checkoutSessionCompleted({
      event: {
        type: 'checkout.session.completed',
        data: {
          object: {
            id: 'cs_test_unpaid',
            payment_intent: 'pi_test_unpaid',
            payment_status: 'unpaid',
            metadata: { orderId: String(order.id) },
          },
        },
      },
      payload,
    })

    const pending = await payload.findByID({ collection: 'orders', id: order.id, depth: 1 })
    expect(pending.status).toBe('pending')
    expect(((pending.tickets as any[] | undefined) || [])).toHaveLength(0)

    await checkoutSessionCompleted({
      event: {
        type: 'checkout.session.async_payment_succeeded',
        data: {
          object: {
            id: 'cs_test_unpaid',
            payment_intent: 'pi_test_unpaid',
            payment_status: 'paid',
            metadata: { orderId: String(order.id) },
          },
        },
      },
      payload,
    })

    const paid = await payload.findByID({ collection: 'orders', id: order.id, depth: 1 })
    expect(paid.status).toBe('paid')
    expect(((paid.tickets as any[] | undefined) || [])).toHaveLength(1)
  })

  it('ignores charge.refunded when no order matches the payment intent', async () => {
    // No order references pi_unknown, so this must not throw or change anything.
    await expect(
      chargeRefunded({
        event: {
          type: 'charge.refunded',
          data: { object: { id: 'ch_unknown', payment_intent: 'pi_unknown' } },
        },
        payload,
      }),
    ).resolves.toBeUndefined()
  })
})
