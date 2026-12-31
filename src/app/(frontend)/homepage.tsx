import { Button } from '@/components/ui/button'
import { ArrowRight, BarChart3, Calendar, CheckCircle2, Clock, Link2, MapPin, Megaphone, MessageCircle, PlayCircle, Plus, QrCode, Search, ShieldCheck, Sparkles, TrendingUp, Users, Wallet } from 'lucide-react'
import configPromise from '@payload-config'
import { getPayload } from 'payload'
import Link from 'next/link'
import { getCardImageUrl } from '@/utilities/getCardImageUrl'
import { eventPriceLabel } from '@/utilities/pricing'
import { APP_STORE_URL } from '@/utilities/constants'
import { NewsletterSection } from '@/components/NewsletterSection'
import { Reveal } from '@/components/Reveal'
import { Afno3DPass } from './afno-3d-pass'
import { Afno3DCalendar } from './afno-3d-calendar'
import { HowItWorksModal } from './how-it-works-modal'

const SECTION_BORDER = 'border-b border-alpine-200 dark:border-slate-800'

export default async function HomePage() {
  const payload = await getPayload({ config: configPromise })

  // 1. Fetch only enabled events
  const result = await payload.find({
    collection: 'events',
    where: {
      enabled: { equals: true },
      approvalStatus: { equals: 'approved' },
    },
    limit: 30,
    depth: 1,
    sort: 'startDatetime',
  })

  const allEvents = result.docs as any[]
  const nowMs = Date.now()

  // Helper to check whether an event is bookable (not expired and isBookable !== false)
  const isEventBookable = (ev: any) => {
    const eventTime = ev.startDatetime ? new Date(ev.startDatetime).getTime() : 0
    const isExpired = eventTime > 0 && eventTime < nowMs
    const bookableFlag = ev.isBookable ?? true
    return !isExpired && bookableFlag
  }

  // Helper to check whether an event is expired
  const isEventExpired = (ev: any) => {
    const eventTime = ev.startDatetime ? new Date(ev.startDatetime).getTime() : 0
    return eventTime > 0 && eventTime < nowMs
  }

  // Sort events chronologically: nearest upcoming first
  const sortedEvents = [...allEvents].sort((a, b) => {
    const timeA = a.startDatetime ? new Date(a.startDatetime).getTime() : Infinity
    const timeB = b.startDatetime ? new Date(b.startDatetime).getTime() : Infinity
    return timeA - timeB
  })

  // Upcoming bookable events (future + isBookable: true)
  const upcomingBookableEvents = sortedEvents.filter(isEventBookable)

  // Spotlight shows strictly the NEAREST BOOKABLE event (fallback to first event if none bookable)
  const featuredEvent = upcomingBookableEvents[0] || sortedEvents[0]
  const marqueeEvents = sortedEvents

  const featuredCover = featuredEvent ? getCardImageUrl(featuredEvent.coverImage) : null
  const featuredIsBookable = featuredEvent ? isEventBookable(featuredEvent) : false
  const featuredIsExpired = featuredEvent ? isEventExpired(featuredEvent) : false

  return (
    <div className="flex flex-col min-h-screen overflow-x-hidden bg-white dark:bg-slate-950 selection:bg-primary selection:text-white">

      {/* Inline CSS animation for the infinite marquee */}
      <style>{`
        @keyframes marqueeScroll {
          0% { transform: translateX(0%); }
          100% { transform: translateX(-50%); }
        }
        .animate-marquee-track {
          display: flex;
          width: max-content;
          animation: marqueeScroll 45s linear infinite;
        }
        .animate-marquee-track:hover {
          animation-play-state: paused;
        }
      `}</style>

      {/* 1. Hero: headline, search, metrics and the 3D Afno VIP Pass */}
      <section className={`relative ${SECTION_BORDER} overflow-hidden pt-8 pb-16 lg:py-20 bg-white dark:bg-slate-950`}>
        {/* Subtle Ambient Radial Brand Glows */}
        <div className="absolute top-1/4 left-1/4 -translate-x-1/2 -translate-y-1/2 w-[550px] h-[550px] bg-alpine-500/10 rounded-full blur-[150px] pointer-events-none -z-10" />
        <div className="absolute bottom-10 right-10 w-[450px] h-[450px] bg-alpine-500/5 rounded-full blur-[140px] pointer-events-none -z-10" />

        <div className="container px-4 sm:px-6">
          <Reveal variant="stagger" className="flex flex-col items-center text-center max-w-4xl mx-auto space-y-8">

            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-alpine-50 dark:bg-alpine-950 border border-alpine-200 dark:border-alpine-800 text-alpine-700 dark:text-alpine-300 text-xs font-mono font-bold uppercase tracking-wider">
              <span className="w-2 h-2 rounded-full bg-alpine-500 animate-pulse" />
              Official Digital Ticketing & Verified Passes
            </div>

            <div className="space-y-4">
              <h1 className="text-4xl sm:text-6xl font-sans font-black tracking-tight leading-[1.08] text-slate-900 dark:text-slate-100">
                Elevate Your Events. <br />
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-alpine-600 via-rose-500 to-alpine-500">
                  Connect the <span className="community-red">Community</span>.
                </span>
              </h1>
              <p className="text-base sm:text-lg text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl font-sans mx-auto">
                Bringing Nepali concerts, cultural festivals, live sports, and community gatherings across the UK into one verified, transparent pass platform.
              </p>
            </div>

            {/* Integrated Search Box — light blush background with white inputs */}
            <div className="space-y-3 w-full max-w-2xl">
              <form action="/app/events" method="GET" className="bg-alpine-50 dark:bg-slate-900 border border-alpine-200 dark:border-slate-700 p-2 rounded-[8px] shadow-card flex flex-col sm:flex-row gap-2">
                <div className="flex-1 flex items-center px-3 gap-2 bg-white dark:bg-slate-800 rounded-[6px] border border-alpine-200 dark:border-slate-700 py-1.5 sm:py-0">
                  <Search className="text-alpine-600 dark:text-alpine-400 w-4 h-4 flex-shrink-0" />
                  <input
                    type="text"
                    name="q"
                    placeholder="Search artist, festival, or venue..."
                    className="bg-transparent text-xs sm:text-sm w-full border-0 outline-none focus:outline-none focus:ring-0 focus:border-0 p-0 h-9 placeholder:text-slate-400 text-slate-900 dark:text-slate-100 shadow-none ring-0 appearance-none font-sans"
                  />
                </div>
                <div className="w-full sm:w-44 flex items-center px-3 gap-2 bg-white dark:bg-slate-800 rounded-[6px] border border-alpine-200 dark:border-slate-700 py-1.5 sm:py-0">
                  <MapPin className="text-alpine-600 dark:text-alpine-400 w-3.5 h-3.5 flex-shrink-0" />
                  <select name="city" className="bg-transparent text-xs w-full border-0 outline-none focus:outline-none focus:ring-0 focus:border-0 text-slate-800 dark:text-slate-200 cursor-pointer appearance-none shadow-none ring-0 font-sans">
                    <option value="" className="bg-white dark:bg-slate-900">All UK Cities</option>
                    <option value="London" className="bg-white dark:bg-slate-900">London</option>
                    <option value="Aldershot" className="bg-white dark:bg-slate-900">Aldershot</option>
                    <option value="Reading" className="bg-white dark:bg-slate-900">Reading</option>
                    <option value="Wembley" className="bg-white dark:bg-slate-900">Wembley</option>
                    <option value="Farnborough" className="bg-white dark:bg-slate-900">Farnborough</option>
                    <option value="Ashford" className="bg-white dark:bg-slate-900">Ashford</option>
                  </select>
                </div>
                <Button type="submit" className="bg-alpine-600 hover:bg-alpine-700 text-white font-mono font-bold text-xs px-6 py-2.5 rounded-[6px] shadow-trail hover:shadow-card-hover transition-all flex-shrink-0 h-10">
                  Find Events
                </Button>
              </form>

              {/* Interactive Quick City Filter Tag Bar */}
              <div className="flex items-center justify-center gap-1.5 flex-wrap pt-0.5">
                <span className="text-[11px] font-mono uppercase text-muted-foreground tracking-wider mr-1">
                  Popular:
                </span>
                {[
                  { name: 'London', query: 'London' },
                  { name: 'Aldershot', query: 'Aldershot' },
                  { name: 'Reading', query: 'Reading' },
                  { name: 'Wembley', query: 'Wembley' },
                  { name: 'Farnborough', query: 'Farnborough' },
                ].map((city) => (
                  <Link
                    key={city.name}
                    href={`/app/events?q=${encodeURIComponent(city.query)}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[4px] bg-white dark:bg-slate-800 hover:bg-alpine-50 dark:hover:bg-slate-700 border border-alpine-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:text-alpine-600 dark:hover:text-alpine-400 font-mono text-[11px] tracking-wide transition-all shadow-xs"
                  >
                    <MapPin size={10} className="text-alpine-500" />
                    {city.name}
                  </Link>
                ))}
              </div>

              {/* Secondary organiser nudge */}
              <p className="text-xs text-slate-500 dark:text-slate-400 font-sans pt-1">
                Hosting an event?{' '}
                <Link
                  href="/organiser/register"
                  className="font-semibold text-alpine-600 dark:text-alpine-400 hover:text-alpine-700 dark:hover:text-alpine-300 underline underline-offset-4"
                >
                  Start listing free →
                </Link>
              </p>
            </div>

            {/* Verified Metrics Strip */}
            <div className="grid grid-cols-3 gap-8 sm:gap-14 pt-4 border-t border-slate-200 dark:border-slate-800 w-full max-w-xl">
              <div>
                <div className="text-2xl sm:text-3xl font-black font-mono tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">{marqueeEvents.length}+</div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 uppercase font-semibold mt-0.5">Live Events</div>
              </div>
              <div>
                <div className="text-2xl sm:text-3xl font-black font-mono tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">8</div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 uppercase font-semibold mt-0.5">UK Cities</div>
              </div>
              <div>
                <div className="text-2xl sm:text-3xl font-black font-mono tracking-tight text-alpine-600 dark:text-alpine-400 tabular-nums">0%</div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 uppercase font-semibold mt-0.5">Listing Fee</div>
              </div>
            </div>

            {/* 3D Interactive Holographic Brand Pass Showcase */}
            <div className="w-full pt-4">
              <Afno3DPass />
            </div>

          </Reveal>
        </div>
      </section>

      {/* 2. Trending: infinite poster marquee */}
      <section className={`py-14 overflow-hidden relative ${SECTION_BORDER} group bg-white dark:bg-slate-950`}>

        <Reveal className="container px-4 sm:px-6 mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-alpine-600 dark:text-alpine-400 text-xs font-mono font-bold uppercase tracking-wider mb-1">
              <Sparkles size={14} />
              Live &amp; Upcoming Events
            </div>
            <h2 className="text-3xl font-sans font-black tracking-tight text-slate-900 dark:text-slate-100">Trending Across the UK</h2>
          </div>
          <Link href="/app/events">
            <Button variant="ghost" className="text-xs font-mono font-semibold text-alpine-600 dark:text-alpine-400 hover:text-alpine-700 hover:bg-alpine-50 dark:hover:bg-slate-800 rounded-[4px] group">
              Browse Full Catalog
              <ArrowRight size={14} className="ml-1 group-hover:translate-x-1 transition-transform" />
            </Button>
          </Link>
        </Reveal>

        {/* Subtle Edge Mask Gradients */}
        <div className="absolute top-16 bottom-0 left-0 w-24 sm:w-40 bg-gradient-to-r from-white dark:from-slate-950 via-white/80 dark:via-slate-950 to-transparent z-20 pointer-events-none" />
        <div className="absolute top-16 bottom-0 right-0 w-24 sm:w-40 bg-gradient-to-l from-white dark:from-slate-950 via-white/80 dark:via-slate-950 to-transparent z-20 pointer-events-none" />

        {/* Infinite Moving Marquee Track */}
        <div className="animate-marquee-track gap-5 pl-6">

          {/* Repeat set 3x to guarantee seamless infinite movement across all viewport sizes */}
          {[...marqueeEvents, ...marqueeEvents, ...marqueeEvents].map((event: any, idx: number) => {
            const coverUrl = getCardImageUrl(event.coverImage)
            const bookable = isEventBookable(event)
            const expired = isEventExpired(event)

            return (
              <Link
                key={`${event.id}-${idx}`}
                href={`/app/events/${event.slug || event.id}`}
                className="w-64 sm:w-72 h-[380px] sm:h-[420px] rounded-[10px] overflow-hidden shrink-0 relative group shadow-card transition-all duration-300 cursor-pointer border border-alpine-200 dark:border-slate-700 hover:border-alpine-500 hover:shadow-card-hover hover:scale-[1.02]"
              >
                {/* Full-bleed poster image */}
                {coverUrl ? (
                  <img
                    src={coverUrl}
                    alt={event.title}
                    className={`w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 ${expired ? 'grayscale contrast-75 opacity-60' : ''}`}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-alpine-50 dark:bg-slate-900">
                    <Calendar className="w-12 h-12 text-alpine-200 dark:text-alpine-900" />
                  </div>
                )}

                {/* Dark gradient scrim at the bottom (matches screenshot gradient) */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/40 to-transparent p-5 flex flex-col justify-end pointer-events-none" />

                {/* Bottom-aligned text content */}
                <div className="absolute inset-x-0 bottom-0 p-5 space-y-1 text-left z-10">
                  {/* Meta line: Date • Location in bright alpine crimson */}
                  <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-alpine-400 drop-shadow-md">
                    <span>
                      {event.startDatetime
                        ? new Date(event.startDatetime).toLocaleDateString('en-GB', {
                            day: 'numeric',
                            month: 'short',
                          }).toUpperCase()
                        : 'UPCOMING'}
                    </span>
                    {event.location?.location && (
                      <>
                        <span> • </span>
                        <span>{event.location.location.split(',')[0].toUpperCase()}</span>
                      </>
                    )}
                  </div>

                  {/* High-contrast bold title */}
                  <h3 className="text-lg font-sans font-black text-white leading-tight drop-shadow-md group-hover:text-gray-200 transition-colors line-clamp-2">
                    {event.title}
                  </h3>

                  {/* Clean unbadged price or status text */}
                  <div className="pt-1 flex items-center justify-between border-t border-white/10">
                    <span className="text-xs font-mono font-bold text-gray-200 drop-shadow-sm">
                      {expired
                        ? 'Expired'
                        : eventPriceLabel(event.pricing)}
                    </span>

                    {bookable && (
                      <span className="text-[10px] font-mono font-bold text-emerald-400 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        Book →
                      </span>
                    )}
                  </div>
                </div>

                {/* Subtle top badge if expired */}
                {expired && (
                  <div className="absolute top-3 right-3 bg-black/80 backdrop-blur-md text-slate-300 text-[10px] font-mono px-2 py-0.5 rounded-[3px] border border-white/10">
                    Past
                  </div>
                )}
              </Link>
            )
          })}

        </div>
      </section>

      {/* 3. Explore by date: interactive 3D wall calendar */}
      <section className={`py-14 relative ${SECTION_BORDER} bg-white dark:bg-slate-950`}>
        <div className="container px-4 sm:px-6">
          <Reveal>
            <Afno3DCalendar events={sortedEvents} />
          </Reveal>
        </div>
      </section>

      {/* 4. Host Your Event: 3-step strip */}
      <section className={`py-16 lg:py-20 bg-white dark:bg-slate-950 ${SECTION_BORDER}`}>
        <div className="container px-4 sm:px-6">
          <div className="rounded-[16px] border border-alpine-200 dark:border-slate-800 bg-alpine-50 dark:bg-slate-900 shadow-card p-6 sm:p-10 lg:p-12">
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.55fr] gap-10 lg:gap-12 items-center">
              {/* Left: pitch + actions */}
              <Reveal className="space-y-5">
                <div className="text-[11px] font-mono font-bold uppercase tracking-widest text-alpine-600 dark:text-alpine-400">
                  Host Your Event With Afno Events
                </div>
                <h2 className="text-3xl sm:text-4xl font-sans font-black tracking-tight leading-[1.1] text-slate-900 dark:text-slate-100">
                  Created for Community Builders.{' '}
                  <br />
                  Built for Sell-Outs.
                </h2>
                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed font-sans max-w-xl">
                  Create your event, sell tickets with zero friction, and reach 16,000+ UK Nepalese attendees. Every event is reviewed by our admin team before it goes live. Made for concerts, club nights, festivals, and local meets.
                </p>
                <div className="flex flex-col sm:flex-row gap-3 pt-1">
                  <Link href="/organiser/register">
                    <Button
                      size="lg"
                      className="w-full sm:w-auto rounded-[8px] bg-alpine-600 text-white hover:bg-alpine-700 font-sans font-bold text-sm px-7 py-3 shadow-trail hover:shadow-card transition-all"
                    >
                      Start Listing Free
                    </Button>
                  </Link>
                  <HowItWorksModal />
                </div>
              </Reveal>

              {/* Right: three steps with mini illustrations */}
              <Reveal variant="stagger" offset={1} className="grid grid-cols-1 sm:grid-cols-3 gap-8 sm:gap-5">
                {/* Step 1: Create in 2 Mins */}
                <div className="relative flex flex-col items-center text-center">
                  <div className="w-full h-36 rounded-[12px] border border-alpine-200 dark:border-slate-700 bg-alpine-50 dark:bg-slate-800 flex items-center justify-center overflow-hidden">
                    <div className="w-[132px] rounded-[10px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xs p-2.5 space-y-1.5">
                      <div className="text-[9px] font-bold text-slate-800 dark:text-slate-100">Create an Event</div>
                      <div className="h-1.5 w-3/4 rounded-full bg-slate-200 dark:bg-slate-700" />
                      <div className="h-4 rounded-[4px] border border-slate-200 dark:border-slate-700 flex items-center px-1.5 text-[7px] whitespace-nowrap text-slate-500 dark:text-slate-400">
                        General Admission · £15.00
                      </div>
                      <div className="flex justify-end">
                        <span className="inline-flex items-center justify-center w-5 h-4 rounded-[4px] bg-alpine-600 text-white">
                          <Plus size={10} />
                        </span>
                      </div>
                    </div>
                  </div>
                  <ArrowRight
                    size={16}
                    className="hidden sm:block absolute top-[68px] -right-3.5 text-muted-foreground/60"
                    aria-hidden="true"
                  />
                  <h3 className="mt-4 text-sm sm:text-base font-sans font-bold text-slate-900 dark:text-slate-100">
                    1. Create in 2 Mins
                  </h3>
                  <p className="mt-1 text-xs sm:text-[13px] text-slate-600 dark:text-slate-400 leading-relaxed font-sans">
                    Easy event setup with custom ticket tiers, zero hidden fees, and a quick admin review before it goes live.
                  </p>
                </div>

                {/* Step 2: Promote to 16,000+ */}
                <div className="relative flex flex-col items-center text-center">
                  <div className="w-full h-36 rounded-[12px] border border-alpine-200 dark:border-slate-700 bg-alpine-50 dark:bg-slate-800 flex items-center justify-center overflow-hidden px-3">
                    <div className="w-full max-w-[150px] space-y-2">
                      <div className="flex items-center justify-between gap-2 rounded-[8px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xs px-2 py-1.5">
                        <div className="flex items-center gap-1.5">
                          <Megaphone size={12} className="text-alpine-600 shrink-0" />
                          <div className="text-left leading-tight">
                            <div className="text-[9px] font-bold text-slate-800 dark:text-slate-100">10,000+</div>
                            <div className="text-[7px] text-slate-500 dark:text-slate-400">attendees reached</div>
                          </div>
                        </div>
                        <TrendingUp size={14} className="text-alpine-600 shrink-0" />
                      </div>
                      <div className="flex items-center gap-1.5 rounded-[8px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xs px-2 py-1.5 w-[85%]">
                        <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-alpine-600 text-white shrink-0">
                          <PlayCircle size={12} />
                        </span>
                        <div className="text-left leading-tight">
                          <div className="text-[9px] font-bold text-slate-800 dark:text-slate-100">Viral Growth</div>
                          <div className="text-[7px] text-slate-500 dark:text-slate-400">Viral growth in community</div>
                        </div>
                      </div>
                    </div>
                  </div>
                  <ArrowRight
                    size={16}
                    className="hidden sm:block absolute top-[68px] -right-3.5 text-muted-foreground/60"
                    aria-hidden="true"
                  />
                  <h3 className="mt-4 text-sm sm:text-base font-sans font-bold text-slate-900 dark:text-slate-100">
                    2. Promote to 16,000+
                  </h3>
                  <p className="mt-1 text-xs sm:text-[13px] text-slate-600 dark:text-slate-400 leading-relaxed font-sans">
                    Instant exposure to the active UK Nepalese event community.
                  </p>
                </div>

                {/* Step 3: Scan at the Door */}
                <div className="relative flex flex-col items-center text-center">
                  <div className="w-full h-36 rounded-[12px] border border-alpine-200 dark:border-slate-700 bg-alpine-50 dark:bg-slate-800 flex items-center justify-center overflow-hidden">
                    <div className="relative flex items-center">
                      {/* Wallet pass card behind the phone */}
                      <div className="w-16 h-11 rounded-[6px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xs overflow-hidden -mr-5 z-0">
                        <div className="h-2.5 bg-gradient-to-r from-amber-400 via-rose-400 to-alpine-600" />
                        <div className="flex items-center gap-1 px-1.5 pt-1">
                          <Wallet size={9} className="text-alpine-600 dark:text-alpine-400" />
                          <div className="h-1 w-6 rounded-full bg-slate-200 dark:bg-slate-700" />
                        </div>
                      </div>
                      {/* Phone frame with QR */}
                      <div className="relative z-10 w-14 h-24 rounded-[10px] bg-slate-900 dark:bg-black border-[3px] border-slate-800 dark:border-slate-700 shadow-card flex flex-col items-center justify-center gap-1">
                        <QrCode size={26} className="text-white" />
                        <div className="h-1 w-6 rounded-full bg-white/40" />
                      </div>
                    </div>
                  </div>
                  <h3 className="mt-4 text-sm sm:text-base font-sans font-bold text-slate-900 dark:text-slate-100">
                    3. Scan at the Door
                  </h3>
                  <p className="mt-1 text-xs sm:text-[13px] text-slate-600 dark:text-slate-400 leading-relaxed font-sans">
                    Integrated Apple Wallet support &amp; instant QR check-in on arrival.
                  </p>
                </div>
              </Reveal>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Sell-out engine: growth, checkout and analytics */}
      <section className={`py-16 lg:py-20 bg-white dark:bg-slate-950 ${SECTION_BORDER}`}>
        <div className="container px-4 sm:px-6">
          <Reveal className="text-center max-w-3xl mx-auto space-y-4">
            <span className="inline-flex items-center px-3.5 py-1 rounded-full bg-alpine-50 dark:bg-alpine-950 border border-alpine-200 dark:border-alpine-800 text-alpine-700 dark:text-alpine-300 text-[11px] font-mono font-bold uppercase tracking-widest">
              The All-in-One Sell-Out Engine for UK Nepalese Events
            </span>
            <h2 className="text-3xl sm:text-5xl font-sans font-black tracking-tight leading-[1.1]">
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-alpine-700 via-alpine-600 to-alpine-500">
                We Don&apos;t Just List Events.
              </span>
              <br />
              <span className="text-slate-900 dark:text-slate-100">We Sell Them Out.</span>
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed font-sans max-w-2xl mx-auto">
              Tap into 16,000+ active event-goers, unlock viral ambassador sales, and pack your venue with zero friction.
            </p>
          </Reveal>

          <Reveal variant="stagger" className="grid grid-cols-1 lg:grid-cols-3 gap-10 lg:gap-6 mt-12 items-start">

            {/* Column 1: Ambassador growth engine */}
            <div className="flex flex-col items-center">
              <h3 className="text-center text-base sm:text-lg font-sans font-bold text-slate-900 dark:text-slate-100 leading-snug mb-5">
                1. Multiplier Growth Engine
                <span className="block text-sm font-semibold text-slate-600 dark:text-slate-400">(Viral Referral Loops)</span>
              </h3>
              <div className="relative w-full max-w-sm rounded-[16px] border border-alpine-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-card p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-sans font-bold text-slate-800 dark:text-slate-100">
                  <Users size={15} className="text-alpine-600 dark:text-alpine-400" />
                  Ambassador dashboard
                </div>

                <div className="rounded-[10px] border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 space-y-2">
                  <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Promo Team Leaderboard
                  </div>
                  {[
                    { name: 'Sujit K.', initials: 'SK', sold: 42 },
                    { name: 'Priya T.', initials: 'PT', sold: 38 },
                    { name: 'DJ Milan', initials: 'DM', sold: 29 },
                  ].map((row) => (
                    <div key={row.name} className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-alpine-600 text-white text-[9px] font-mono font-bold flex items-center justify-center">
                          {row.initials}
                        </span>
                        <span className="text-[11px] font-sans font-semibold text-slate-800 dark:text-slate-100">{row.name}</span>
                      </div>
                      <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">{row.sold} sold</span>
                    </div>
                  ))}
                </div>

                <div className="rounded-[10px] border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 space-y-2">
                  <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Unique Referral Links
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-[6px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 pl-2.5 pr-1 py-1">
                    <span className="text-[11px] font-mono text-slate-700 dark:text-slate-300 truncate">afnoevents.co.uk/ref/sujit</span>
                    <span className="w-6 h-6 rounded-[4px] bg-alpine-600 text-white flex items-center justify-center shrink-0">
                      <Link2 size={12} />
                    </span>
                  </div>
                  <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">
                    14 Active Ambassadors · 2,450+ clicks · 214 Tickets Sold
                  </div>
                </div>

                <div className="flex items-center gap-2 rounded-[10px] border border-alpine-200 dark:border-slate-700 bg-alpine-50 dark:bg-slate-800 px-3 py-2">
                  <TrendingUp size={15} className="text-alpine-600 dark:text-alpine-400 shrink-0" />
                  <div className="leading-tight">
                    <div className="text-[11px] font-sans font-bold text-slate-900 dark:text-slate-100">+24% ticket lift</div>
                    <div className="text-[9px] font-sans text-slate-500 dark:text-slate-400">via group chat sharing</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Column 2: Scarcity and fast checkout phone demo */}
            <div className="flex flex-col items-center">
              <h3 className="text-center text-base sm:text-lg font-sans font-bold text-slate-900 dark:text-slate-100 leading-snug mb-5">
                2. Built-in Scarcity &amp;
                <span className="block">Fast Checkout</span>
              </h3>
              <div className="w-full max-w-[250px] rounded-[36px] border-[6px] border-slate-900 dark:border-slate-700 bg-slate-900 p-1.5 shadow-card">
                <div className="rounded-[28px] bg-white dark:bg-slate-900 p-2.5 space-y-2 overflow-hidden">
                  <div className="flex items-center justify-between px-1 text-[8px] font-mono font-bold text-slate-700 dark:text-slate-300">
                    <span>9:41</span>
                    <span className="w-10 h-1.5 rounded-full bg-slate-900 dark:bg-slate-600" />
                  </div>

                  <div className="flex items-center justify-center gap-1.5">
                    <span className="w-5 h-5 rounded-[5px] bg-alpine-600 text-white text-[8px] font-black flex items-center justify-center">A</span>
                    <span className="text-[11px] font-sans font-black text-slate-900 dark:text-slate-100">AfnoEvent</span>
                  </div>

                  <div className="rounded-[8px] bg-alpine-50 dark:bg-alpine-950 border border-alpine-200 dark:border-alpine-800 px-2 py-1.5 text-center">
                    <div className="text-[10px] font-sans font-black text-alpine-700 dark:text-alpine-300">87% SOLD OUT</div>
                    <div className="text-[8px] font-sans text-slate-600 dark:text-slate-400">14 Early Bird tickets remaining</div>
                  </div>

                  <div className="flex items-center gap-2 rounded-[8px] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xs px-2 py-1.5">
                    <Wallet size={14} className="text-alpine-600 dark:text-alpine-400 shrink-0" />
                    <div className="leading-tight text-left">
                      <div className="text-[9px] font-sans font-bold text-slate-900 dark:text-slate-100">One-tap Checkout</div>
                      <div className="text-[7px] font-sans text-slate-500 dark:text-slate-400">Apple Pay / Google Pay</div>
                      <div className="text-[7px] font-sans text-slate-500 dark:text-slate-400">Instant Ticket Delivery</div>
                    </div>
                  </div>

                  <div className="rounded-[12px] bg-slate-900 dark:bg-slate-950 border border-slate-800 px-2 py-3 flex flex-col items-center gap-1.5">
                    <QrCode size={56} className="text-white" />
                    <div className="text-[8px] font-sans font-semibold text-slate-300">Pass added to Wallet</div>
                  </div>

                  <div className="flex items-center gap-2 rounded-[8px] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xs px-2 py-1.5">
                    <MessageCircle size={14} className="text-emerald-600 shrink-0" />
                    <div className="leading-tight text-left">
                      <div className="text-[9px] font-sans font-bold text-slate-900 dark:text-slate-100">Ticket purchased!</div>
                      <div className="text-[7px] font-sans text-slate-500 dark:text-slate-400">Sent link to WhatsApp group</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Column 3: Sales and demand analytics */}
            <div className="flex flex-col items-center">
              <h3 className="text-center text-base sm:text-lg font-sans font-bold text-slate-900 dark:text-slate-100 leading-snug mb-5">
                3. Real-Time Sales &amp;
                <span className="block">Demand Analytics</span>
              </h3>
              <div className="relative w-full max-w-sm rounded-[16px] border border-alpine-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-card p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-sans font-bold text-slate-800 dark:text-slate-100">
                  <CheckCircle2 size={15} className="text-alpine-600 dark:text-alpine-400" />
                  Creator Dashboard
                </div>

                <div className="rounded-[10px] border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 flex items-end justify-between gap-3">
                  <div>
                    <div className="text-xl font-mono font-black tracking-tight text-slate-900 dark:text-slate-100">£18,450</div>
                    <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">Gross Sales</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-mono font-bold text-emerald-600 dark:text-emerald-400">+18%</div>
                    <div className="text-[9px] font-sans text-slate-500 dark:text-slate-400">vs. last event</div>
                  </div>
                </div>

                <div className="relative rounded-[10px] border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 space-y-2">
                  <span className="absolute -top-2 right-3 rounded-[4px] bg-alpine-600 text-white text-[9px] font-mono font-bold uppercase tracking-wider px-1.5 py-0.5 -rotate-3">
                    Sell Out
                  </span>
                  <div className="flex items-center justify-between text-[11px] font-sans font-bold text-slate-900 dark:text-slate-100">
                    <span>1,240 / 1,250 Sold</span>
                    <span className="font-mono text-alpine-600 dark:text-alpine-400">99%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full w-[99%] rounded-full bg-alpine-600" />
                  </div>
                </div>

                <div className="rounded-[10px] border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 space-y-2">
                  <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <BarChart3 size={12} className="text-alpine-600 dark:text-alpine-400" />
                    Cumulative Sales
                  </div>
                  <svg viewBox="0 0 200 70" className="w-full h-16" role="img" aria-label="Cumulative sales growth chart">
                    <path d="M0 62 C 50 58, 110 46, 150 24 S 185 6, 200 4 L200 70 L0 70 Z" fill="#fecdd3" />
                    <path d="M0 62 C 50 58, 110 46, 150 24 S 185 6, 200 4" fill="none" stroke="#be123c" strokeWidth="2.5" strokeLinecap="round" />
                    <circle cx="200" cy="4" r="3.5" fill="#be123c" />
                  </svg>
                  <div className="flex justify-between text-[9px] font-mono text-slate-500 dark:text-slate-400">
                    <span>£0</span>
                    <span>Sales window</span>
                    <span>£50K</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 rounded-[10px] border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-[11px] font-sans font-semibold text-slate-800 dark:text-slate-100">
                  <Clock size={14} className="text-alpine-600 dark:text-alpine-400 shrink-0" />
                  Door Scan: 3.2 seconds/person
                </div>
              </div>
            </div>
          </Reveal>

          {/* Benefits and call to action */}
          <Reveal variant="stagger" offset={1} className="grid grid-cols-1 lg:grid-cols-[1fr_1.1fr] gap-5 mt-10 items-stretch">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[
                { icon: Users, value: '16,000+', label: 'UK Community Reach' },
                { icon: Wallet, value: '0%', label: 'Hidden Buyer Fees' },
                { icon: Clock, value: 'Next-Day', label: 'Payouts' },
                { icon: Link2, value: 'Trackable', label: 'Ambassador Links' },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-center gap-3 rounded-[12px] border border-alpine-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-card px-4 py-4"
                >
                  <span className="w-9 h-9 rounded-[8px] bg-alpine-50 dark:bg-alpine-950 border border-alpine-200 dark:border-alpine-800 text-alpine-600 dark:text-alpine-400 flex items-center justify-center shrink-0">
                    <item.icon size={16} />
                  </span>
                  <div className="leading-tight">
                    <div className="text-sm font-sans font-black text-slate-900 dark:text-slate-100">{item.value}</div>
                    <div className="text-[11px] font-sans text-slate-500 dark:text-slate-400">{item.label}</div>
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-[16px] border border-alpine-200 dark:border-slate-800 bg-alpine-50 dark:bg-slate-900 shadow-card p-6 sm:p-8 flex flex-col justify-center gap-3">
              <h3 className="text-xl sm:text-2xl font-sans font-black tracking-tight text-slate-900 dark:text-slate-100">
                Ready to Pack Your Next Event?
              </h3>
              <p className="text-sm font-sans text-slate-600 dark:text-slate-400 leading-relaxed">
                Sign up, create your event, and start selling in minutes. Every listing is checked by our admin team before it goes live.
              </p>
              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <Link href="/organiser/register">
                  <Button
                    size="lg"
                    className="w-full sm:w-auto rounded-[8px] bg-alpine-600 text-white hover:bg-alpine-700 font-sans font-bold text-sm px-6 py-3 shadow-trail hover:shadow-card transition-all"
                  >
                    Launch Your Event in 2 Mins
                  </Button>
                </Link>
                <Link href="/contact">
                  <Button
                    size="lg"
                    variant="outline"
                    className="w-full sm:w-auto rounded-[8px] border-alpine-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-alpine-50 dark:hover:bg-slate-700 font-sans font-bold text-sm px-6 py-3"
                  >
                    Request Demo
                  </Button>
                </Link>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* 6. For fans and organisers */}
      <section className={`py-16 lg:py-20 bg-white dark:bg-slate-950 ${SECTION_BORDER}`}>
        <div className="container px-4 sm:px-6">
          <Reveal variant="stagger" className="grid grid-cols-1 lg:grid-cols-2 gap-8">

            {/* FOR COMMUNITY & FANS */}
            <div className="h-full">
              <div className="h-full bg-alpine-50 dark:bg-slate-900 border border-alpine-200 dark:border-slate-800 p-8 sm:p-10 rounded-[12px] flex flex-col justify-between space-y-8 shadow-card hover:shadow-card-hover hover:border-alpine-500 transition-all">
                <div className="space-y-4">
                  <span className="text-xs uppercase font-mono tracking-widest text-alpine-600 dark:text-alpine-400 font-bold flex items-center gap-2">
                    <QrCode size={16} />
                    FOR COMMUNITY &amp; FANS
                  </span>
                  <h3 className="text-2xl sm:text-3xl font-sans font-black tracking-tight text-slate-900 dark:text-slate-100">
                    Get passes straight to your Apple Wallet.
                  </h3>
                  <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed font-sans">
                    Never search through spam emails for a ticket PDF again. Download Afno Events on iOS for 1-tap gate scans and gate location notifications.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
                  <a href={APP_STORE_URL} target="_blank" rel="noopener noreferrer">
                    <Button size="lg" className="rounded-[4px] bg-slate-900 text-white hover:bg-slate-800 font-mono font-bold text-xs px-6 py-3 transition-all shadow-trail hover:shadow-card">
                      Download on App Store
                    </Button>
                  </a>
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    Android app in active review
                  </span>
                </div>
              </div>
            </div>

            {/* FOR UK ORGANISERS & PROMOTERS */}
            <div className="h-full">
              <div className="h-full bg-alpine-50 dark:bg-slate-900 border border-alpine-200 dark:border-slate-800 p-8 sm:p-10 rounded-[12px] flex flex-col justify-between space-y-8 shadow-card hover:shadow-card-hover hover:border-alpine-500 transition-all">
                <div className="space-y-4">
                  <span className="text-xs uppercase font-mono tracking-widest text-alpine-600 dark:text-alpine-400 font-bold flex items-center gap-2">
                    <ShieldCheck size={16} />
                    FOR UK ORGANISERS &amp; PROMOTERS
                  </span>
                  <h3 className="text-2xl sm:text-3xl font-sans font-black tracking-tight text-slate-900 dark:text-slate-100">
                    Promote &amp; sell to 15,000+ UK Nepalis.
                  </h3>
                  <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed font-sans">
                    Free event listings, automated Stripe payouts, door scanner app for gate volunteers, and multi-tenant organiser profiles. Start selling in minutes.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
                  <Link href="/organiser/events/new">
                    <Button size="lg" className="rounded-[4px] bg-alpine-600 text-white hover:bg-alpine-700 font-mono font-bold text-xs px-6 py-3 shadow-trail hover:shadow-card transition-all">
                      Sign Up Your Event
                    </Button>
                  </Link>
                  <Link href="/contact" className="text-xs font-mono text-slate-600 dark:text-slate-400 hover:text-alpine-600 dark:hover:text-alpine-400 transition-colors underline">
                    Speak with Team
                  </Link>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* 7. Newsletter and event drop alerts */}
      <section className="py-16 lg:py-20 bg-white dark:bg-slate-950">
        <div className="container px-4 sm:px-6">
          <Reveal>
            <NewsletterSection />
          </Reveal>
        </div>
      </section>

    </div>
  )
}
