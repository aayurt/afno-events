import { renderEmailLayout } from '../components/EmailLayout'

export type OrderStatusKind = 'refunded' | 'cancelled'

export interface OrderStatusItem {
  ticketType: string
  quantity: number
  price: number
}

export interface OrderStatusChangeEmailProps {
  orderId: string | number
  kind: OrderStatusKind
  /** `buyer` (default) is the attendee; `organiser` is the organisation's copy. */
  recipient?: 'buyer' | 'organiser'
  buyerName: string
  organiserName?: string
  eventTitle: string
  eventDateText: string
  eventVenue: string
  totalAmount: number
  items: OrderStatusItem[]
  actionUrl: string
  coverImageUrl?: string
}

/**
 * Refund and cancellation notices.
 *
 * Same card as the booking confirmation, different voice: nothing here says
 * "you're going", because the pass no longer gets anyone in the door.
 */
const COPY = {
  refunded: {
    buyer: {
      badge: 'REFUND ISSUED',
      badgeBg: '#fef3c7',
      badgeInk: '#b45309',
      headline: 'Your refund is on its way',
      intro: (p: OrderStatusChangeEmailProps) =>
        `Hi ${p.buyerName}, we've refunded £${p.totalAmount.toFixed(2)} for ${p.eventTitle}.`,
      cta: 'View my tickets &rarr;',
      note: 'Refunds usually land back in your account within 5–10 working days, depending on your bank. Your QR passes for this order are no longer valid.',
    },
    organiser: {
      badge: 'REFUND ISSUED',
      badgeBg: '#fef3c7',
      badgeInk: '#b45309',
      headline: (p: OrderStatusChangeEmailProps) => `Refund issued — ${p.buyerName}`,
      intro: (p: OrderStatusChangeEmailProps) =>
        `Hi ${p.organiserName || 'there'}, £${p.totalAmount.toFixed(2)} was refunded for ${p.eventTitle}. Order #${p.orderId}.`,
      cta: 'View the guest list',
      note: 'The tickets on this order have been voided and will be refused at the door. Stripe returns the money to the payer; your payout total for this event has been adjusted.',
    },
  },
  cancelled: {
    buyer: {
      badge: 'ORDER CANCELLED',
      badgeBg: '#e2e8f0',
      badgeInk: '#475569',
      headline: 'Your order was cancelled',
      intro: (p: OrderStatusChangeEmailProps) =>
        `Hi ${p.buyerName}, order #${p.orderId} for ${p.eventTitle} has been cancelled.`,
      cta: 'Browse other events &rarr;',
      note: 'Any QR passes from this order are no longer valid. If you were charged, a refund follows separately — reply to this email and we will chase it.',
    },
    organiser: {
      badge: 'ORDER CANCELLED',
      badgeBg: '#e2e8f0',
      badgeInk: '#475569',
      headline: (p: OrderStatusChangeEmailProps) => `Order cancelled — ${p.buyerName}`,
      intro: (p: OrderStatusChangeEmailProps) =>
        `Hi ${p.organiserName || 'there'}, order #${p.orderId} for ${p.eventTitle} was cancelled.`,
      cta: 'View the guest list',
      note: 'The tickets from this order are void and the stock is back on sale for the tiers below.',
    },
  },
} as const

