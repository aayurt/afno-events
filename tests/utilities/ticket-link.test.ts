import { describe, expect, it } from 'vitest'
import { parseTicketLink, ticketLinkHost } from '@/utilities/ticketLink'
import { eventPriceLabel, isExternalPricing } from '@/utilities/pricing'

describe('ticket link parsing', () => {
  it('accepts a full https link', () => {
    expect(parseTicketLink('https://www.eventbrite.co.uk/e/dashain-123')).toEqual({
      ok: true,
      url: 'https://www.eventbrite.co.uk/e/dashain-123',
    })
  })

  it('repairs a pasted link with no scheme', () => {
    const result = parseTicketLink('eventbrite.co.uk/e/dashain-123')
    expect(result).toEqual({ ok: true, url: 'https://eventbrite.co.uk/e/dashain-123' })
  })

  it('refuses javascript: links — this value lands in a public anchor', () => {
    expect(parseTicketLink('javascript:alert(1)')).toEqual({
      ok: false,
      error: 'The ticket link must start with http:// or https://.',
    })
  })

  it('refuses an empty link', () => {
    expect(parseTicketLink('   ')).toEqual({
      ok: false,
      error: 'Add the link where people buy tickets.',
    })
  })

  it('refuses something that is not a web address', () => {
    expect(parseTicketLink('call me').ok).toBe(false)
  })

  it('shows a readable host for the "sold by" copy', () => {
    expect(ticketLinkHost('https://www.eventbrite.co.uk/e/x')).toBe('eventbrite.co.uk')
    expect(ticketLinkHost(null)).toBe('')
  })
})

describe('external pricing', () => {
  it('treats the new type as external pricing', () => {
    expect(isExternalPricing({ type: 'external' })).toBe(true)
    expect(isExternalPricing({ type: 'paid' })).toBe(false)
  })

  it('treats a legacy event that only has the link as external', () => {
    expect(isExternalPricing({ type: 'free', paymentExternalLink: 'https://x.com' })).toBe(true)
  })

  it('labels external events with the organiser supplied price', () => {
    expect(eventPriceLabel({ type: 'external', priceRange: 'From £15' })).toBe('From £15')
    expect(eventPriceLabel({ type: 'external', priceRange: '' })).toBe('Tickets available')
  })

  it('keeps the existing labels for free and paid', () => {
    expect(eventPriceLabel({ type: 'free' })).toBe('Free')
    expect(eventPriceLabel({ type: 'paid', ticketTypes: [{ price: 15 }, { price: 30 }] })).toBe(
      'From £15',
    )
  })
})
