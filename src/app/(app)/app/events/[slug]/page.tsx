import type { Metadata } from 'next'
import configPromise from '@payload-config'
import { getPayload } from 'payload'
import { Calendar, Clock, MapPin, Ticket, ArrowRight } from 'lucide-react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { TicketPurchase } from './ticket-purchase'
import { ShareButtons } from './share-buttons'
import { FavoriteButton } from './favorite-button'
import { ShowcaseGallery } from './showcase-gallery'
import { PhotoThumbs } from './photo-thumbs'
import { EventCoverImage } from './event-cover'
import { OrganiserAvatar } from '@/components/ui/organiser-avatar'
import { getEventStatus } from '@/components/events/event-status'
import { EventStatusBadge } from '@/components/events/event-status-badge'
import { AddToCalendarButton, CountdownChip } from './event-niceties'
import { RemindMeButton } from './remind-me'
import { getScopedI18n } from '@/locales/server'
import { getCardImageUrl } from '@/utilities/getCardImageUrl'
import { getEventTierAvailability } from '@/utilities/ticketAvailability'
import { formatEventDateLong, formatEventTime } from '@/utilities/formatEventDate'
import { eventPriceLabel, isExternalPricing } from '@/utilities/pricing'
import { ticketLinkHost } from '@/utilities/ticketLink'
import { absoluteUrl, metaDescription } from '@/utilities/seo'
import { buildEventJsonLd, serializeJsonLd } from '@/utilities/eventJsonLd'

type Args = {
  params: Promise<{ slug: string }>
}

