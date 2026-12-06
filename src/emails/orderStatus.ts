import { Resend } from 'resend'
import {
  renderOrderStatusChangeHtml,
  OrderStatusChangeEmailProps,
} from './templates/OrderStatusChange'

/**
 * Refund and cancellation notices.
 *
 * Separate from `src/emails/index.ts` for the same reason as
 * ./ticketPurchase: the Orders collection imports this, and the barrel drags in
 * the Payload config via the newsletter route.
 */

export const EMAIL_SENDER_TICKETS = 'Afno Events <tickets@afnoevents.co.uk>'

let resendInstance: Resend | null = null

function getResend(): Resend {
  if (!resendInstance) {
    const key = process.env.RESEND_API_KEY || ''
    if (!key) {
      console.warn('⚠️ RESEND_API_KEY is not set in environment variables.')
    }
    resendInstance = new Resend(key)
  }
  return resendInstance
}

export async function sendOrderStatusChangeEmail(to: string, props: OrderStatusChangeEmailProps) {
  const isRefund = props.kind === 'refunded'
  const isOrganiser = props.recipient === 'organiser'
  const who = isOrganiser ? 'Organisation' : 'Attendee'

  return await getResend().emails.send({
    from: EMAIL_SENDER_TICKETS,
    to: [to],
    subject: isRefund
      ? `Refund issued: ${props.eventTitle} (Order #${props.orderId}) — ${who} notice`
      : `Order cancelled: ${props.eventTitle} (Order #${props.orderId}) — ${who} notice`,
    html: renderOrderStatusChangeHtml(props),
  })
}
