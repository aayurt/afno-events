import { getServerSideURL } from '@/utilities/getURL'
import { getCardImageUrl } from '@/utilities/getCardImageUrl'
import { sendTicketPurchaseEmail } from '@/emails/ticketPurchase'
import { formatEventDateLong, formatEventTime } from '@/utilities/formatEventDate'
import type { TicketPurchaseEmailProps } from '@/emails/templates/TicketPurchase'
import { OrderStatusChangeEmailProps, OrderStatusKind } from '@/emails/templates/OrderStatusChange'
import { sendOrderStatusChangeEmail } from '@/emails/orderStatus'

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

type OrderEmailContext = {
  orderId: string | number
  buyerName: string
  buyerEmail: string
  organiserEmail: string
  organiserName: string
  eventId: unknown
  eventTitle: string
  eventDateText: string
  eventVenue: string
  totalAmount: number
  items: { ticketType: string; quantity: number; price: number }[]
  coverImageUrl?: string
}

/** Everything both order emails need, resolved once from the order document. */
async function resolveOrderEmailContext(
  payload: any,
  order: any,
): Promise<OrderEmailContext | null> {
  const orderId = order?.id
  if (!orderId) return null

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

  if (!event) return null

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

  return {
    orderId,
    buyerName: String((buyer as any)?.name || '').trim() || 'there',
    buyerEmail: String((buyer as any)?.email || '').trim(),
    organiserEmail: String((tenant as any)?.contactInfo?.email || '').trim(),
    organiserName: String((tenant as any)?.name || 'there').trim(),
    eventId: (event as any)?.id,
    eventTitle: String((event as any)?.title || 'your event'),
    eventDateText: formatOrderEmailWhen(
      (event as any)?.startDatetime,
      (event as any)?.endDatetime,
      (event as any)?.timezone || 'Europe/London',
    ),
    eventVenue:
      String((event as any)?.location?.location || '').trim() ||
      String((event as any)?.location?.mapLocation || '').trim() ||
      'Venue to be confirmed',
    totalAmount: money(order?.totalAmount),
    items: (Array.isArray(order?.items) ? order.items : []).map((item: any) => ({
      ticketType: String(item?.ticketType ?? 'Ticket'),
      quantity: Number(item?.quantity) || 1,
      price: money(item?.price),
    })),
    coverImageUrl: absoluteUrl(getCardImageUrl((event as any)?.coverImage)),
  }
}

/**
 * Confirmation mail for a completed order: one copy to the buyer with their
 * passes, one to the organisation so a sale is never missed.
 */
export async function sendOrderEmails(payload: any, order: any): Promise<void> {
  const context = await resolveOrderEmailContext(payload, order)
  if (!context) return

  const base: TicketPurchaseEmailProps = {
    orderId: context.orderId,
    buyerName: context.buyerName,
    eventTitle: context.eventTitle,
    eventDateText: context.eventDateText,
    eventVenue: context.eventVenue,
    totalAmount: context.totalAmount,
    items: context.items,
    ticketsViewUrl: `${getServerSideURL()}/app/tickets`,
    coverImageUrl: context.coverImageUrl,
  }

  if (context.buyerEmail) {
    await sendTicketPurchaseEmail(context.buyerEmail, { ...base, recipient: 'buyer' }).catch(
      () => {},
    )
  }

  if (
    context.organiserEmail &&
    context.organiserEmail.toLowerCase() !== context.buyerEmail.toLowerCase()
  ) {
    await sendTicketPurchaseEmail(context.organiserEmail, {
      ...base,
      recipient: 'organiser',
      organiserName: context.organiserName,
      ticketsViewUrl: `${getServerSideURL()}/organiser/events/${context.eventId}/attendees`,
    }).catch(() => {})
  }
}

/**
 * Refund and cancellation notices — same two audiences, different news.
 *
 * Sent whenever an order lands on `refunded` or `cancelled`, whichever route
 * got it there: the organiser refund button, a refund made inside Stripe (the
 * charge.refunded webhook), or an admin editing the order by hand.
 */
export async function sendOrderStatusEmails(
  payload: any,
  order: any,
  kind: OrderStatusKind,
): Promise<void> {
  const context = await resolveOrderEmailContext(payload, order)
  if (!context) return

  const base: OrderStatusChangeEmailProps = {
    orderId: context.orderId,
    kind,
    buyerName: context.buyerName,
    organiserName: context.organiserName,
    eventTitle: context.eventTitle,
    eventDateText: context.eventDateText,
    eventVenue: context.eventVenue,
    totalAmount: context.totalAmount,
    items: context.items,
    actionUrl: `${getServerSideURL()}/app/tickets`,
    coverImageUrl: context.coverImageUrl,
  }

  if (context.buyerEmail) {
    await sendOrderStatusChangeEmail(context.buyerEmail, { ...base, recipient: 'buyer' }).catch(
      () => {},
    )
  }

  if (
    context.organiserEmail &&
    context.organiserEmail.toLowerCase() !== context.buyerEmail.toLowerCase()
  ) {
    await sendOrderStatusChangeEmail(context.organiserEmail, {
      ...base,
      recipient: 'organiser',
      actionUrl: `${getServerSideURL()}/organiser/events/${context.eventId}/attendees`,
    }).catch(() => {})
  }
}
