/**
 * Canonical card/display price for paid events: "From £X" based on the
 * cheapest tier, so cards read e.g. "From £5" instead of a bare number.
 * A manually entered priceRange wins — that field exists so the organiser can
 * label the event their own way ("£15 - £35", "From £15, kids free").
 */
export function displayPriceRange(
  ticketTypes: Array<{ price?: number | null }> | null | undefined,
  manualRange?: string | null,
): string {
  // The organiser's own label always beats a sentence we derive from the tiers;
  // ignoring it made the form's "Display Price Range" field a no-op on save.
  if (manualRange?.trim()) return manualRange.trim()

  const validPrices = (ticketTypes || [])
    .map((t) => Number(t?.price))
    .filter((p) => Number.isFinite(p) && p >= 0)

  if (validPrices.length > 0) {
    const min = Math.min(...validPrices)
    const formatted = Number.isInteger(min) ? String(min) : min.toFixed(2)
    return `From £${formatted}`
  }

  return 'Paid'
}

/**
 * True when the stored priceRange is only the sentence we derive from the
 * tiers — i.e. the organiser never typed a label of their own. The edit form
 * uses this to keep the "Display Price Range" input empty so a later tier
 * change still moves the price on the card.
 */
export function isDerivedPriceRange(
  storedRange: string | null | undefined,
  ticketTypes: Array<{ price?: number | null }> | null | undefined,
): boolean {
  const stored = (storedRange || '').trim()
  if (!stored) return true
  return stored === displayPriceRange(ticketTypes, null)
}

/** Shape of the pricing group as it arrives from Payload or the organiser API. */
export type EventPricing =
  | {
      type?: string | null
      priceRange?: string | null
      paymentExternalLink?: string | null
      ticketTypes?: Array<{ price?: number | null }> | null
    }
  | null
  | undefined

/**
 * Events sold through a third-party link rather than in-platform. Older records
 * only carry the link (the type came later), so either signal counts.
 */
export const isExternalPricing = (pricing: EventPricing): boolean =>
  pricing?.type === 'external' || Boolean(pricing?.paymentExternalLink)

/**
 * What a card should say about the price. Free events say "Free", paid events
 * show "From £X", and third-party events show whatever the organiser typed
 * ("From £15 on Eventbrite") because we do not know their tiers.
 */
export const eventPriceLabel = (pricing: EventPricing): string => {
  if (isExternalPricing(pricing)) {
    return pricing?.priceRange?.trim() || 'Tickets available'
  }
  if (pricing?.type === 'free') return 'Free'
  return displayPriceRange(pricing?.ticketTypes, pricing?.priceRange)
}
