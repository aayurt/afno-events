/**
 * Structured data (schema.org Event) for event detail pages.
 *
 * Google reads this to show date, venue, price and ticket status in search
 * results. Only facts we actually store go in: no invented prices or ratings.
 */
import { getServerSideURL } from './getURL'
import { getCardImageUrl } from './getCardImageUrl'
import { stripHtml } from './sanitizeHtml'

type JsonLd = Record<string, unknown>

const absolute = (path?: string | null): string | undefined => {
  if (!path) return undefined
  if (/^https?:\/\//i.test(path)) return path
  return `${getServerSideURL()}${path.startsWith('/') ? '' : '/'}${path}`
}

export function buildEventJsonLd({
  event,
  canonicalUrl,
}: {
  event: any
  canonicalUrl: string
}): JsonLd {
  const e = event || {}
  const pricing = e.pricing || {}
  const tiers: any[] = Array.isArray(pricing.ticketTypes) ? pricing.ticketTypes : []
  const prices = tiers
    .map((tier) => Number(tier?.price))
    .filter((price) => Number.isFinite(price) && price >= 0)

  const cover = absolute(getCardImageUrl(e.coverImage))
  const start = e.startDatetime ? new Date(e.startDatetime) : null
  const end = e.endDatetime ? new Date(e.endDatetime) : null
  const tenant = e.tenant && typeof e.tenant === 'object' ? e.tenant : null
  const venue = e.location?.location || e.location?.mapLocation || null
  const isExternal = pricing.type === 'external' || Boolean(pricing.paymentExternalLink)

  const location: JsonLd | undefined = venue
    ? {
        '@type': 'Place',
        name: venue,
        address: {
          '@type': 'PostalAddress',
          streetAddress: venue,
          addressCountry: 'GB',
        },
        ...(e.location?.latitude != null && e.location?.longitude != null
          ? {
              geo: {
                '@type': 'GeoCoordinates',
                latitude: e.location.latitude,
                longitude: e.location.longitude,
              },
            }
          : {}),
      }
    : undefined

  // Do not promise InStock when tickets are paused, external or the event is
  // over: a wrong offer in search results misleads buyers.
  const isPast = start ? start.getTime() < Date.now() : false
  const canSell = !isExternal && e.isBookable !== false && !isPast

  let offers: JsonLd | undefined
  if (canSell && pricing.type === 'free') {
    offers = {
      '@type': 'Offer',
      price: 0,
      priceCurrency: 'GBP',
      availability: 'https://schema.org/InStock',
      url: canonicalUrl,
    }
  } else if (canSell && prices.length > 0) {
    const min = Math.min(...prices)
    const max = Math.max(...prices)
    offers = {
      '@type': 'AggregateOffer',
      lowPrice: min,
      highPrice: max,
      offerCount: tiers.length,
      priceCurrency: 'GBP',
      availability: 'https://schema.org/InStock',
      url: canonicalUrl,
    }
  }

  const jsonLd: JsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: e.title,
    description: stripHtml(e.description || '') || undefined,
    url: canonicalUrl,
    startDate: start && !Number.isNaN(start.getTime()) ? start.toISOString() : undefined,
    endDate: end && !Number.isNaN(end.getTime()) ? end.toISOString() : undefined,
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    image: cover ? [cover] : undefined,
    isAccessibleForFree: pricing.type === 'free' ? true : undefined,
    location,
    organizer: tenant?.name
      ? {
          '@type': 'Organization',
          name: tenant.name,
          ...(tenant.slug
            ? { url: `${getServerSideURL()}/app/organisers/${tenant.slug}` }
            : {}),
        }
      : undefined,
    offers,
  }

  return jsonLd
}

/** JSON for a <script> tag — escape "<" so text cannot close the tag early. */
export const serializeJsonLd = (jsonLd: JsonLd): string =>
  JSON.stringify(jsonLd).replace(/</g, '\\u003c')