export default async function EventDetailPage({ params: paramsPromise }: Args) {
  const t = await getScopedI18n('eventDetail')
  const { slug: rawSlug } = await paramsPromise
  let slug = rawSlug
  try {
    slug = decodeURIComponent(rawSlug)
  } catch {
    slug = rawSlug
  }
  const payload = await getPayload({ config: configPromise })

  const isNumeric = /^\d+$/.test(slug)

  const result = await payload.find({
    collection: 'events',
    where: {
      and: [
        { enabled: { equals: true } },
        { approvalStatus: { equals: 'approved' } },
        isNumeric ? { id: { equals: parseInt(slug, 10) } } : { slug: { equals: slug } },
      ],
    } as any,
    limit: 1,
    depth: 2,
  })

  const event = result.docs[0]
  if (!event) notFound()

  const e = event as any
  const canonicalPath = `/app/events/${e.slug || e.id}`
  const jsonLd = buildEventJsonLd({ event: e, canonicalUrl: absoluteUrl(canonicalPath)! })

  // Prefer the real ticket tiers over the stored display string: an event whose
  // price was never entered keeps a placeholder like "Coming soon!" in
  // `priceRange`, which must not be shown once the paid tiers are known.
  const priceLabel = eventPriceLabel(e.pricing as any) === 'Free' ? t('free') : eventPriceLabel(e.pricing as any)
  const soldElsewhere = isExternalPricing(e.pricing as any)
  const soldElsewhereHost = ticketLinkHost(e.pricing?.paymentExternalLink)

  const start = e.startDatetime ? new Date(e.startDatetime) : null
  const eventStatus = getEventStatus(e.startDatetime, e.endDatetime)

  // Same-organiser rail ("More from this organiser"), mirroring mobile — shown
  // only when the event belongs to a tenant and that tenant has other events.
  const tenant = e.tenant && typeof e.tenant === 'object' ? e.tenant : null
  const tenantId = tenant?.id ?? e.tenant ?? null
  const tenantSlug: string | null = tenant?.slug || null
  let relatedEvents: any[] = []
  if (tenantId != null) {
    const relatedResult = await payload.find({
      collection: 'events',
      where: {
        and: [
          { enabled: { equals: true } },
          { approvalStatus: { equals: 'approved' } },
          { tenant: { equals: tenantId } },
          { id: { not_equals: e.id } },
        ],
      } as any,
      limit: 8,
      depth: 1,
      sort: '-startDatetime',
    })
    relatedEvents = relatedResult.docs as any[]
  }

  // Approved attendee photos (EventPhotos) — shown inline, full gallery below.
  let approvedPhotos: any[] = []
  if (e.galleryEnabled) {
    const photosResult = await payload.find({
      collection: 'event-photos',
      where: {
        and: [
          { event: { equals: e.id } },
          { status: { equals: 'approved' } },
        ],
      },
      limit: 12,
      depth: 1,
      sort: '-createdAt',
    })
    approvedPhotos = photosResult.docs as any[]
  }

  const availability = await getEventTierAvailability(payload, e.id).catch(() => [])
  const stockTiers = availability.filter((a) => a.remaining !== null)
  const allSoldOut = availability.length > 0 && availability.every((a) => a.remaining === 0)
  const limitedTickets =
    !allSoldOut &&
    stockTiers.some((a) => {
      const left = a.remaining ?? 0
      const stock = a.totalStock ?? 0
      return left > 0 && left <= Math.max(5, Math.ceil(stock * 0.2))
    })

  // Booking badge for the desktop header: mirrors the state the buy box shows.
  const bookingBadge = soldElsewhere
    ? null
    : e.isBookable === false
      ? { label: t('bookingPaused'), tone: 'muted' as const }
      : allSoldOut
        ? { label: 'Sold out', tone: 'danger' as const }
        : limitedTickets
          ? { label: 'Limited Tickets', tone: 'success' as const }
          : { label: priceLabel === t('free') ? 'Free entry' : 'Booking open', tone: 'success' as const }

  const venueText = e.location?.location || e.location?.mapLocation || null
  const venueMapHref =
    e.location?.latitude != null && e.location?.longitude != null
      ? `https://www.google.com/maps/search/?api=1&query=${e.location.latitude},${e.location.longitude}`
      : null

  return (
    <div className="min-h-screen bg-background">
      {/* Structured data: lets Google show date, venue and price in search. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      {/* Phones: poster hero band. The band height follows the poster, capped at 75svh,
          so the artwork fits without empty bars. Tablets and up show the poster card on the left. */}
      <div className="md:hidden relative w-full bg-muted overflow-hidden">
        {getCardImageUrl(e.coverImage) ? (
          <>
            {/* Ambient backdrop: the artwork itself, blurred, fills any space when
                a very tall poster hits the height cap. */}
            <img
              src={getCardImageUrl(e.coverImage)!}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover scale-125 blur-3xl saturate-125 opacity-40"
            />
            <div className="absolute inset-0 bg-background/20" />

            {/* The whole poster, full width, natural height up to 75svh. */}
            <EventCoverImage
              src={getCardImageUrl(e.coverImage)!}
              alt={e.title}
              flow
              className="relative z-[1] w-full"
              imgClassName="max-h-[75svh] poster-glow group-focus-visible:ring-2 group-focus-visible:ring-primary group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-background"
            />
          </>
        ) : (
          <div className="w-full h-[50svh] min-h-[280px] bg-gradient-to-br from-primary/20 to-primary/5 flex items-center justify-center">
            <Calendar size={80} className="opacity-20" />
          </div>
        )}
        {eventStatus && (
          <div className="absolute top-4 left-4 z-10">
            <span className={`text-xs font-semibold px-3 py-1 rounded-full backdrop-blur-sm ${
              eventStatus === 'live'
                ? 'bg-red-500 text-white animate-pulse'
                : eventStatus === 'upcoming'
                ? 'bg-blue-500/80 text-white'
                : 'bg-muted/80 text-muted-foreground'
            }`}>
              {eventStatus === 'live' ? t('live') : eventStatus === 'upcoming' ? t('upcoming') : t('past')}
            </span>
          </div>
        )}
        <div className="absolute top-4 right-4 z-10">
          <FavoriteButton eventId={e.id} />
        </div>
      </div>

      {/* Event details. Phones show this under the poster band; tablets and up show
          it in the right column beside the poster card. */}
      <section className="md:border-b md:border-border md:bg-gradient-to-b md:from-alpine-50/60 md:to-background dark:md:from-slate-900 dark:md:to-background">
        <div className="container pt-6 pb-4 md:pt-8 md:pb-10 lg:pt-10 lg:pb-12">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-10 xl:gap-14 items-start">
            {/* Poster card */}
            <div className="hidden md:block md:col-span-5">
              <div className="relative aspect-[4/5] max-h-[620px] w-full overflow-hidden rounded-[16px] border border-alpine-500/25 bg-muted shadow-card">
                {getCardImageUrl(e.coverImage) ? (
                  <EventCoverImage
                    src={getCardImageUrl(e.coverImage)!}
                    alt={e.title}
                    fill
                    className="absolute inset-0"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary/20 to-primary/5">
                    <Calendar size={80} className="opacity-20" />
                  </div>
                )}
                {/* Bottom shade so the date, time and venue read on any poster. */}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />
                <div className="pointer-events-none absolute inset-x-4 bottom-4 space-y-1.5 text-white">
                  {start && (
                    <p className="text-xs font-bold uppercase tracking-wider">
                      {new Date(start).toLocaleDateString('en-GB', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                        ...(e.timezone ? { timeZone: e.timezone } : {}),
                      })}
                    </p>
                  )}
                  {start && (
                    <p className="text-sm font-medium">
                      {formatEventTime(e.startDatetime, e.timezone, { withAbbr: true })}
                      {e.endDatetime
                        ? ` – ${formatEventTime(e.endDatetime, e.timezone, { withAbbr: true })}`
                        : ' onwards'}
                    </p>
                  )}
                  {venueText && (
                    <p className="flex items-start gap-1.5 text-xs leading-snug">
                      <MapPin size={13} className="mt-0.5 shrink-0" />
                      <span className="line-clamp-2">{venueText}</span>
                    </p>
                  )}
                </div>
                {eventStatus && (
                  <div className="absolute left-4 top-4 z-10">
                    <EventStatusBadge
                      status={eventStatus}
                      labels={{ live: t('live'), upcoming: t('upcoming'), past: t('past') }}
                    />
                  </div>
                )}
                <div className="absolute right-4 top-4 z-10">
                  <FavoriteButton eventId={e.id} />
                </div>
              </div>
            </div>

            {/* Details */}
            <div className="col-span-1 md:col-span-7 flex min-w-0 flex-col">
              {e.tags && e.tags.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {e.tags.map((tag: string) => (
                    <Link key={tag} href={`/app/events?tag=${tag}`}>
                      <span className="inline-block rounded-full border border-alpine-500/30 bg-background/60 px-3 py-1 text-[11px] font-mono uppercase tracking-wider text-foreground/80 transition-colors hover:bg-alpine-50 dark:hover:bg-slate-800">
                        {tag}
                      </span>
                    </Link>
                  ))}
                </div>
              )}

              <h1 className="mt-4 text-3xl lg:text-4xl xl:text-5xl font-black tracking-tight text-foreground text-balance leading-[1.08]">
                {e.title}
              </h1>

              <div className="mt-5 flex flex-wrap items-center gap-2">
                {bookingBadge && (
                  <span
                    className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${
                      bookingBadge.tone === 'danger'
                        ? 'border-destructive/30 bg-destructive/10 text-destructive'
                        : bookingBadge.tone === 'muted'
                          ? 'border-border bg-muted text-muted-foreground'
                          : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {bookingBadge.label}
                  </span>
                )}
                {e.startDatetime && (
                  <CountdownChip startDatetime={e.startDatetime} endDatetime={e.endDatetime} />
                )}
              </div>

              <ul className="mt-6 space-y-3 text-sm lg:text-base">
                {e.startDatetime && (
                  <li className="flex items-start gap-3">
                    <Calendar size={18} className="mt-0.5 shrink-0 text-alpine-600" />
                    <span className="font-medium text-foreground">
                      {start
                        ? new Date(start).toLocaleDateString('en-GB', {
                            weekday: 'short',
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                            ...(e.timezone ? { timeZone: e.timezone } : {}),
                          })
                        : t('tbd')}
                    </span>
                  </li>
                )}
                {e.startDatetime && (
                  <li className="flex items-start gap-3">
                    <Clock size={18} className="mt-0.5 shrink-0 text-alpine-600" />
                    <span className="font-medium text-foreground">
                      {formatEventTime(e.startDatetime, e.timezone, { withAbbr: true })}
                      {e.endDatetime
                        ? ` – ${formatEventTime(e.endDatetime, e.timezone, { withAbbr: true })}`
                        : ' onwards'}
                    </span>
                  </li>
                )}
                {venueText && (
                  <li className="flex items-start gap-3">
                    <MapPin size={18} className="mt-0.5 shrink-0 text-alpine-600" />
                    {venueMapHref ? (
                      <a
                        href={venueMapHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-foreground underline decoration-alpine-500/40 underline-offset-4 hover:text-alpine-600"
                      >
                        {venueText}
                      </a>
                    ) : (
                      <span className="font-medium text-foreground">{venueText}</span>
                    )}
                  </li>
                )}
                <li className="flex items-start gap-3">
                  <Ticket size={18} className="mt-0.5 shrink-0 text-alpine-600" />
                  <span className="font-medium text-foreground">
                    {priceLabel}
                    {soldElsewhere && soldElsewhereHost ? ` · ${soldElsewhereHost}` : ''}
                  </span>
                </li>
              </ul>

              <div className="mt-7">
                {e.isBookable === false && !soldElsewhere ? (
                  <Button
                    size="lg"
                    disabled
                    className="rounded-full px-8 h-12 font-mono text-xs uppercase tracking-wider"
                  >
                    {t('bookingPaused')}
                  </Button>
                ) : (
                  <a href="#ticket-card">
                    <Button
                      size="lg"
                      className="rounded-full px-8 h-12 bg-alpine-600 hover:bg-alpine-700 text-white font-mono text-xs uppercase tracking-wider shadow-sm"
                    >
                      {allSoldOut ? 'Sold out' : soldElsewhere ? 'Get Tickets' : t('getTickets')}
                    </Button>
                  </a>
                )}
              </div>

              {e.description && (
                <div className="mt-8 rounded-[8px] bg-alpine-50/60 dark:bg-slate-900 border border-alpine-500/25 p-5 sm:p-6 shadow-card">
                  <p className="text-muted-foreground text-sm sm:text-base leading-relaxed whitespace-pre-line font-normal">
                    {e.description}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="container relative z-10 pb-28 lg:pb-12">
        {/* Mobile sticky buy bar */}
        <div className="lg:hidden fixed bottom-16 inset-x-0 z-40 border-t border-alpine-500/30 bg-background/95 backdrop-blur px-4 py-3 flex items-center gap-3 shadow-lg">
          <div className="flex-1 min-w-0">
            <p className="text-xs text-muted-foreground truncate font-mono">{e.title}</p>
            <p className="font-bold text-alpine-600 font-mono text-sm">
              {priceLabel}
            </p>
          </div>
          <a href="#ticket-card">
            <Button size="default" className="rounded-[4px] px-5 h-9 bg-alpine-600 hover:bg-alpine-700 text-white font-mono text-xs uppercase tracking-wider shadow-sm shrink-0">
              {t('getTickets')}
            </Button>
          </a>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-10">
            <div className="border-t border-border pt-8">
              <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
                <h2 className="text-xl font-bold tracking-tight">{t('dateTime')}</h2>
                <div className="flex items-center gap-2">
                  <RemindMeButton
                    eventId={e.id}
                    eventTitle={e.title}
                    startDatetime={e.startDatetime}
                    eventPath={`/app/events/${e.slug || e.id}`}
                  />
                  <AddToCalendarButton
                    title={e.title}
                    description={e.description}
                    location={e.location?.location}
                    startDatetime={e.startDatetime}
                    endDatetime={e.endDatetime}
                  />
                </div>
              </div>
              {e.startDatetime ? (
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                    <Calendar className="text-primary" size={24} />
                  </div>
                  <div>
                    <p className="font-semibold text-lg">
                      {formatEventDateLong(e.startDatetime, e.timezone)}
                    </p>
                    <p className="text-muted-foreground">
                      {formatEventTime(e.startDatetime, e.timezone, { withAbbr: true })}
                      {e.endDatetime && (
                        <> — {formatEventTime(e.endDatetime, e.timezone, { withAbbr: true })}
                        </>
                      )}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="text-muted-foreground">{t('tbd')}</p>
              )}
            </div>

            {e.location?.location && (
              <div className="border-t border-border pt-8">
                <h2 className="text-xl font-bold tracking-tight mb-4">{t('venue')}</h2>
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                    <MapPin className="text-primary" size={24} />
                  </div>
                  <div>
                    <p className="font-semibold text-lg">{e.location.location}</p>
                    {e.location.mapLocation && (
                      <p className="text-muted-foreground">{e.location.mapLocation}</p>
                    )}
                    {e.location.latitude != null && e.location.longitude != null && (
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${e.location.latitude},${e.location.longitude}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary text-sm font-medium hover:underline mt-2 inline-block"
                      >
                        {t('viewOnGoogleMaps')}
                      </a>
                    )}
                  </div>
                </div>
              </div>
            )}

            {e.location?.latitude != null && e.location?.longitude != null && (
              <div className="border-t border-border pt-8">
                <h2 className="text-xl font-bold tracking-tight mb-4">{t('map')}</h2>
                <div className="aspect-[2/1] rounded-xl overflow-hidden bg-muted relative">
                  <iframe
                    src={`https://maps.google.com/maps?q=${e.location.latitude},${e.location.longitude}&z=15&output=embed`}
                    className="w-full h-full border-0"
                    allowFullScreen
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                  />
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${e.location.latitude},${e.location.longitude}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="absolute inset-0 z-10"
                    aria-label="Open in Google Maps"
                  />
                </div>
              </div>
            )}

            {e.tenant && (
              <div className="border-t border-border pt-8">
                <h2 className="text-xl font-bold tracking-tight mb-4">{t('organiser')}</h2>
                {e.tenant.slug ? (
                  <Link href={`/app/organisers/${e.tenant.slug}`} className="group block">
                    <div className="flex items-center gap-4">
                      <OrganiserAvatar
                        name={e.tenant.name}
                        imageUrl={getCardImageUrl(e.tenant.organisationImage)}
                        className="w-16 h-16 rounded-xl"
                        textClassName="text-2xl"
                      />
                      <div className="min-w-0">
                        <p className="font-semibold text-lg group-hover:text-primary transition-colors">
                          {e.tenant.name}
                        </p>
                        <p className="text-sm text-muted-foreground flex items-center gap-1 group-hover:text-primary/70 transition-colors">
                          {t('viewOrganiserEvents')} <ArrowRight size={14} />
                        </p>
                      </div>
                    </div>
                  </Link>
                ) : (
                  <div className="flex items-center gap-4">
                    <p className="font-semibold text-lg">{e.tenant.name}</p>
                  </div>
                )}
              </div>
            )}

            {e.showcaseImages && e.showcaseImages.length > 0 && (
              <div className="border-t border-border pt-8">
                <h2 className="text-xl font-bold tracking-tight mb-4">{t('gallery')}</h2>
                <ShowcaseGallery
                  images={e.showcaseImages
                    .map((item: any) => getCardImageUrl(item.image))
                    .filter((src: any): src is string => !!src)}
                />
                {e.galleryEnabled && (
                  <div className="mt-4">
                    <Link href={`/app/events/${e.slug || e.id}/gallery`}>
                      <Button variant="outline" className="rounded-xl">
                        View Event Gallery
                      </Button>
                    </Link>
                  </div>
                )}
              </div>
            )}

            {approvedPhotos.length > 0 && (
              <div className="border-t border-border pt-8">
                <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
                  <h2 className="text-xl font-bold tracking-tight">{t('eventPhotos')}</h2>
                  <Link
                    href={`/app/events/${e.slug || e.id}/gallery`}
                    className="text-sm text-primary font-medium hover:underline inline-flex items-center gap-1"
                  >
                    {t('viewFullGallery')} <ArrowRight size={14} />
                  </Link>
                </div>
                <PhotoThumbs
                  images={approvedPhotos
                    .map((photo: any) => {
                      const img = typeof photo.image === 'object' ? photo.image : null
                      return img?.sizes?.thumbnail?.url || img?.url
                    })
                    .filter((src: any): src is string => !!src)}
                />
              </div>
            )}

            <div className="border-t border-border pt-8">
              <h2 className="text-xl font-bold tracking-tight mb-4">{t('shareWithFriends')}</h2>
              <ShareButtons />
            </div>
          </div>

          <div className="lg:col-span-1">
            <div className="sticky top-24 scroll-mt-24" id="ticket-card">
              <div className="rounded-[10px] border border-alpine-500/35 bg-alpine-50/70 dark:bg-slate-900 shadow-card p-6 space-y-6">
                <div>
                  <p className="text-xs font-mono uppercase tracking-wider text-muted-foreground">{t('price')}</p>
                  <p className="text-3xl font-black text-alpine-600 font-mono mt-1">
                    {priceLabel}
                  </p>
                </div>

                <TicketPurchase event={e} availability={availability} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {relatedEvents.length > 0 && (
        <section className="border-t border-border mt-16 pt-12">
          <div className="container">
            <div className="flex items-center justify-between gap-4 mb-8">
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">{t('moreFromOrganiser')}</h2>
              {tenantSlug && (
                <Link
                  href={`/app/organisers/${tenantSlug}`}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground hover:text-alpine-600 transition-colors whitespace-nowrap"
                >
                  {t('viewAll')} <ArrowRight size={16} />
                </Link>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {relatedEvents.map((ev: any) => {
                const rStart = ev.startDatetime ? new Date(ev.startDatetime) : null
                const rTz = ev.timezone ? { timeZone: ev.timezone } : {}
                const rMonth = rStart ? rStart.toLocaleString('en-US', { month: 'short', ...rTz }).toUpperCase() : ''
                const rDay = rStart ? rStart.toLocaleDateString('en-GB', { day: 'numeric', ...rTz }) : ''
                const rDate = rStart
                  ? `${rStart.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...rTz })} · ${formatEventTime(ev.startDatetime, ev.timezone, { withAbbr: true })}`
                  : ''
                const rTag = (Array.isArray(ev.tags) && ev.tags[0]
                  ? String(ev.tags[0]).replace(/-/g, ' ')
                  : 'Event'
                ).toUpperCase()
                const rPriceRaw = eventPriceLabel(ev.pricing as any)
                const rPrice = rPriceRaw === 'Free' ? t('free') : rPriceRaw
                return (
                  <div
                    key={ev.id}
                    className="group relative flex flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-card transition-shadow hover:shadow-xl"
                  >
                    <Link
                      href={`/app/events/${ev.slug || ev.id}`}
                      aria-label={ev.title}
                      className="absolute inset-0 z-10"
                    />
                    <div className="relative aspect-[4/5] w-full overflow-hidden bg-muted shrink-0">
                      {getCardImageUrl(ev.coverImage) ? (
                        <img
                          src={getCardImageUrl(ev.coverImage)!}
                          alt={ev.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-gray-200 to-gray-300 dark:from-gray-800 dark:to-gray-900 flex items-center justify-center">
                          <Calendar size={40} className="opacity-20" />
                        </div>
                      )}
                      {rStart && (
                        <div className="absolute top-3 left-3 z-[1] rounded-xl bg-white dark:bg-slate-900 px-2.5 py-1.5 text-center leading-none shadow-md">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-alpine-600">{rMonth}</div>
                          <div className="mt-0.5 text-lg font-extrabold text-foreground">{rDay}</div>
                        </div>
                      )}
                    </div>
                    <div className="absolute top-3 right-3 z-20">
                      <FavoriteButton
                        eventId={ev.id}
                        className="h-9 w-9 bg-white/95 text-foreground shadow-md backdrop-blur-none hover:bg-white dark:bg-slate-900/90 dark:text-white dark:hover:bg-slate-900"
                      />
                    </div>
                    <div className="flex flex-1 flex-col p-4 sm:p-5">
                      <p className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground">{rTag}</p>
                      <h3 className="mt-1.5 text-lg font-bold leading-snug tracking-tight text-foreground line-clamp-2 transition-colors group-hover:text-alpine-600">
                        {ev.title}
                      </h3>
                      {rDate && (
                        <p className="mt-3 flex items-center gap-2 text-xs sm:text-sm text-muted-foreground">
                          <Calendar size={15} className="shrink-0 text-alpine-600" />
                          <span className="truncate">{rDate}</span>
                        </p>
                      )}
                      {ev.location?.location && (
                        <p className="mt-1.5 flex items-center gap-2 text-xs sm:text-sm text-muted-foreground">
                          <MapPin size={15} className="shrink-0 text-alpine-600" />
                          <span className="truncate">{ev.location.location}</span>
                        </p>
                      )}
                      <div className="mt-auto">
                        <div className="mt-5 flex items-center justify-between gap-3 border-t border-border pt-4">
                          <span className="text-sm sm:text-base font-bold text-foreground">{rPrice}</span>
                          <span className="inline-flex items-center rounded-full bg-alpine-600 px-4 py-2 text-[11px] font-mono font-semibold uppercase tracking-wider text-white shadow-sm transition-colors group-hover:bg-alpine-700">
                            {t('getTickets')}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </section>
      )}
    </div>
  )
}

export async function generateMetadata({ params: paramsPromise }: Args): Promise<Metadata> {
  const { slug: rawSlug } = await paramsPromise
  let slug = rawSlug
  try {
    slug = decodeURIComponent(rawSlug)
  } catch {
    slug = rawSlug
  }
  const payload = await getPayload({ config: configPromise })

  const isNumeric = /^\d+$/.test(slug)

  const result = await payload.find({
    collection: 'events',
    where: {
      and: [
        { enabled: { equals: true } },
        { approvalStatus: { equals: 'approved' } },
        isNumeric ? { id: { equals: parseInt(slug, 10) } } : { slug: { equals: slug } },
      ],
    } as any,
    limit: 1,
  })

  const event = result.docs[0]
  if (!event) return { title: 'Event Not Found', robots: { index: false, follow: false } }

  const e = event as any
  const canonicalPath = `/app/events/${e.slug || e.id}`
  const title = `${e.title} | Tickets | Afno Events`
  const venue = e.location?.location || e.location?.mapLocation
  const when = formatEventDateLong(e.startDatetime, e.timezone)
  const description = metaDescription(
    e.description,
    [when, venue, `Get tickets for ${e.title} on Afno Events.`].filter(Boolean).join(' · '),
  )
  const cover = absoluteUrl(getCardImageUrl(e.coverImage))
  // A wide card beats the tall poster in link previews: Facebook and X crop
  // 4:5 artwork badly. The poster stays as the fallback image.
  const shareCard = absoluteUrl(`/api/og/event/${e.slug || e.id}`)

  return {
    title,
    description,
    alternates: { canonical: canonicalPath },
    openGraph: {
      type: 'website',
      title,
      description,
      url: canonicalPath,
      images: shareCard
        ? [{ url: shareCard, width: 1200, height: 630, alt: e.title }]
        : cover
          ? [{ url: cover, alt: e.title }]
          : undefined,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: shareCard ? [shareCard] : cover ? [cover] : undefined,
    },
  }
}
