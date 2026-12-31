import type { Metadata } from 'next'
import configPromise from '@payload-config'
import { getPayload } from 'payload'
import Link from 'next/link'
import { Calendar, CalendarDays, ChevronLeft, ChevronRight, List, MapPin } from 'lucide-react'
import { Button } from '@/components/ui/button'

type Args = {
  searchParams: Promise<{
    q?: string
    tag?: string
    page?: string
    view?: string
    month?: string
    date?: string
  }>
}

import { TAG_OPTIONS } from '@/config/tags'
import { getScopedI18n } from '@/locales/server'
import { getCardImageUrl } from '@/utilities/getCardImageUrl'
import { formatEventDate } from '@/utilities/formatEventDate'
import { cn } from '@/utilities/ui'
import { eventPriceLabel } from '@/utilities/pricing'
import { FavoriteButton } from './[slug]/favorite-button'
import { EventSearchBar } from './search-bar'
import { getEventStatus } from '@/components/events/event-status'
import { EventStatusBadge } from '@/components/events/event-status-badge'
import { PastEventOverlay } from '@/components/events/past-event-overlay'
import { EventAlertFallback } from './event-alert-fallback'

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function pad2(n: number) {
  return String(n).padStart(2, '0')
}

function toDayKey(date: Date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

function toMonthKey(year: number, month: number) {
  return `${year}-${pad2(month)}`
}

/** Parse "YYYY-MM" into a year and a 1-based month. */
function parseMonthKey(value?: string): { year: number; month: number } | null {
  if (!value) return null
  const match = /^(\d{4})-(\d{2})$/.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  if (month < 1 || month > 12) return null
  return { year, month }
}

/** Parse "YYYY-MM-DD" into a local Date, or null when invalid. */
function parseDayKey(value?: string): Date | null {
  if (!value) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null
  }
  return date
}

/** Build an /app/events link, skipping empty params. */
function buildHref(params: Record<string, string | undefined>) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value) search.set(key, value)
  }
  const query = search.toString()
  return query ? `/app/events?${query}` : '/app/events'
}

function formatMonthDay(startDatetime: string | null) {
  if (!startDatetime) return ''
  const date = new Date(startDatetime)
  const month = date.toLocaleString('en-US', { month: 'short' }).toUpperCase()
  const day = date.getDate()
  return { month, day }
}

