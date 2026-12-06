import { Resend } from 'resend'
import { renderTicketPurchaseHtml, TicketPurchaseEmailProps } from './templates/TicketPurchase'

/**
 * Ticket purchase email ("your passes are ready").
 *
 * Deliberately separate from `src/emails/index.ts`: that barrel imports the
 * newsletter unsubscribe route, which pulls in the Payload config at import
 * time. Keeping this module dependency-light means the Orders collection can
 * email buyers from its afterChange hook without booting the whole config.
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

export async function sendTicketPurchaseEmail(to: string, props: TicketPurchaseEmailProps) {
  return await getResend().emails.send({
    from: EMAIL_SENDER_TICKETS,
    to: [to],
    subject:
      props.recipient === 'organiser'
        ? `Sale: ${props.eventTitle} — ${props.items
            .map((item) => `${item.quantity} × ${item.ticketType}`)
            .join(', ')} (Order #${props.orderId})`
        : `Your Tickets: ${props.eventTitle} (Order #${props.orderId})`,
    html: renderTicketPurchaseHtml(props),
  })
}
