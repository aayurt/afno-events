import { getServerSideURL } from '@/utilities/getURL'
import { getCardImageUrl } from '@/utilities/getCardImageUrl'
import { sendTicketPurchaseEmail } from '@/emails/ticketPurchase'
import { formatEventDateLong, formatEventTime } from '@/utilities/formatEventDate'
import type { TicketPurchaseEmailProps } from '@/emails/templates/TicketPurchase'

/**
 * Confirmation mail for a completed order: one copy to the buyer with their
 * passes, one to the organisation so a sale is never missed.
 *
 * Called from the Orders afterChange hook, which runs for free and Stripe-paid
 * orders alike. Every lookup and every send is best-effort — a mail failure must
 * never fail the purchase.
 */

const money = (value: unknown) => Number(value) || 0

/**
 * "Saturday 14 March 2026 · 19:00–23:00 GMT" — rendered in the event's own
 * timezone (same helper the event page uses), so an attendee abroad sees the
 * door time the organiser actually meant.
 */
export const formatOrderEmailWhen = (
  start: unknown,
  end: unknown,
  timeZone?: string | null,
): string => {
  const startIso = start ? String(start) : ''
  if (!startIso || Number.isNaN(new Date(startIso).getTime())) return 'Date to be confirmed'

  const day = formatEventDateLong(startIso, timeZone)
  const startTime = formatEventTime(startIso, timeZone, { withAbbr: true })
  const endTime = end ? formatEventTime(String(end), timeZone) : ''
  const window = endTime
    ? `${startTime.split(' ')[0]}–${endTime} ${startTime.split(' ')[1] ?? ''}`.trim()
    : startTime

  return `${day} · ${window}`
}

const absoluteUrl = (url: string | null): string | undefined => {
  if (!url) return undefined
  if (/^https?:\/\//i.test(url)) return url
  return `${getServerSideURL()}${url.startsWith('/') ? '' : '/'}${url}`
}

export async function sendOrderEmails(payload: any, order: any): Promise<void> {
  const orderId = order?.id
  if (!orderId) return

  const buyerId = order?.buyer
  const buyer =
    buyerId && typeof buyerId === 'object'
      ? buyerId
      : await payload
          .findByID({ collection: 'users', id: buyerId, depth: 0, overrideAccess: true })
          .catch(() => null)

  const eventId = order?.event
  const event =
    eventId && typeof eventId === 'object' && eventId?.title
      ? eventId
      : await payload
          .findByID({ collection: 'events', id: eventId, depth: 2, overrideAccess: true })
          .catch(() => null)

  if (!event) return

  const tenantRef = (event as any)?.tenant
  const tenant =
    tenantRef && typeof tenantRef === 'object'
      ? tenantRef
      : await payload
          .findByID({
            collection: 'tenants',
            id: tenantRef ?? (order as any)?.tenant,
            depth: 0,
            overrideAccess: true,
          })
          .catch(() => null)

  const items = (Array.isArray(order?.items) ? order.items : []).map((item: any) => ({
    ticketType: String(item?.ticketType ?? 'Ticket'),
    quantity: Number(item?.quantity) || 1,
    price: money(item?.price),
  }))

  const buyerName = String((buyer as any)?.name || '').trim() || 'there'
  const venue =
    String((event as any)?.location?.location || '').trim() ||
    String((event as any)?.location?.mapLocation || '').trim() ||
    'Venue to be confirmed'

  const base: TicketPurchaseEmailProps = {
    orderId,
    buyerName,
    eventTitle: String((event as any)?.title || 'your event'),
    eventDateText: formatOrderEmailWhen(
      (event as any)?.startDatetime,
      (event as any)?.endDatetime,
      (event as any)?.timezone || 'Europe/London',
    ),
    eventVenue: venue,
    totalAmount: money(order?.totalAmount),
    items,
    ticketsViewUrl: `${getServerSideURL()}/app/tickets`,
    coverImageUrl: absoluteUrl(getCardImageUrl((event as any)?.coverImage)),
  }

  const buyerEmail = String((buyer as any)?.email || '').trim()
  if (buyerEmail) {
    await sendTicketPurchaseEmail(buyerEmail, { ...base, recipient: 'buyer' }).catch(() => {})
  }

  const organiserEmail = String((tenant as any)?.contactInfo?.email || '').trim()
  if (organiserEmail && organiserEmail.toLowerCase() !== buyerEmail.toLowerCase()) {
    await sendTicketPurchaseEmail(organiserEmail, {
      ...base,
      recipient: 'organiser',
      organiserName: String((tenant as any)?.name || 'there').trim(),
      ticketsViewUrl: `${getServerSideURL()}/organiser/events/${(event as any)?.id}/attendees`,
    }).catch(() => {})
  }
}
