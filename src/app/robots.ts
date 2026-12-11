import type { MetadataRoute } from 'next'
import { getServerSideURL } from '@/utilities/getURL'

export default function robots(): MetadataRoute.Robots {
  const base = getServerSideURL()

  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        // Only the admin panel and the API are hidden from crawlers. Private
        // user pages stay crawlable so they can return a noindex tag.
        disallow: ['/admin', '/api/'],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  }
}
