import { describe, expect, it, beforeAll, afterAll } from 'vitest'
import { unlink } from 'node:fs/promises'
import { buildConfig, getPayload, type Payload } from 'payload'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { removeEventRelations } from '@/utilities/eventRemoval'

/**
 * Deleting an event used to leave favourites, gallery unlocks and submitted
 * photos pointing at a row that no longer existed — and with `req`-scoped access
 * rules it only ever cleared the acting member's own rows. This exercises the
 * real database: the target event's dependants go, another event's stay.
 *
 * File-backed temp DB, for the same reason as the stock suite: the other
 * integration test shares the default in-memory handle.
 */
const DB_PATH = '/tmp/afno-event-delete-test.db'

const testConfig = buildConfig({
  secret: 'test-secret-event-delete',
  db: sqliteAdapter({ client: { url: `file:${DB_PATH}` } }),
  collections: [
    {
      slug: 'users',
      auth: true,
      fields: [{ name: 'name', type: 'text' }],
    },
    {
      slug: 'events',
      fields: [{ name: 'title', type: 'text' }],
    },
    {
      slug: 'favorites',
      fields: [
        { name: 'user', type: 'relationship', relationTo: 'users' },
        { name: 'event', type: 'relationship', relationTo: 'events' },
      ],
    },
    {
      slug: 'gallery-access',
      fields: [
        { name: 'user', type: 'relationship', relationTo: 'users' },
        { name: 'event', type: 'relationship', relationTo: 'events' },
      ],
    },
    {
      slug: 'event-photos',
      fields: [
        { name: 'event', type: 'relationship', relationTo: 'events' },
      ],
    },
  ],
})

let payload: Payload
let doomedEventId: number
let keptEventId: number

beforeAll(async () => {
  payload = await getPayload({ config: testConfig })

  const user = await payload.create({
    collection: 'users',
    data: { email: 'delete-test@example.com', password: 'password123', name: 'Owner' } as any,
    overrideAccess: true,
  })

  const doomed = await payload.create({
    collection: 'events',
    data: { title: 'QA Test Event' } as any,
    overrideAccess: true,
  })
  const kept = await payload.create({
    collection: 'events',
    data: { title: 'Real Event' } as any,
    overrideAccess: true,
  })
  doomedEventId = doomed.id
  keptEventId = kept.id

  for (const [event, title] of [
    [doomedEventId, 'doomed'],
    [keptEventId, 'kept'],
  ] as const) {
    await payload.create({
      collection: 'favorites',
      data: { user: user.id, event } as any,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'gallery-access',
      data: { user: user.id, event } as any,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'event-photos',
      data: { event, title } as any,
      overrideAccess: true,
    })
  }
})

afterAll(async () => {
  await payload.destroy()
  await unlink(DB_PATH).catch(() => {})
})

const countFor = async (collection: any, event: number) =>
  (await payload.count({ collection, where: { event: { equals: event } }, overrideAccess: true }))
    .totalDocs

describe('deleting an event', () => {
  it('reports nothing stuck when every collection clears', async () => {
    const failed = await removeEventRelations(payload, doomedEventId)
    expect(failed).toEqual([])
  })

  it('leaves no favourites, gallery unlocks or photos behind for the deleted event', async () => {
    expect(await countFor('favorites', doomedEventId)).toBe(0)
    expect(await countFor('gallery-access', doomedEventId)).toBe(0)
    expect(await countFor('event-photos', doomedEventId)).toBe(0)
  })

  it('never touches another event’s rows', async () => {
    expect(await countFor('favorites', keptEventId)).toBe(1)
    expect(await countFor('gallery-access', keptEventId)).toBe(1)
    expect(await countFor('event-photos', keptEventId)).toBe(1)
  })
})
