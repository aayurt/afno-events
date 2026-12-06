import { describe, expect, it } from 'vitest'
import { formatOrderEmailWhen } from '@/utilities/sendOrderEmails'
import {
  renderTicketPurchaseHtml,
  TicketPurchaseEmailProps,
} from '@/emails/templates/TicketPurchase'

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
