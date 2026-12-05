import { describe, expect, it, beforeAll, afterAll } from 'vitest'
import { buildConfig, getPayload, type Payload } from 'payload'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import fs from 'node:fs'
import path from 'node:path'
import { Orders } from '../../src/collections/Orders/index'
import { Tickets } from '../../src/collections/Tickets/index'
import { paymentIntentSucceeded } from '../../src/utilities/stripeWebhooks'

/**
 * Stripe payment tests that drive the real Stripe **test-mode** API with the
 * standard Stripe test cards:
 *
 *   4242 4242 4242 4242  -> succeeds
 *   4000 0000 0000 0002  -> is declined
 *
 * These hit the network, so they only run when a test-mode secret key is
 * available (STRIPE_SECRET_KEY in the environment or `.env`). Set
 * `SKIP_STRIPE_NETWORK=1` to force them off. Run explicitly with:
 *
 *   pnpm test:stripe
 */

const readSecretFromDotEnv = (): string => {
  if (process.env.STRIPE_SECRET_KEY) return process.env.STRIPE_SECRET_KEY
  try {
    const envFile = fs.readFileSync(path.resolve(process.cwd(), '.env'), 'utf8')
    const match = envFile.match(/^STRIPE_SECRET_KEY="?([^"\n]*)"?/m)
    return match?.[1] ?? ''
  } catch {
    return ''
  }
}

const STRIPE_KEY = readSecretFromDotEnv()
const canRun = Boolean(STRIPE_KEY.startsWith('sk_test_')) && process.env.SKIP_STRIPE_NETWORK !== '1'

const STRIPE_API = 'https://api.stripe.com/v1'

const stripeRequest = async (pathname: string, params: Record<string, string | number>) => {
  const body = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) body.append(key, String(value))

  const response = await fetch(`${STRIPE_API}${pathname}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${STRIPE_KEY}`,
      'content-type': 'application/x-www-form-urlencoded',
    },
    body,
  })
  return { status: response.status, json: (await response.json()) as any }
}

// A per-run database file: a shared in-memory database would collide with the
// other suites that push the same schema in the same vitest process.
const DB_FILE = path.join(
  process.env.TMPDIR || '/tmp',
  `afno-stripe-cards-${process.pid}-${Date.now()}.db`,
)

const testConfig = buildConfig({
  secret: 'test-secret',
  db: sqliteAdapter({ client: { url: `file:${DB_FILE}` } }),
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
  for (const suffix of ['', '-wal', '-shm']) {
    fs.rmSync(`${DB_FILE}${suffix}`, { force: true })
  }
})

const createPendingOrder = async (totalAmount: number, items: any[]) => {
  const buyer = await payload.create({
    collection: 'users',
    data: {
      email: `stripe-buyer-${Date.now()}-${Math.random()}@test.com`,
      password: 'test1234',
    } as any,
  })

  return payload.create({
    collection: 'orders',
    data: { buyer: buyer.id, totalAmount, status: 'pending', items },
  })
}

describe.skipIf(!canRun)('Stripe test cards (live test-mode API)', () => {
  it(
    'settles a £15 order paid with 4242 4242 4242 4242 and issues the ticket',
    async () => {
      const order = await createPendingOrder(15, [
        { ticketType: 'General Admission', quantity: 1, price: 15 },
      ])

      const { status, json: intent } = await stripeRequest('/payment_intents', {
        amount: 1500,
        currency: 'gbp',
        'payment_method': 'pm_card_visa', // 4242 4242 4242 4242
        confirm: 'true',
        'automatic_payment_methods[enabled]': 'true',
        'automatic_payment_methods[allow_redirects]': 'never',
        'metadata[orderId]': String(order.id),
      })

      expect(status).toBe(200)
      expect(intent.status).toBe('succeeded')
      expect(intent.amount).toBe(1500)
      expect(intent.currency).toBe('gbp')
      expect(intent.metadata.orderId).toBe(String(order.id))

      // Same handler Payload runs when Stripe delivers the webhook.
      await paymentIntentSucceeded({
        event: { type: 'payment_intent.succeeded', data: { object: intent } },
        payload,
      })

      const paid = await payload.findByID({ collection: 'orders', id: order.id, depth: 1 })
      expect(paid.status).toBe('paid')
      expect(paid.stripePaymentIntentID).toBe(intent.id)

      const tickets = (paid.tickets as any[] | undefined) || []
      expect(tickets).toHaveLength(1)
      expect(tickets[0].status).toBe('unused')

      // Keep the shared test account tidy.
      await stripeRequest(`/payment_intents/${intent.id}/refund`, {})
    },
    60_000,
  )

  it(
    'rejects 4000 0000 0000 0002 and leaves the order pending',
    async () => {
      const order = await createPendingOrder(15, [
        { ticketType: 'General Admission', quantity: 1, price: 15 },
      ])

      const { status, json } = await stripeRequest('/payment_intents', {
        amount: 1500,
        currency: 'gbp',
        'payment_method': 'pm_card_visa_chargeDeclined', // 4000 0000 0000 0002
        confirm: 'true',
        'automatic_payment_methods[enabled]': 'true',
        'automatic_payment_methods[allow_redirects]': 'never',
        'metadata[orderId]': String(order.id),
      })

      expect(status).toBe(402)
      expect(json.error?.code).toBe('card_declined')
      expect(json.error?.decline_code).toBe('generic_decline')

      // A declined payment must never touch the order or mint tickets.
      const stillPending = await payload.findByID({
        collection: 'orders',
        id: order.id,
        depth: 1,
      })
      expect(stillPending.status).toBe('pending')
      expect(stillPending.stripePaymentIntentID ?? null).toBeNull()
      expect((stillPending.tickets as any[] | undefined) || []).toHaveLength(0)
    },
    60_000,
  )
})

describe.skipIf(canRun)('Stripe test cards (skipped)', () => {
  it('needs a test-mode STRIPE_SECRET_KEY', () => {
    expect(canRun).toBe(false)
  })
})
