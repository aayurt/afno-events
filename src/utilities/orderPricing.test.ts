import { describe, expect, it } from 'vitest'
import { priceOrderItems } from './orderPricing'

const tiers = [
  { name: 'GA', price: 10 },
  { name: 'VIP', price: 25.5 },
  { name: 'Free', price: 0 },
]

describe('priceOrderItems', () => {
  it('ignores the client price and uses the tier price', () => {
    const result = priceOrderItems(tiers, [
      { ticketType: 'GA', quantity: 2, price: 0 },
      { ticketType: 'VIP', quantity: 1, price: 0 },
    ])
    expect(result.totalAmount).toBe(45.5)
    expect(result.items).toEqual([
      { ticketType: 'GA', quantity: 2, price: 10 },
      { ticketType: 'VIP', quantity: 1, price: 25.5 },
    ])
  })

  it('allows free tiers and totals zero', () => {
    const result = priceOrderItems(tiers, [{ ticketType: 'Free', quantity: 3, price: 100 }])
    expect(result.totalAmount).toBe(0)
  })

  it('rejects unknown ticket types', () => {
    expect(() =>
      priceOrderItems(tiers, [{ ticketType: 'Backstage', quantity: 1, price: 0 }]),
    ).toThrow(/not available/i)
  })

  it('rejects non-positive or fractional quantities', () => {
    expect(() => priceOrderItems(tiers, [{ ticketType: 'GA', quantity: 0, price: 10 }])).toThrow(
      /whole, positive quantity/i,
    )
    expect(() => priceOrderItems(tiers, [{ ticketType: 'GA', quantity: 1.5, price: 10 }])).toThrow(
      /whole, positive quantity/i,
    )
  })
})
