/**
 * Authoritative ticket pricing.
 *
 * The client only tells us *which* ticket type and quantity it wants. The
 * price and order total must always come from the event's ticket tiers, or a
 * tampered API request could buy paid tickets for £0 (or any amount it likes).
 */

export type PricingTier = {
  name?: string | null
  price?: number | null
}

export type PricedOrderItemInput = {
  ticketType?: string | null
  quantity?: number | null
  price?: number | null
}

export type PricedOrderItem = {
  ticketType: string
  quantity: number
  price: number
}

export type PricedOrder = {
  items: PricedOrderItem[]
  totalAmount: number
}

export function priceOrderItems(
  tiers: PricingTier[],
  items: PricedOrderItemInput[],
): PricedOrder {
  const byName = new Map<string, PricingTier>()
  for (const tier of tiers || []) {
    if (tier?.name) byName.set(tier.name, tier)
  }

  let total = 0
  const pricedItems: PricedOrderItem[] = []

  for (const item of items || []) {
    const name = item?.ticketType
    const tier = name ? byName.get(name) : undefined
    if (!tier) {
      throw new Error(`Ticket type "${name ?? ''}" is not available for this event.`)
    }

    const quantity = Number(item?.quantity)
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new Error('Each order item must have a whole, positive quantity.')
    }

    const price = Number(tier.price)
    if (!Number.isFinite(price) || price < 0) {
      throw new Error(`Ticket type "${name}" does not have a valid price.`)
    }

    total += quantity * price
    pricedItems.push({ ticketType: name as string, quantity, price })
  }

  return {
    items: pricedItems,
    // Money in whole pence/nearest cent — avoids 0.1 + 0.2 style drift.
    totalAmount: Math.round((total + Number.EPSILON) * 100) / 100,
  }
}