export function renderOrderStatusChangeHtml(props: OrderStatusChangeEmailProps): string {
  const isOrganiser = props.recipient === 'organiser'
  const copy = COPY[props.kind][isOrganiser ? 'organiser' : 'buyer']

  const headline = typeof copy.headline === 'function' ? copy.headline(props) : copy.headline
  const intro = copy.intro(props)

  const itemsHtml = props.items
    .map(
      (item) => `
      <tr>
        <td style="padding: 8px 0; font-size: 14px; color: #64748b;">
          <span style="text-decoration: line-through;">${item.ticketType} &times; ${item.quantity}</span>
        </td>
        <td align="right" style="padding: 8px 0; font-size: 14px; color: #64748b; font-family: monospace;">
          £${(item.price * item.quantity).toFixed(2)}
        </td>
      </tr>
    `,
    )
    .join('')

  const content = `
    <!-- Status Banner -->
    <div style="text-align: center; margin-bottom: 24px;">
      <span style="background-color: ${copy.badgeBg}; color: ${copy.badgeInk}; padding: 4px 12px; border-radius: 9999px; font-weight: 700; font-size: 11px; letter-spacing: 0.5px;">
        ${copy.badge} &bull; ORDER #${props.orderId}
      </span>
      <h1 style="margin: 16px 0 6px; font-size: 26px; font-weight: 900; color: #0f172a; letter-spacing: -0.5px;">
        ${headline}
      </h1>
      <p style="margin: 0; color: #64748b; font-size: 14px;">
        ${intro}
      </p>
    </div>

    <!-- Event Summary Card -->
    <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px; margin-bottom: 24px;">
      <table width="100%" border="0" cellpadding="0" cellspacing="0" role="presentation">
        <tr>
          ${
            props.coverImageUrl
              ? `<td width="80" valign="top" style="padding-right: 16px;">
                  <img src="${props.coverImageUrl}" alt="${props.eventTitle}" width="80" style="border-radius: 10px; display: block; border: 1px solid #e2e8f0; opacity: 0.75;" />
                </td>`
              : ''
          }
          <td valign="top">
            <h3 style="margin: 0 0 6px; font-size: 18px; font-weight: 800; color: #0f172a;">${props.eventTitle}</h3>
            <p style="margin: 0 0 4px; font-size: 13px; font-weight: 700; color: #64748b;">
              🗓️ ${props.eventDateText}
            </p>
            <p style="margin: 0; font-size: 12px; color: #94a3b8;">
              📍 ${props.eventVenue}
            </p>
          </td>
        </tr>
      </table>
    </div>

    <!-- CTA -->
    <div style="text-align: center; margin: 28px 0;">
      <a href="${props.actionUrl}" style="display: inline-block; background-color: #0f172a; color: #ffffff !important; font-weight: 800; font-size: 15px; padding: 14px 32px; border-radius: 14px; text-decoration: none;">
        ${copy.cta}
      </a>
    </div>

    <!-- What was on the order -->
    <div style="border-top: 1px solid #e2e8f0; padding-top: 20px; margin-top: 24px;">
      <h4 style="margin: 0 0 12px; font-size: 14px; font-weight: 800; color: #0f172a; text-transform: uppercase; letter-spacing: 0.5px;">
        ${props.kind === 'refunded' ? 'Refunded' : 'Cancelled'}
      </h4>
      <table width="100%" border="0" cellpadding="0" cellspacing="0" role="presentation">
        ${itemsHtml}
        <tr>
          <td style="padding: 12px 0 0; border-top: 1px solid #e2e8f0; font-size: 14px; font-weight: 800; color: #0f172a;">
            ${props.kind === 'refunded' ? 'Total refunded' : 'Order total'}
          </td>
          <td align="right" style="padding: 12px 0 0; border-top: 1px solid #e2e8f0; font-size: 16px; font-weight: 900; color: #0f172a; font-family: monospace;">
            £${props.totalAmount.toFixed(2)}
          </td>
        </tr>
      </table>
    </div>

    <!-- Fine print -->
    <div style="margin-top: 24px; padding: 14px 18px; background-color: #f1f5f9; border-radius: 12px; font-size: 12px; color: #475569; line-height: 1.5;">
      ${copy.note}
    </div>
  `

  return renderEmailLayout({
    title: `${props.kind === 'refunded' ? 'Refund issued' : 'Order cancelled'}: ${props.eventTitle} (Order #${props.orderId})`,
    previewText: `${props.eventTitle} — order #${props.orderId} ${props.kind === 'refunded' ? 'refunded' : 'cancelled'}.`,
    contentHtml: content,
  })
}
