import type { Payload, Where } from 'payload'
import type { Event } from '@/payload-types'

/**
 * Publicly visible events only: published (enabled) and approved by a reviewer.
 *
 * The Local API bypasses collection access control by default, so fan-facing
 * queries that use it must apply this filter explicitly — otherwise drafts and
 * pending submissions leak to the public site and mobile app.
 */
export const publishedEventWhere: Where = {
  and: [{ enabled: { equals: true } }, { approvalStatus: { equals: 'approved' } }],
}

export const getCachedEvents = async (payload: Payload): Promise<Event[]> => {
    const events = await payload.find({
        collection: 'events',
        where: publishedEventWhere,
        limit: 1000,
        pagination: false,
    })

    return events.docs
}

export const getCachedEvent = async (
    payload: Payload,
    id: string | number,
): Promise<Event | null> => {
    const event = await payload.findByID({
        collection: 'events',
        id: id as any,
    })

    return event
}

export const invalidateEventsCache = async (id?: string | number) => {
    // No-op as Redis is removed
}
