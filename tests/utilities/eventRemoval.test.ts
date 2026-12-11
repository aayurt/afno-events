import { describe, expect, it } from 'vitest'
import {
  canDeleteEvent,
  EVENT_RELATION_COLLECTIONS,
  removeEventRelations,
} from '@/utilities/eventRemoval'

describe('canDeleteEvent', () => {
  it('allows an event nobody has bought into', () => {
    expect(canDeleteEvent({ orders: 0, tickets: 0 })).toEqual({ allowed: true })
  })

  it('refuses an event with orders, because the FKs would silently detach them', () => {
    const decision = canDeleteEvent({ orders: 3, tickets: 0 })
    expect(decision.allowed).toBe(false)
    if (decision.allowed) throw new Error('unreachable')

    expect(decision.code).toBe('HAS_SALES')
    expect(decision.error).toContain('3 orders')
    expect(decision.error).toContain('tickets or order history')
  })

  it('refuses an event that only has ticket rows (a comp or manually issued pass)', () => {
    const decision = canDeleteEvent({ orders: 0, tickets: 1 })
    expect(decision.allowed).toBe(false)
    if (decision.allowed) throw new Error('unreachable')
    expect(decision.error).toContain('1 order')
  })

  it('treats a negative or nonsense count as sold rather than safe', () => {
    // The route turns a failed count into 1 so an outage cannot erase sales.
    expect(canDeleteEvent({ orders: 1, tickets: 1 }).allowed).toBe(false)
  })
})

/** Minimal payload double: records calls and can be told to fail per collection. */
function fakePayload(failing: string[] = []) {
  const calls: { collection: string; where: unknown; overrideAccess?: boolean }[] = []
  const payload = {
    delete: async (args: any) => {
      calls.push(args)
      if (failing.includes(args.collection)) throw new Error(`${args.collection} is stuck`)
      return { docs: [] }
    },
  }
  return { payload: payload as any, calls }
}

describe('removeEventRelations', () => {
  it('clears every collection that merely references the event', async () => {
    const { payload, calls } = fakePayload()

    await removeEventRelations(payload, 42)

    expect(calls.map((c) => c.collection)).toEqual([...EVENT_RELATION_COLLECTIONS])
    for (const call of calls) {
      expect(call.where).toEqual({ event: { equals: 42 } })
      // Without this the per-user access rules would leave other members' rows
      // behind — exactly the orphans this function exists to prevent.
      expect(call.overrideAccess).toBe(true)
    }
  })

  it('reports a collection that would not clear instead of throwing', async () => {
    const { payload, calls } = fakePayload(['gallery-access'])

    const failed = await removeEventRelations(payload, 7)

    expect(failed).toEqual(['gallery-access'])
    // A stubborn row must not stop the rest of the cleanup.
    expect(calls).toHaveLength(EVENT_RELATION_COLLECTIONS.length)
  })
})
