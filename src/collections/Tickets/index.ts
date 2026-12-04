import crypto from 'crypto'
import type { CollectionConfig } from 'payload'
import type { User } from '../../payload-types.js'
import { checkRateLimit, rateLimitedResponse } from '@/utilities/rateLimit'
import {
  canAccessEvent,
  CHECK_IN_ROLES,
  isPlatformAdmin,
  resolveId,
  tenantIdsFor,
} from '@/access/tenancy'
import { generatePassEndpoint } from './endpoints/pass'

export const Tickets: CollectionConfig = {
  slug: 'tickets',
  admin: {
    useAsTitle: 'code',
    group: 'Events',
    hidden: ({ user }) => !isPlatformAdmin(user),
  },

  access: {
    read: async ({ req: { user, payload } }) => {
      if (!user) return false
      if (isPlatformAdmin(user)) return true
      const tenantIds = tenantIdsFor(user, CHECK_IN_ROLES)
      if (tenantIds.length > 0) {
        const events = await payload.find({
          collection: 'events',
          where: { tenant: { in: tenantIds } },
          depth: 0,
          limit: 1000,
          pagination: false,
          overrideAccess: true,
        })
        // Respect door-staff event scoping: assigned staff see only their events.
        const visibleEventIds = events.docs
          .filter((doc: any) => canAccessEvent(user, doc.tenant, doc.id, CHECK_IN_ROLES))
          .map((doc: any) => doc.id)
        if (visibleEventIds.length === 0) return false
        return { event: { in: visibleEventIds } } as any
      }
      // Everything else (a fan, or a member without a door role) may read only
      // the tickets bought on their own orders — never every ticket.
      const orders = await payload.find({
        collection: 'orders',
        where: { buyer: { equals: user.id } },
        depth: 0,
        limit: 1000,
        pagination: false,
        overrideAccess: true,
      })
      if (orders.docs.length === 0) return false
      return { order: { in: orders.docs.map((doc: any) => doc.id) } } as any
    },
  },

  hooks: {
    beforeValidate: [
      ({ data }) => {
        if (!data) return data
        if (!data.code) {
          data.code = crypto.randomBytes(16).toString('hex')
        }
        return data
      },
    ],
  },

  endpoints: [
    generatePassEndpoint,
    {
      path: '/lookup/:code',
      method: 'get',
      handler: async (req) => {
        const { payload, user } = req as { payload: any; user: User | null }
        if (!user || tenantIdsFor(user, CHECK_IN_ROLES).length === 0) {
          return Response.json({ error: 'Forbidden' }, { status: 403 })
        }

        const ip = req.headers.get('x-forwarded-for') ?? 'lookup'
        const rl = checkRateLimit(`lookup:${ip}`, 20)
        if (!rl.allowed) return rateLimitedResponse()

        const code = (req.routeParams as any)?.code
        if (!code) {
          return Response.json({ error: 'Code is required' }, { status: 400 })
        }

        try {
          const result = await payload.find({
            collection: 'tickets',
            where: { code: { equals: code } },
            depth: 2,
            limit: 1,
          })

          if (!result.docs.length) {
            return Response.json({ error: 'Ticket not found' }, { status: 404 })
          }

          const ticket = result.docs[0] as any
          const eventRef = resolveId(ticket.event)
          if (!isPlatformAdmin(user)) {
            const event = eventRef
              ? await payload
                  .findByID({ collection: 'events', id: eventRef, depth: 0, overrideAccess: true })
                  .catch(() => null)
              : null
            if (!event || !canAccessEvent(user, event.tenant, eventRef, CHECK_IN_ROLES)) {
              return Response.json({ error: 'Forbidden' }, { status: 403 })
            }
          }

          return Response.json(ticket)
        } catch (error: any) {
          req.payload.logger.error(`Error looking up ticket: ${error.message}`)
          return Response.json({ error: 'Failed to look up ticket' }, { status: 500 })
        }
      },
    },
    {
      path: '/:id/check-in',
      method: 'post',
      handler: async (req) => {
        const { payload, user } = req
        if (!user || tenantIdsFor(user, CHECK_IN_ROLES).length === 0) {
          return Response.json({ error: 'Forbidden' }, { status: 403 })
        }

        const id = (req.routeParams as any)?.id

        const ip = req.headers.get('x-forwarded-for') ?? `checkin:${id}`
        const rl = checkRateLimit(`check-in:${ip}`, 30)
        if (!rl.allowed) return rateLimitedResponse()

        try {
          const ticket = await payload.findByID({
            collection: 'tickets',
            id,
            depth: 1,
          })

          if (!ticket) {
            return Response.json({ error: 'Ticket not found' }, { status: 404 })
          }

          const eventId = resolveId((ticket as any).event)
          if (!isPlatformAdmin(user)) {
            const event = eventId
              ? await payload
                  .findByID({ collection: 'events', id: eventId, depth: 0, overrideAccess: true })
                  .catch(() => null)
              : null
            if (!event || !canAccessEvent(user, event.tenant, eventId, CHECK_IN_ROLES)) {
              return Response.json({ error: 'Forbidden' }, { status: 403 })
            }
          }

          if (ticket.status !== 'unused') {
            return Response.json({ error: `Ticket already ${ticket.status}` }, { status: 400 })
          }

          const updated = await payload.update({
            collection: 'tickets',
            id,
            data: {
              status: 'checked-in',
              checkedInAt: new Date().toISOString(),
            },
            req,
          })

          return Response.json(updated)
        } catch (error: any) {
          req.payload.logger.error(`Error checking in ticket: ${error.message}`)
          return Response.json({ error: 'Check-in failed' }, { status: 500 })
        }
      },
    },
  ],

  fields: [
    {
      name: 'event',
      type: 'relationship',
      relationTo: 'events',
    },
    {
      name: 'order',
      type: 'relationship',
      relationTo: 'orders',
      required: true,
    },
    {
      name: 'code',
      type: 'text',
      unique: true,
      index: true,
    },
    {
      name: 'status',
      type: 'select',
      options: ['unused', 'checked-in', 'cancelled', 'refunded', 'transferred', 'expired'],
      defaultValue: 'unused',
    },
    {
      name: 'checkedInAt',
      type: 'date',
    },
    {
      name: 'attendeeName',
      type: 'text',
    },
    {
      name: 'attendeeEmail',
      type: 'email',
    },
  ],
}
