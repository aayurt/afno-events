import { getServerSideURL } from '@/utilities/getURL'

export const revalidate = 3600

export async function GET() {
  const base = getServerSideURL()
  const body = `# Afno Events

> Afno Events is a platform for discovering and booking Nepali events, concerts, festivals and community gatherings.

## Key pages
- Home: ${base}/
- Events: ${base}/app/events
- Organisers: ${base}/app/organisers
- Posts: ${base}/posts
- Sitemap: ${base}/sitemap.xml

## About
Afno Events helps people find Nepali events near them and book tickets in seconds.
`
  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
}
