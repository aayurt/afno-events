import { ImageResponse } from 'next/og'
import configPromise from '@payload-config'
import { getPayload } from 'payload'
import { getCardImageUrl } from '@/utilities/getCardImageUrl'
import { getServerSideURL } from '@/utilities/getURL'
import { formatEventDateLong, formatEventTime } from '@/utilities/formatEventDate'

/**
 * Wide 1200x630 share card for one event, for Facebook, X, WhatsApp and ads.
 * Event posters are tall, so a poster alone looks cropped in a link preview.
 * This card puts the poster beside the title, date and venue instead.
 *
 *   /api/og/event/<slug-or-id>
 */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const CARD = { width: 1200, height: 630 }

const clamp = (text: string, max: number) =>
  text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`

/**
 * Venue line for the card: the name and street, not the full postal address.
 * A whole address wraps into four lines and still gets cut mid-word.
 */
const shortPlace = (place?: string | null): string | null => {
  if (!place) return null
  const parts = place
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
  const head = parts.slice(0, 2).join(', ')
  return head ? clamp(head, 70) : null
}

async function loadEvent(rawSlug: string) {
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
    depth: 2,
    limit: 1,
  })

  return result.docs[0] as any
}

/**
 * Bases to try when fetching the poster. The request origin comes first, but
 * `localhost` becomes `127.0.0.1`: node fetch prefers IPv6 there and the app
 * listens on IPv4, which fails silently inside PM2.
 */
function mediaOrigins(requestOrigin: string): string[] {
  const local = requestOrigin.replace('//localhost', '//127.0.0.1')
  const origins = [local]
  const publicUrl = getServerSideURL()
  if (publicUrl && !origins.includes(publicUrl)) origins.push(publicUrl)
  return origins
}

/** Pull the poster in as a data URL, so the renderer never races the network. */
async function posterDataUrl(
  coverImage: unknown,
  origins: string[],
): Promise<string | null> {
  const path = getCardImageUrl(coverImage)
  if (!path) return null

  const urls = /^https?:\/\//i.test(path)
    ? [path]
    : origins.map((origin) => `${origin}${path}`)

  for (const url of urls) {
    try {
      const res = await fetch(url, { cache: 'no-store' })
      if (!res.ok) continue
      const type = res.headers.get('content-type') || 'image/jpeg'
      const buffer = Buffer.from(await res.arrayBuffer())
      return `data:${type};base64,${buffer.toString('base64')}`
    } catch {
      // Try the next base.
    }
  }

  console.error('OG card: poster fetch failed', urls)
  return null
}

function Card({
  title,
  when,
  venue,
  poster,
}: {
  title: string
  when: string
  venue?: string | null
  poster: string | null
}) {
  return (
    <div
      style={{
        display: 'flex',
        width: '100%',
        height: '100%',
        padding: 64,
        background: '#0a0a0f',
        backgroundImage:
          'radial-gradient(900px 520px at 88% 12%, rgba(236,72,153,0.38), rgba(10,10,15,0) 65%), radial-gradient(700px 460px at 8% 95%, rgba(99,102,241,0.30), rgba(10,10,15,0) 70%)',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          flex: 1,
          paddingRight: poster ? 48 : 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <div
            style={{
              display: 'flex',
              width: 14,
              height: 14,
              borderRadius: 14,
              background: '#ec4899',
              marginRight: 14,
            }}
          />
          <div style={{ display: 'flex', fontSize: 24, letterSpacing: 4, color: '#f9a8d4' }}>
            AFNO EVENTS
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div
            style={{
              display: 'flex',
              fontSize: title.length > 60 ? 52 : 64,
              lineHeight: 1.06,
              color: '#ffffff',
              fontWeight: 700,
            }}
          >
            {title}
          </div>
          <div style={{ display: 'flex', fontSize: 28, color: '#e2e8f0', marginTop: 26 }}>
            {when}
          </div>
          {venue ? (
            <div style={{ display: 'flex', fontSize: 26, color: '#94a3b8', marginTop: 10 }}>
              {venue}
            </div>
          ) : null}
        </div>

        <div style={{ display: 'flex', fontSize: 24, color: '#94a3b8' }}>
          Get tickets at afnoevents.co.uk
        </div>
      </div>

      {poster ? (
        <div
          style={{
            display: 'flex',
            width: 360,
            height: 480,
            alignSelf: 'center',
            borderRadius: 24,
            overflow: 'hidden',
            border: '6px solid rgba(255,255,255,0.14)',
            boxShadow: '0 30px 80px rgba(0,0,0,0.65)',
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={poster}
            alt=""
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        </div>
      ) : null}
    </div>
  )
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params
  const origin = (() => {
    try {
      return new URL(request.url).origin
    } catch {
      return getServerSideURL()
    }
  })()
  const headers = {
    'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
  }

  try {
    const event = await loadEvent(slug)

    if (!event) {
      return new ImageResponse(
        <Card title="Find your next event" when="Afno Events" poster={null} />,
        { ...CARD, headers },
      )
    }

    const when = [
      formatEventDateLong(event.startDatetime, event.timezone),
      formatEventTime(event.startDatetime, event.timezone, { withAbbr: true }),
    ]
      .filter(Boolean)
      .join(' · ')

    return new ImageResponse(
      <Card
        title={clamp(event.title || 'Event', 110)}
        when={when || 'Afno Events'}
        venue={shortPlace(event.location?.location)}
        poster={await posterDataUrl(event.coverImage, mediaOrigins(origin))}
      />,
      { ...CARD, headers },
    )
  } catch (error) {
    console.error('OG card failed for event', slug, error)
    return new ImageResponse(
      <Card title="Afno Events" when="Tickets for events near you" poster={null} />,
      { ...CARD, headers: { 'Cache-Control': 'public, max-age=60' } },
    )
  }
}