export default async function EventsPage({ searchParams: searchParamsPromise }: Args) {
  const t = await getScopedI18n('events')
  const et = await getScopedI18n('eventDetail')
  const {
    q,
    tag,
    page: pageStr,
    view,
    month: monthStr,
    date: dateStr,
  } = await searchParamsPromise
  const isCalendar = view === 'calendar'
  const currentPage = parseInt(pageStr || '1', 10)
  const limit = 12

  const FILTER_TAGS = [
    { label: t('allEvents'), value: '' },
    ...TAG_OPTIONS,
  ]

  const payload = await getPayload({ config: configPromise })

  const now = new Date()
  const nowMs = now.getTime()
  const todayKey = toDayKey(now)
  const currentYear = now.getFullYear()
  const currentMonth = now.getMonth() + 1
  const isFiltered = Boolean(q || tag)

  // Displayed calendar month (defaults to the current month).
  const parsedMonth = parseMonthKey(monthStr)
  const viewYear = parsedMonth?.year ?? currentYear
  const viewMonth = parsedMonth?.month ?? currentMonth
  const viewMonthKey = toMonthKey(viewYear, viewMonth)

  // --- List view data ---
  let events: any[] = []
  let unifiedEvents: any[] = []
  let featuredEvent: any = null
  let totalPages = 1
  let current = 1

  if (!isCalendar) {
    const where: any = {
      enabled: { equals: true },
      // Drafts and pending submissions are not public.
      approvalStatus: { equals: 'approved' },
    }

    if (q) {
      where.or = [
        { title: { like: q } },
        { description: { like: q } },
      ]
    }

    if (tag) {
      where.tags = { in: [tag] }
    }

    const result = await payload.find({
      collection: 'events',
      where,
      limit,
      page: currentPage,
      depth: 1,
      sort: '-startDatetime',
    })

    events = result.docs
    totalPages = result.totalPages
    current = result.page ?? 1

    const upcomingEvents = events.filter((e: any) => {
      const time = e.startDatetime ? new Date(e.startDatetime).getTime() : 0
      return time >= nowMs
    }).sort((a: any, b: any) => {
      const timeA = a.startDatetime ? new Date(a.startDatetime).getTime() : 0
      const timeB = b.startDatetime ? new Date(b.startDatetime).getTime() : 0
      return timeA - timeB
    })

    const pastEvents = events.filter((e: any) => {
      const time = e.startDatetime ? new Date(e.startDatetime).getTime() : 0
      return time < nowMs
    }).sort((a: any, b: any) => {
      const timeA = a.startDatetime ? new Date(a.startDatetime).getTime() : 0
      const timeB = b.startDatetime ? new Date(b.startDatetime).getTime() : 0
      return timeB - timeA
    })

    // Unified Feed: Upcoming events first, then recent past events
    unifiedEvents = [...upcomingEvents, ...pastEvents]
    featuredEvent = upcomingEvents.find((e: any) => e.featured === true) || unifiedEvents[0] || null
  }

  // --- Calendar view data: only events inside the displayed month ---
  let calendarEvents: any[] = []
  const eventsByDay = new Map<string, any[]>()
  let selectedDate = new Date(viewYear, viewMonth - 1, 1)

  if (isCalendar) {
    const monthStart = new Date(viewYear, viewMonth - 1, 1, 0, 0, 0)
    const nextMonthStart = new Date(viewYear, viewMonth, 1, 0, 0, 0)

    const whereCal: any = {
      enabled: { equals: true },
      approvalStatus: { equals: 'approved' },
      startDatetime: {
        greater_than_equal: monthStart.toISOString(),
        less_than: nextMonthStart.toISOString(),
      },
    }

    if (q) {
      whereCal.or = [
        { title: { like: q } },
        { description: { like: q } },
      ]
    }

    if (tag) {
      whereCal.tags = { in: [tag] }
    }

    const calResult = await payload.find({
      collection: 'events',
      where: whereCal,
      limit: 200,
      depth: 1,
      sort: 'startDatetime',
    })

    calendarEvents = calResult.docs as any[]

    for (const event of calendarEvents) {
      if (!event.startDatetime) continue
      const key = toDayKey(new Date(event.startDatetime))
      const list = eventsByDay.get(key) ?? []
      list.push(event)
      eventsByDay.set(key, list)
    }

    const parsedDate = parseDayKey(dateStr)
    if (
      parsedDate &&
      parsedDate.getFullYear() === viewYear &&
      parsedDate.getMonth() === viewMonth - 1
    ) {
      selectedDate = parsedDate
    } else if (viewYear === currentYear && viewMonth === currentMonth) {
      selectedDate = new Date(currentYear, currentMonth - 1, now.getDate())
    } else {
      // For other months, default to the first day that has events.
      const firstWithEvents = Array.from(eventsByDay.keys()).sort()[0]
      selectedDate = firstWithEvents ? parseDayKey(firstWithEvents)! : new Date(viewYear, viewMonth - 1, 1)
    }
  }

  const selectedDayKey = toDayKey(selectedDate)
  const selectedDayEvents = isCalendar ? (eventsByDay.get(selectedDayKey) ?? []) : []

  // Calendar grid: weeks start on Monday.
  const firstOfMonth = new Date(viewYear, viewMonth - 1, 1)
  const daysInMonth = new Date(viewYear, viewMonth, 0).getDate()
  const startOffset = (firstOfMonth.getDay() + 6) % 7
  const weeks: (number | null)[][] = []
  let week: (number | null)[] = Array(startOffset).fill(null)
  for (let day = 1; day <= daysInMonth; day++) {
    week.push(day)
    if (week.length === 7) {
      weeks.push(week)
      week = []
    }
  }
  if (week.length > 0) {
    while (week.length < 7) week.push(null)
    weeks.push(week)
  }

  const prevMonth = viewMonth === 1 ? { year: viewYear - 1, month: 12 } : { year: viewYear, month: viewMonth - 1 }
  const nextMonth = viewMonth === 12 ? { year: viewYear + 1, month: 1 } : { year: viewYear, month: viewMonth + 1 }

  const prevHref = buildHref({ q, tag, view: 'calendar', month: toMonthKey(prevMonth.year, prevMonth.month) })
  const nextHref = buildHref({ q, tag, view: 'calendar', month: toMonthKey(nextMonth.year, nextMonth.month) })
  const todayHref = buildHref({
    q,
    tag,
    view: 'calendar',
    month: toMonthKey(currentYear, currentMonth),
    date: todayKey,
  })
  const listHref = buildHref({ q, tag })
  const calendarHref = buildHref({ q, tag, view: 'calendar' })

  const renderEventCard = (event: any, isFeatured = false) => {
    const { month: monthShort = '', day: dayNum = '' } = (formatMonthDay(event.startDatetime) || {}) as any
    const isFree = event.pricing?.type === 'free'
    const eventTime = event.startDatetime ? new Date(event.startDatetime).getTime() : 0
    const isPast = eventTime > 0 && eventTime < nowMs

    const priceText = isPast
      ? 'Concluded'
      : isFree
        ? t('free')
        : eventPriceLabel(event.pricing) || t('paid')

    const stockClass = isPast
      ? 'text-slate-400 dark:text-slate-500 font-mono text-xs uppercase'
      : isFree
      ? 'text-muted-foreground'
      : 'text-alpine-600 text-base font-extrabold font-mono'

    const stockText = isPast ? 'Past Event' : isFree ? 'Free entry' : 'Available'

    return (
      <Link
        key={event.id}
        href={`/app/events/${event.slug || event.id}`}
        className={`group overflow-hidden ${isFeatured ? 'col-span-2 row-span-2 max-lg:col-span-2 h-auto' : ''}`}
      >
        <div className={`rounded-[10px] border ${isPast ? 'border-slate-300/40 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50' : 'border-alpine-500/35 bg-alpine-50/60 dark:bg-slate-900'} shadow-card hover:shadow-card-hover overflow-hidden flex flex-col transition-all duration-200 group-hover:-translate-y-0.5 ${isFeatured ? 'h-auto' : 'h-full'}`}>
          <div className="relative aspect-[4/5] bg-muted overflow-hidden shrink-0">
            <div
              className="absolute inset-0 transition-opacity duration-300 group-hover:opacity-80"
              style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.4), transparent)' }}
            />
            {getCardImageUrl(event.coverImage) ? (
              <img
                src={getCardImageUrl(event.coverImage)!}
                alt={event.title}
                className={`w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ${isPast ? 'opacity-90 grayscale-[15%] group-hover:grayscale-0' : ''}`}
              />
            ) : (
              <div
                className="w-full h-full bg-gradient-to-br from-gray-200 to-gray-300 dark:from-gray-800 dark:to-gray-900 flex items-center justify-center"
              >
                <Calendar size={48} className="opacity-20" />
              </div>
            )}

            {isPast && <PastEventOverlay label={et('past')} />}

            <div className="absolute top-2 left-2 flex flex-col items-start gap-1.5">
              <span
                className="bg-white/90 dark:bg-slate-900 text-foreground border border-alpine-500/30 text-[11px] font-mono uppercase tracking-wider rounded-[4px] px-2 py-0.5 backdrop-blur-sm shadow-xs"
              >
                {event.tags?.[0] || t('allEvents')}
              </span>
              <EventStatusBadge
                status={getEventStatus(event.startDatetime, event.endDatetime)}
                labels={{ live: et('live'), upcoming: et('upcoming'), past: et('past') }}
              />
            </div>

            <div className="absolute bottom-2 left-2 bg-white/95 dark:bg-slate-900 border border-alpine-500/25 rounded-[4px] px-2 py-1 text-xs font-semibold shadow-xs">
              <span className={`${isPast ? 'text-slate-500' : 'text-alpine-600'} uppercase text-xs font-mono font-bold`}>{monthShort}</span>
              <span className="ml-1 font-bold text-foreground font-mono">{dayNum}</span>
            </div>

            <div className="absolute top-2 right-2">
              <FavoriteButton eventId={event.id} />
            </div>
          </div>

          <div className="p-4 pb-1">
            <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground mb-1.5">
              <Calendar size={13} className={isPast ? 'text-slate-400' : 'text-alpine-600'} />
              {event.startDatetime
                ? formatEventDate(event.startDatetime, event.timezone)
                : t('tbd')}
            </div>
            <h3 className={`font-semibold tracking-tight text-foreground line-clamp-2 ${isFeatured ? 'text-2xl' : 'text-base'} ${isPast ? 'text-slate-700 dark:text-slate-200' : ''}`}>
              {event.title}
            </h3>
          </div>

          <div className="px-4 pt-2 pb-4 flex flex-col flex-1 min-h-[6.5rem] gap-2">
            {event.location?.location && (
              <p className="text-xs text-muted-foreground flex items-start gap-1.5 leading-relaxed">
                <MapPin size={13} className="shrink-0 mt-0.5 text-muted-foreground/80" />
                <span>{event.location.location}</span>
              </p>
            )}

            <div className="mt-auto pt-2.5 flex items-baseline justify-between border-t border-alpine-500/15">
              <span className={stockClass}>
                {priceText}
              </span>
              <span className="text-muted-foreground font-mono text-xs">
                {stockText}
              </span>
            </div>
          </div>
        </div>
      </Link>
    )
  }

  return (
    <div className="container py-12 space-y-10">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="space-y-4">
          <h1 className="text-4xl font-bold tracking-tight">{t('discoverEvents')}</h1>
          <p className="text-muted-foreground text-lg max-w-2xl">{t('subtitle')}</p>
        </div>

        {/* List / Calendar view switch */}
        <div className="inline-flex self-start sm:self-auto rounded-[6px] border border-alpine-500/35 bg-alpine-50/70 dark:bg-slate-900 p-1 shadow-card shrink-0">
          <Link
            href={listHref}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 h-8 rounded-[4px] text-xs font-mono uppercase tracking-wider transition-colors',
              !isCalendar
                ? 'bg-alpine-600 text-white'
                : 'text-foreground hover:bg-white dark:hover:bg-slate-800'
            )}
          >
            <List size={14} />
            List
          </Link>
          <Link
            href={calendarHref}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 h-8 rounded-[4px] text-xs font-mono uppercase tracking-wider transition-colors',
              isCalendar
                ? 'bg-alpine-600 text-white'
                : 'text-foreground hover:bg-white dark:hover:bg-slate-800'
            )}
          >
            <CalendarDays size={14} />
            Calendar
          </Link>
        </div>
      </div>

      <form action="/app/events" method="GET" className="space-y-4">
        {isCalendar && (
          <>
            <input type="hidden" name="view" value="calendar" />
            <input type="hidden" name="month" value={viewMonthKey} />
            <input type="hidden" name="date" value={selectedDayKey} />
          </>
        )}
        <EventSearchBar
          defaultValue={q || ''}
          placeholder={t('search')}
          buttonLabel={t('searchButton')}
        />

        <div className="flex gap-2 flex-wrap pt-1">
          {FILTER_TAGS.map(({ label, value }) => {
            const isActive = value === '' ? !tag : tag === value
            const href = buildHref({
              q,
              tag: value || undefined,
              view: isCalendar ? 'calendar' : undefined,
              month: isCalendar ? viewMonthKey : undefined,
            })
            return (
              <Link key={value || '__all'} href={href}>
                <Button
                  type="button"
                  variant={isActive ? 'default' : 'outline'}
                  size="sm"
                  className={cn(
                    'rounded-[4px] px-3 h-7 text-xs font-mono uppercase tracking-wider transition-all',
                    isActive
                      ? 'bg-alpine-600 hover:bg-alpine-700 text-white border-alpine-600 shadow-xs'
                      : 'border-alpine-500/30 bg-white/80 text-foreground hover:bg-alpine-50/80 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800'
                  )}
                >
                  {label}
                </Button>
              </Link>
            )
          })}
        </div>
      </form>

      {isCalendar ? (
        <>
          <p className="my-8 text-primary/70 text-sm capitalize">
            {MONTH_NAMES[viewMonth - 1]} {viewYear} ({calendarEvents.length} {calendarEvents.length === 1 ? 'Event' : 'Events'})
          </p>

          <div className="space-y-8">
            <div className="rounded-[10px] border border-alpine-500/35 bg-alpine-50/60 dark:bg-slate-900 shadow-card overflow-hidden">
              <div className="flex items-center justify-between gap-2 px-4 sm:px-6 py-3 border-b border-alpine-500/20">
                <Link
                  href={prevHref}
                  aria-label="Previous month"
                  className="w-9 h-9 rounded-[6px] border border-alpine-500/30 bg-white dark:bg-slate-800 flex items-center justify-center text-foreground hover:bg-alpine-50 dark:hover:bg-slate-700 transition-colors"
                >
                  <ChevronLeft size={18} />
                </Link>
                <div className="flex items-baseline gap-3">
                  <h2 className="text-lg sm:text-xl font-bold tracking-tight">
                    {MONTH_NAMES[viewMonth - 1]} {viewYear}
                  </h2>
                  <Link
                    href={todayHref}
                    className="text-xs font-mono uppercase tracking-wider text-alpine-600 hover:underline"
                  >
                    Today
                  </Link>
                </div>
                <Link
                  href={nextHref}
                  aria-label="Next month"
                  className="w-9 h-9 rounded-[6px] border border-alpine-500/30 bg-white dark:bg-slate-800 flex items-center justify-center text-foreground hover:bg-alpine-50 dark:hover:bg-slate-700 transition-colors"
                >
                  <ChevronRight size={18} />
                </Link>
              </div>

              <div className="grid grid-cols-7 border-b border-alpine-500/15">
                {WEEKDAYS.map((label) => (
                  <div
                    key={label}
                    className="py-2 text-center text-[11px] font-mono uppercase tracking-wider text-muted-foreground"
                  >
                    {label}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7">
                {weeks.flat().map((day, index) => {
                  if (day == null) {
                    return <div key={`empty-${index}`} className="h-14 sm:h-20 border-b border-r border-alpine-500/10" />
                  }
                  const dayKey = toDayKey(new Date(viewYear, viewMonth - 1, day))
                  const count = eventsByDay.get(dayKey)?.length ?? 0
                  const isToday = dayKey === todayKey
                  const isSelected = dayKey === selectedDayKey
                  const dayMs = new Date(viewYear, viewMonth - 1, day, 23, 59, 59).getTime()
                  const isPastDay = dayMs < nowMs

                  return (
                    <Link
                      key={dayKey}
                      href={buildHref({
                        q,
                        tag,
                        view: 'calendar',
                        month: viewMonthKey,
                        date: dayKey,
                      })}
                      aria-label={`${day} ${MONTH_NAMES[viewMonth - 1]} ${viewYear}${count > 0 ? `, ${count} ${count === 1 ? 'event' : 'events'}` : ''}`}
                      aria-current={isSelected ? 'date' : undefined}
                      className={cn(
                        'relative h-14 sm:h-20 flex items-start justify-start p-1.5 sm:p-2 border-b border-r border-alpine-500/10 transition-colors',
                        isSelected
                          ? 'bg-alpine-600 text-white'
                          : isToday
                            ? 'bg-alpine-50 dark:bg-slate-800 hover:bg-alpine-100/70 dark:hover:bg-slate-700/70'
                            : isPastDay
                              ? 'text-muted-foreground hover:bg-alpine-50/60 dark:hover:bg-slate-800/60'
                              : 'text-foreground hover:bg-alpine-50/60 dark:hover:bg-slate-800/60'
                      )}
                    >
                      <span
                        className={cn(
                          'flex items-center justify-center min-w-7 h-7 px-1 rounded-full text-xs sm:text-sm font-semibold',
                          isToday && !isSelected && 'bg-alpine-600 text-white'
                        )}
                      >
                        {day}
                      </span>
                      {count > 0 && (
                        <span
                          className={cn(
                            'absolute bottom-1.5 right-1.5 min-w-5 h-5 px-1 rounded-full text-[10px] font-bold flex items-center justify-center',
                            isSelected
                              ? 'bg-white text-alpine-700'
                              : 'bg-alpine-600 text-white'
                          )}
                        >
                          {count > 99 ? '99+' : count}
                        </span>
                      )}
                    </Link>
                  )
                })}
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex items-baseline justify-between gap-4">
                <h3 className="text-lg font-semibold tracking-tight">
                  {selectedDate.toLocaleDateString('en-GB', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                </h3>
                <span className="text-xs font-mono uppercase tracking-wider text-muted-foreground shrink-0">
                  {selectedDayEvents.length} {selectedDayEvents.length === 1 ? 'Event' : 'Events'}
                </span>
              </div>

              {selectedDayEvents.length === 0 ? (
                <p className="rounded-[10px] border border-dashed border-alpine-500/35 bg-alpine-50/40 dark:bg-slate-900/50 px-4 py-8 text-center text-sm text-muted-foreground">
                  No events on this day.
                </p>
              ) : (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
                  {selectedDayEvents.map((event: any) => renderEventCard(event))}
                </div>
              )}
            </div>

            {calendarEvents.length === 0 && (
              <EventAlertFallback
                currentQuery={q}
                currentTag={tag}
                isFiltered={isFiltered}
              />
            )}
          </div>
        </>
      ) : (
        <>
          <p className="my-8 text-primary/70 text-sm capitalize">
            Community Events Directory ({unifiedEvents.length} Total)
          </p>

          {events.length === 0 ? (
            <div className="py-6">
              <EventAlertFallback
                currentQuery={q}
                currentTag={tag}
                isFiltered={isFiltered}
              />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
                {unifiedEvents.map((event: any) => renderEventCard(event, event.id === featuredEvent?.id))}
              </div>

              {/* Drop Alerts & Organiser CTA Banner */}
              <div className="pt-6">
                <EventAlertFallback
                  currentQuery={q}
                  currentTag={tag}
                  isFiltered={isFiltered}
                />
              </div>

              {totalPages > 1 && (
                <div className="flex justify-center gap-4 pt-8">
                  {current > 1 && (
                    <Link href={`/app/events?page=${current - 1}${q ? `&q=${q}` : ''}${tag ? `&tag=${tag}` : ''}`}>
                      <Button variant="outline">{t('previous')}</Button>
                    </Link>
                  )}
                  <span className="flex items-center text-muted-foreground">
                    {t('pageOf', { page: current, totalPages })}
                  </span>
                  {current < totalPages && (
                    <Link href={`/app/events?page=${current + 1}${q ? `&q=${q}` : ''}${tag ? `&tag=${tag}` : ''}`}>
                      <Button variant="outline">{t('next')}</Button>
                    </Link>
                  )}
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  )
}

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Events | Afno Events',
    description: 'Discover events happening near you',
  }
}
