import { describe, expect, it } from 'vitest'
import { displayPriceRange, eventPriceLabel, isDerivedPriceRange } from '@/utilities/pricing'

const tiers = [{ price: 15 }, { price: 35.5 }]

describe('displayPriceRange', () => {
  it('derives "From £X" from the cheapest tier when the organiser typed nothing', () => {
    expect(displayPriceRange(tiers)).toBe('From £15')
    expect(displayPriceRange([{ price: 12.5 }], '')).toBe('From £12.50')
  })

  it("keeps the organiser's own Display Price Range label instead of overwriting it", () => {
    // Regression: saving used to replace the typed label with the derived
    // sentence, so the field looked like it never updated.
    expect(displayPriceRange(tiers, '£15 - £35')).toBe('£15 - £35')
    expect(displayPriceRange(tiers, '  From £15, kids free  ')).toBe('From £15, kids free')
  })

  it('falls back to "Paid" when there is no label and no usable tier price', () => {
    expect(displayPriceRange([], null)).toBe('Paid')
    expect(displayPriceRange(null, '   ')).toBe('Paid')
  })
})

describe('isDerivedPriceRange', () => {
  it('treats the sentence we generate as not-a-label', () => {
    expect(isDerivedPriceRange('From £15', tiers)).toBe(true)
    expect(isDerivedPriceRange('', tiers)).toBe(true)
    expect(isDerivedPriceRange(null, tiers)).toBe(true)
  })

  it('treats anything the organiser typed as a real label', () => {
    expect(isDerivedPriceRange('£15 - £35', tiers)).toBe(false)
    expect(isDerivedPriceRange('From £15', [{ price: 20 }])).toBe(false)
  })
})

describe('eventPriceLabel', () => {
  it('shows the manual label on paid events once tiers exist too', () => {
    expect(eventPriceLabel({ type: 'paid', ticketTypes: tiers, priceRange: 'From £15' })).toBe(
      'From £15',
    )
  })

  it('still treats free and third-party events the way it always did', () => {
    expect(eventPriceLabel({ type: 'free', ticketTypes: [] })).toBe('Free')
    expect(eventPriceLabel({ type: 'external', priceRange: 'From £15 on Eventbrite' })).toBe(
      'From £15 on Eventbrite',
    )
    expect(eventPriceLabel({ type: 'external' })).toBe('Tickets available')
  })
})
