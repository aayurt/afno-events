'use client'

import Script from 'next/script'
import { usePathname, useSearchParams } from 'next/navigation'
import React, { Suspense, useEffect, useRef } from 'react'

/**
 * Google Tag Manager container.
 *
 * GTM loads only when NEXT_PUBLIC_GTM_ID is set, so local and preview builds
 * without a container stay silent. Consent defaults to denied (UK/EU rule);
 * CookieConsent grants it when the visitor accepts. GA4 itself lives inside
 * the container, so there is no second tag here to double count.
 */
export const GTM_ID = process.env.NEXT_PUBLIC_GTM_ID

export const CONSENT_COOKIE = 'afno_consent'

declare global {
  interface Window {
    dataLayer?: Record<string, unknown>[]
    gtag?: (...args: unknown[]) => void
  }
}

/** Read the stored choice. null = the visitor has not answered yet. */
export function readConsent(): 'granted' | 'denied' | null {
  if (typeof document === 'undefined') return null
  const match = document.cookie.match(
    new RegExp(`(?:^|;\\s*)${CONSENT_COOKIE}=(granted|denied)`),
  )
  return (match?.[1] as 'granted' | 'denied' | undefined) ?? null
}

/** Save the choice and tell GTM about it. */
export function saveConsent(value: 'granted' | 'denied') {
  if (typeof document === 'undefined') return
  document.cookie = `${CONSENT_COOKIE}=${value}; path=/; max-age=${60 * 60 * 24 * 180}; SameSite=Lax`
  window.gtag?.('consent', 'update', {
    ad_storage: value,
    ad_user_data: value,
    ad_personalization: value,
    analytics_storage: value,
  })
}

/** Send an event into the GTM data layer, for tags that listen for it. */
export function trackEvent(name: string, params: Record<string, unknown> = {}) {
  if (typeof window === 'undefined') return
  window.dataLayer = window.dataLayer || []
  window.dataLayer.push({ event: name, ...params })
}

/**
 * Consent Mode default plus the data layer init. This must be in place before
 * gtm.js runs, so it is a plain inline script, not next/script.
 */
const dataLayerInitScript = `
window.dataLayer = window.dataLayer || [];
function gtag(){ window.dataLayer.push(arguments); }
window.gtag = gtag;
var match = document.cookie.match(/(?:^|;\\s*)${CONSENT_COOKIE}=(granted|denied)/);
var choice = match && match[1] === 'granted' ? 'granted' : 'denied';
gtag('consent', 'default', {
  ad_storage: choice,
  ad_user_data: choice,
  ad_personalization: choice,
  analytics_storage: choice,
  functionality_storage: 'granted',
  security_storage: 'granted'
});
`

function PageViewTracker() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const firstRender = useRef(true)

  useEffect(() => {
    // The first page view already fires with the page load.
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    const query = searchParams.toString()
    trackEvent('page_view', {
      page_path: query ? `${pathname}?${query}` : pathname,
      page_location: window.location.href,
      page_title: document.title,
    })
  }, [pathname, searchParams])

  return null
}

export function GoogleTagManager() {
  if (!GTM_ID) return null

  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: dataLayerInitScript }} />
      <Script id="gtm-loader" strategy="afterInteractive">
        {`
(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','${GTM_ID}');
`}
      </Script>
      <noscript>
        <iframe
          src={`https://www.googletagmanager.com/ns.html?id=${GTM_ID}`}
          height="0"
          width="0"
          style={{ display: 'none', visibility: 'hidden' }}
          title="Google Tag Manager"
        />
      </noscript>
      <Suspense fallback={null}>
        <PageViewTracker />
      </Suspense>
    </>
  )
}
