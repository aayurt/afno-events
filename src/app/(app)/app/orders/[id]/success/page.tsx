import type { Metadata } from 'next'
import configPromise from '@payload-config'
import { getPayload } from 'payload'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { CheckCircle, Loader2, Calendar, MapPin, Ticket } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { getScopedI18n } from '@/locales/server'
import { formatEventDateLong, formatEventTime } from '@/utilities/formatEventDate'
import { PurchaseEvent } from '@/components/Analytics/PurchaseEvent'
import { OrderStatusPoller } from './order-status-poller'

type Args = {
  params: Promise<{ id: string }>
}

export default async function OrderSuccessPage({ params: paramsPromise }: Args) {
  const t = await getScopedI18n('orders')
  const { id } = await paramsPromise
  const payload = await getPayload({ config: configPromise })

  let order
  try {
    order = await payload.findByID({
      collection: 'orders',
      id: parseInt(id, 10),
      depth: 2,
    })
  } catch {
    notFound()
  }

  if (!order) notFound()

  const o = order as any
  const event = typeof o.event === 'object' ? o.event : null
  const isPaid = o.status === 'paid'
  const ticketCount = Array.isArray(o.items)
    ? o.items.reduce((sum: number, item: any) => sum + (item.quantity || 0), 0)
    : 0

  return (
    <div className="container py-20 flex justify-center">
      {isPaid && (
        <PurchaseEvent
          orderId={o.id}
          value={o.totalAmount ?? 0}
          eventTitle={event?.title}
          itemCount={ticketCount || 1}
        />
      )}
      <div className="w-full max-w-lg">
        <Card className="rounded-2xl">
          <CardContent className="p-8 text-center space-y-6">
            {isPaid ? (
              <>
                <div className="flex justify-center">
                  <div className="w-20 h-20 rounded-full bg-green-100 flex items-center justify-center">
                    <CheckCircle size={40} className="text-green-600" />
                  </div>
                </div>

                <div className="space-y-2">
                  <h1 className="text-3xl font-bold">{t('bookingConfirmed')}</h1>
                  <p className="text-muted-foreground">
                    {t('orderConfirmed', { orderId: o.id })}
                  </p>
                </div>
              </>
            ) : (
              <>
                <div className="flex justify-center">
                  <div className="w-20 h-20 rounded-full bg-blue-50 flex items-center justify-center">
                    <Loader2 size={40} className="text-blue-600 animate-spin" />
                  </div>
                </div>

                <div className="space-y-2">
                  <h1 className="text-3xl font-bold">Confirming your payment…</h1>
                  <p className="text-muted-foreground">
                    {t('orderConfirmed', { orderId: o.id })} — this page will update
                    automatically when the payment is confirmed.
                  </p>
                </div>
                <OrderStatusPoller orderId={o.id} initialStatus={o.status} />
              </>
            )}

            {event && (
              <div className="bg-muted/50 rounded-xl p-4 space-y-3 text-left">
                <p className="font-semibold text-lg">{event.title}</p>
                {event.startDatetime && (
                  <p className="text-sm text-muted-foreground flex items-center gap-2">
                    <Calendar size={14} />
                    {formatEventDateLong(event.startDatetime, event.timezone)}{' '}
                    {formatEventTime(event.startDatetime, event.timezone, { withAbbr: true })}
                  </p>
                )}
                {event.location?.location && (
                  <p className="text-sm text-muted-foreground flex items-center gap-2">
                    <MapPin size={14} />
                    {event.location.location}
                  </p>
                )}
              </div>
            )}

            {o.items && o.items.length > 0 && (
              <div className="space-y-2">
                <p className="font-semibold text-sm">{t('tickets')}</p>
                {o.items.map((item: any, i: number) => (
                  <div key={i} className="bg-muted/30 rounded-lg p-3 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Ticket size={16} className="text-muted-foreground" />
                      <span className="font-medium">{item.ticketType}</span>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="text-sm text-muted-foreground">x{item.quantity}</span>
                      <span className="font-semibold">£{item.price?.toFixed(2)}</span>
                    </div>
                  </div>
                ))}
                {o.totalAmount != null && (
                  <div className="flex justify-between items-center pt-2 border-t border-border">
                    <span className="font-semibold">{t('total')}</span>
                    <span className="font-bold text-lg">£{o.totalAmount.toFixed(2)}</span>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-4 justify-center pt-4">
              <Link href="/app/tickets">
                <Button className="gap-2">
                  <Ticket size={16} /> {t('viewMyTickets')}
                </Button>
              </Link>
              <Link href="/app/profile?tab=orders">
                <Button variant="outline">{t('viewMyOrders')}</Button>
              </Link>
              <Link href="/app/events">
                <Button variant="ghost">{t('browseMoreEvents')}</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

export async function generateMetadata({ params: paramsPromise }: Args): Promise<Metadata> {
  const { id } = await paramsPromise
  return { title: `Order #${id} Confirmed | Afno Events` }
}
