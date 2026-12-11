import type { Payload } from 'payload'

/**
 * Permanently removing an event.
 *
 * Two hazards are handled here, both of them invisible from the UI:
 *
 * 1. `orders.event` and `tickets.event` are `ON DELETE set null`, so a hard
 *    delete would *succeed* while silently detaching buyers' orders and issued
 *    passes from the event they were bought for. An event with sales is
 *    therefore refused and the organiser is pointed at the unpublish toggle.
 *
 * 2. Favourites, gallery unlocks and guest-submitted photos point at the event
 *    through nullable FKs, so they would outlive it as orphans. They are
 *    deleted alongside the event.
 */

/** Sales already recorded against an event. */
export type EventSalesCounts = { orders: number; tickets: number }

export type EventRemovalDecision =
  | { allowed: true }
  | { allowed: false; code: 'HAS_SALES'; error: string }

/** Whether an event may be destroyed outright, and if not, why. */
export function canDeleteEvent({ orders, tickets }: EventSalesCounts): EventRemovalDecision {
  const sold = Math.max(orders, tickets)
  if (sold <= 0) return { allowed: true }

  const noun = sold === 1 ? 'order' : 'orders'
  return {
    allowed: false,
    code: 'HAS_SALES',
    error:
      `This event has ${sold} ${noun} on record. Deleting it would leave those buyers without ` +
      'their tickets or order history — take it off sale by switching it to a draft instead.',
  }
}

/**
 * Collections that hold rows pointing at an event without owning it. These are
 * Payload collection slugs (`gallery-access`, `event-photos`), not the Postgres
 * table names they happen to resemble — passing `gallery_access` here fails at
 * runtime and, because cleanup is best-effort, would leave the orphans silently.
 */
export const EVENT_RELATION_COLLECTIONS = ['favorites', 'gallery-access', 'event-photos'] as const

/**
 * Delete the rows that merely reference an event. Best-effort per collection: a
 * stubborn row must never block the deletion the organiser actually asked for,
 * so failures are logged and reported back rather than thrown.
 */
export async function removeEventRelations(
  payload: Pick<Payload, 'delete'>,
  eventId: string | number,
): Promise<string[]> {
  const failed: string[] = []

  for (const collection of EVENT_RELATION_COLLECTIONS) {
    try {
      // Access rules on these collections are per-user ("your favourites"), so a
      // delete issued with the organiser's request would quietly skip everyone
      // else's rows and leave exactly the orphans this function exists to clear.
      await (payload.delete as (args: unknown) => Promise<unknown>)({
        collection,
        where: { event: { equals: eventId } },
        overrideAccess: true,
      })
    } catch (error) {
      failed.push(collection)
      payloadLoggerWarn(collection, eventId, error)
    }
  }

  return failed
}

function payloadLoggerWarn(collection: string, eventId: string | number, error: unknown) {
  console.warn(
    `[event-removal] could not clear ${collection} rows for event ${eventId}:`,
    error instanceof Error ? error.message : error,
  )
}
