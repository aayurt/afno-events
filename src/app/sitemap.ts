import type { MetadataRoute } from 'next'
import configPromise from '@payload-config'
import { getPayload } from 'payload'
import { getServerSideURL } from '@/utilities/getURL'

// Rebuild the sitemap hourly so new events and organiser pages appear.
export const revalidate = 3600

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = getServerSideURL()

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${base}/`, changeFrequency: 'daily', priority: 1 },
    { url: `${base}/app/events`, changeFrequency: 'hourly', priority: 0.9 },
    { url: `${base}/posts`, changeFrequency: 'weekly', priority: 0.6 },
    // Contact, privacy and terms come from the CMS page list below, so they
    // are not repeated here.
  ]

  try {
    const payload = await getPayload({ config: configPromise })

    const [events, organisers, pages, posts] = await Promise.all([
      payload.find({
        collection: 'events',
        where: {
          and: [{ enabled: { equals: true } }, { approvalStatus: { equals: 'approved' } }],
        },
        depth: 0,
        limit: 5000,
        pagination: false,
        overrideAccess: true,
      }),
      payload.find({
        collection: 'tenants',
        where: { enabled: { equals: true } },
        depth: 0,
        limit: 1000,
        pagination: false,
        overrideAccess: true,
      }),
      payload.find({
        collection: 'pages',
        depth: 0,
        limit: 1000,
        pagination: false,
        overrideAccess: true,
      }),
      payload.find({
        collection: 'posts',
        depth: 0,
        limit: 1000,
        pagination: false,
        overrideAccess: true,
      }),
    ])

    const eventRoutes: MetadataRoute.Sitemap = events.docs.map((event: any) => ({
      url: `${base}/app/events/${encodeURIComponent(event.slug || event.id)}`,
      lastModified: event.updatedAt ? new Date(event.updatedAt) : undefined,
      changeFrequency: 'daily',
      priority: 0.8,
    }))

    const organiserRoutes: MetadataRoute.Sitemap = organisers.docs
      .filter((tenant: any) => Boolean(tenant.slug))
      .map((tenant: any) => ({
        url: `${base}/app/organisers/${encodeURIComponent(tenant.slug)}`,
        lastModified: tenant.updatedAt ? new Date(tenant.updatedAt) : undefined,
        changeFrequency: 'weekly',
        priority: 0.7,
      }))

    const pageRoutes: MetadataRoute.Sitemap = pages.docs
      .filter((page: any) => page.slug && page.slug !== 'home')
      .map((page: any) => ({
        url: `${base}/${page.slug.split('/').map(encodeURIComponent).join('/')}`,
        lastModified: page.updatedAt ? new Date(page.updatedAt) : undefined,
        changeFrequency: 'monthly',
        priority: 0.5,
      }))

    const postRoutes: MetadataRoute.Sitemap = posts.docs
      .filter((post: any) => Boolean(post.slug))
      .map((post: any) => ({
        url: `${base}/posts/${encodeURIComponent(post.slug)}`,
        lastModified: post.updatedAt ? new Date(post.updatedAt) : undefined,
        changeFrequency: 'monthly',
        priority: 0.5,
      }))

    return [...staticRoutes, ...eventRoutes, ...organiserRoutes, ...pageRoutes, ...postRoutes]
  } catch (error) {
    // A database hiccup must not take the sitemap down: serve the static pages.
    console.error('sitemap: could not load content', error)
    return staticRoutes
  }
}
