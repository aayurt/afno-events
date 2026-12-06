import { describe, expect, it } from 'vitest'
import { formatOrderEmailWhen } from '@/utilities/sendOrderEmails'
import {
  renderTicketPurchaseHtml,
  TicketPurchaseEmailProps,
} from '@/emails/templates/TicketPurchase'
import {
  renderOrderStatusChangeHtml,
  OrderStatusChangeEmailProps,
} from '@/emails/templates/OrderStatusChange'

describe('order email date text', () => {
  it('renders in the event timezone, with the seasonal abbreviation', () => {
    expect(
      formatOrderEmailWhen('2026-03-14T19:00:00.000Z', '2026-03-14T23:00:00.000Z', 'Europe/London'),
    ).toContain('19:00–23:00 GMT')
    expect(
      formatOrderEmailWhen('2026-05-14T18:00:00.000Z', '2026-05-14T22:00:00.000Z', 'Europe/London'),
    ).toContain('19:00–23:00 BST')
  })

  it('keeps an overseas event on the time the organiser meant', () => {
    // 13:15Z is 19:00 in Kathmandu.
    expect(
      formatOrderEmailWhen(
        '2026-03-14T13:15:00.000Z',
        '2026-03-14T17:15:00.000Z',
        'Asia/Kathmandu',
      ),
    ).toContain('19:00')
  })

  it('falls back to just a start time, and to a placeholder when there is no date', () => {
    expect(formatOrderEmailWhen('2026-03-14T19:00:00.000Z', null, 'Europe/London')).toContain(
      '19:00',
    )
    expect(formatOrderEmailWhen(null, null, 'Europe/London')).toBe('Date to be confirmed')
  })
})

const props: TicketPurchaseEmailProps = {
  orderId: 1234,
  buyerName: 'Sita Rai',
  eventTitle: 'Dashain Dhamaka',
  eventDateText: 'Saturday 14 March 2026 · 19:00–23:00 GMT',
  eventVenue: 'Test Hall, Aldershot',
  totalAmount: 45,
  items: [{ ticketType: 'Early Bird', quantity: 2, price: 15 }],
  ticketsViewUrl: 'https://afnoevents.co.uk/app/tickets',
}

describe('ticket email copies', () => {
  const buyer = renderTicketPurchaseHtml({ ...props, recipient: 'buyer' })
  const organiser = renderTicketPurchaseHtml({
    ...props,
    recipient: 'organiser',
    organiserName: 'Himalayan Events CIC',
    ticketsViewUrl: 'https://afnoevents.co.uk/organiser/events/7/attendees',
  })

  it('tells the buyer their passes are ready', () => {
    expect(buyer).toMatch(/going to Dashain Dhamaka/)
    expect(buyer).toContain('View My Digital QR Passes')
    expect(buyer).toContain('https://afnoevents.co.uk/app/tickets')
    expect(buyer).not.toContain('NEW SALE')
  })

  it('tells the organisation about the sale instead', () => {
    expect(organiser).toContain('NEW SALE')
    expect(organiser).toContain('Sita Rai booked Dashain Dhamaka')
    expect(organiser).toContain('View the guest list')
    expect(organiser).toContain('https://afnoevents.co.uk/organiser/events/7/attendees')
    expect(organiser).not.toMatch(/going to/)
  })

  it('both copies carry the money, the venue and the order number', () => {
    for (const html of [buyer, organiser]) {
      expect(html).toContain('£45.00')
      expect(html).toContain('Test Hall, Aldershot')
      expect(html).toContain('ORDER #1234')
      expect(html).toContain('Early Bird')
    }
  })
})

describe('refund and cancellation notices', () => {
  const base: OrderStatusChangeEmailProps = {
    orderId: 1234,
    kind: 'refunded',
    buyerName: 'Sita Rai',
    organiserName: 'Himalayan Events CIC',
    eventTitle: 'Dashain Dhamaka',
    eventDateText: 'Saturday 14 March 2026 · 19:00–23:00 GMT',
    eventVenue: 'Test Hall, Aldershot',
    totalAmount: 45,
    items: [{ ticketType: 'Early Bird', quantity: 2, price: 15 }],
    actionUrl: 'https://afnoevents.co.uk/app/tickets',
  }

  it('tells the buyer their money is coming back, with the amount', () => {
    const html = renderOrderStatusChangeHtml({ ...base, recipient: 'buyer' })
    expect(html).toContain('REFUND ISSUED')
    expect(html).toContain('Your refund is on its way')
    expect(html).toContain('£45.00')
    expect(html).toContain('5–10 working days')
    expect(html).toContain('no longer valid')
    expect(html).toContain('https://afnoevents.co.uk/app/tickets')
  })

  it('tells the organisation what was refunded and that the pass is void', () => {
    const html = renderOrderStatusChangeHtml({
      ...base,
      recipient: 'organiser',
      actionUrl: 'https://afnoevents.co.uk/organiser/events/7/attendees',
    })
    expect(html).toContain('Refund issued — Sita Rai')
    expect(html).toContain('Total refunded')
    expect(html).toContain('refused at the door')
    expect(html).toContain('https://afnoevents.co.uk/organiser/events/7/attendees')
    expect(html).toContain('View the guest list')
  })

  it('cancellation copy does not claim anyone is going', () => {
    const buyer = renderOrderStatusChangeHtml({ ...base, kind: 'cancelled', recipient: 'buyer' })
    const organiser = renderOrderStatusChangeHtml({
      ...base,
      kind: 'cancelled',
      recipient: 'organiser',
    })

    expect(buyer).toContain('Your order was cancelled')
    expect(organiser).toContain('Order cancelled — Sita Rai')
    for (const html of [buyer, organiser]) {
      expect(html).toContain('ORDER CANCELLED')
      expect(html).not.toContain('REFUND ISSUED')
      expect(html).not.toMatch(/going to/)
    }
  })

  it('keeps both kinds honest about the order contents', () => {
    for (const kind of ['refunded', 'cancelled'] as const) {
      const html = renderOrderStatusChangeHtml({ ...base, kind })
      expect(html).toContain('Dashain Dhamaka')
      expect(html).toContain('Test Hall, Aldershot')
      expect(html).toContain('Early Bird')
      expect(html).toContain('ORDER #1234')
    }
  })
})
