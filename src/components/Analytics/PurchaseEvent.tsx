'use client'

import { useEffect } from 'react'
import { trackEvent } from './GoogleTagManager'

/**
 * Report a finished ticket sale to the GTM data layer as a GA4 `purchase`.
 * Fires once per order per browser session, so a page refresh does not
 * count the same sale twice.
 */
export function PurchaseEvent({
  orderId,
  value,
  currency = 'GBP',
  eventTitle,
  itemCount,
}: {
  orderId: string | number
  value: number
  currency?: string
  eventTitle?: string | null
  itemCount?: number
}) {
  useEffect(() => {
    if (typeof window === 'undefined') return
    const key = `afno_purchase_sent_${orderId}`
    try {
      if (window.sessionStorage.getItem(key)) return
      window.sessionStorage.setItem(key, '1')
    } catch {
      // Private mode: send anyway rather than lose the sale.
    }

    trackEvent('purchase', {
      ecommerce: {
        transaction_id: String(orderId),
        value,
        currency,
        items: [
          {
            item_id: String(orderId),
            item_name: eventTitle || 'Afno Events tickets',
            item_category: 'ticket',
            price: value,
            quantity: itemCount ?? 1,
          },
        ],
      },
    })
  }, [orderId, value, currency, eventTitle, itemCount])

  return null
}
