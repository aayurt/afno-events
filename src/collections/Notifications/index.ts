import { isSuperAdminAccess } from '@/access/isSuperAdmin'
import type { CollectionConfig } from 'payload'

/**
 * Resolve the signed-in user for the custom endpoints. Payload's own auth is
 * tried first; the Better Auth session from the cookies is the fallback.
 * Better Auth hands serial IDs back as strings ("28") but the postgres adapter
 * compares relationship columns as numbers — coerce so `where` clauses match.
 */
const resolveUserId = async (req: any): Promise<number | string | null> => {
  let user: any = req.user
  if (!user) {
    try {
      const authResult = await req.payload.auth({
        headers: req.headers,
        canSetHeaders: false,
      })
      user = authResult?.user ?? null
    } catch (err) {
      req.payload.logger.error(`notification session resolve failed: ${err}`)
      user = null
    }
  }
  if (!user) return null
  const rawId = user.id
  return typeof rawId === 'string' && /^\d+$/.test(rawId) ? parseInt(rawId, 10) : rawId
}

export const Notifications: CollectionConfig = {
  slug: 'notifications',
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'user', 'type', 'read', 'createdAt'],
    group: 'Users',
    hidden: ({ user }) => {
      if (!user) return true
      if (user.role === 'super-admin') return false
      return true
    },
  },
  // The bell asks for "mine, unread, not seen yet" and the list asks for
  // "mine, newest first" on every page load.
  indexes: [
    { fields: ['user', 'read'] },
    { fields: ['user', 'createdAt'] },
  ],
  endpoints: [
    {
      path: '/mark-all-read',
      method: 'post',
      handler: async (req) => {
        const userId = await resolveUserId(req)
        if (userId === null) {
          return Response.json({ error: 'Unauthorized' }, { status: 401 })
        }

        try {
          const result = await req.payload.update({
            collection: 'notifications',
            where: {
              and: [
                {
                  user: {
                    equals: userId,
                  },
                },
                {
                  read: {
                    equals: false,
                  },
                },
              ],
            },
            data: {
              read: true,
            },
            overrideAccess: true,
          })

          return Response.json({ success: true, updated: (result as any)?.docs?.length ?? 0 })
        } catch (error) {
          req.payload.logger.error(`Error marking all notifications as read: ${error}`)
          return Response.json({ error: 'Internal Server Error' }, { status: 500 })
        }
      },
    },
    {
      // "Seen" is not "read": opening the inbox clears the bell, but the items
      // stay bold until the user taps them.
      path: '/mark-seen',
      method: 'post',
      handler: async (req) => {
        const userId = await resolveUserId(req)
        if (userId === null) {
          return Response.json({ error: 'Unauthorized' }, { status: 401 })
        }

        try {
          const result = await req.payload.update({
            collection: 'notifications',
            where: {
              and: [
                { user: { equals: userId } },
                { read: { equals: false } },
                { seenAt: { exists: false } },
              ],
            },
            data: {
              seenAt: new Date().toISOString(),
            } as any,
            overrideAccess: true,
          })

          return Response.json({ success: true, seen: (result as any)?.docs?.length ?? 0 })
        } catch (error) {
          req.payload.logger.error(`Error marking notifications seen: ${error}`)
          return Response.json({ error: 'Internal Server Error' }, { status: 500 })
        }
      },
    },
    {
      // One request for the bell badge. Only unseen items count, so opening the
      // inbox drops the badge instead of it growing until "mark all read".
      path: '/unread-count',
      method: 'get',
      handler: async (req) => {
        const userId = await resolveUserId(req)
        if (userId === null) {
          return Response.json({ count: 0 })
        }

        try {
          const result = await req.payload.count({
            collection: 'notifications',
            where: {
              and: [
                { user: { equals: userId } },
                { read: { equals: false } },
                { seenAt: { exists: false } },
              ],
            },
            overrideAccess: true,
          })

          return Response.json({ count: result.totalDocs ?? 0 })
        } catch (error) {
          req.payload.logger.error(`Error counting unread notifications: ${error}`)
          return Response.json({ count: 0 })
        }
      },
    },
  ],
  access: {
    create: isSuperAdminAccess,
    read: ({ req }) => {
      if (!req.user) return false
      if (req.user.role === 'super-admin') return true
      return {
        user: {
          equals: req.user.id,
        },
      }
    },
    update: ({ req }) => {
      if (!req.user) return false
      if (req.user.role === 'super-admin') return true
      return {
        user: {
          equals: req.user.id,
        },
      }
    },
    delete: isSuperAdminAccess,
  },
  fields: [
    {
      name: 'user',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      index: true,
      admin: {
        position: 'sidebar',
      },
    },
    {
      name: 'title',
      type: 'text',
      required: true,
    },
    {
      name: 'message',
      type: 'textarea',
      required: true,
    },
    {
      name: 'type',
      type: 'select',
      defaultValue: 'info',
      options: [
        { label: 'Information', value: 'info' },
        { label: 'Event Alert', value: 'event' },
        { label: 'Reminder', value: 'reminder' },
        { label: 'System', value: 'system' },
        { label: 'Gallery', value: 'gallery' },
      ],
      admin: {
        position: 'sidebar',
      },
    },
    {
      name: 'read',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        position: 'sidebar',
      },
    },
    {
      // Set when the inbox is opened. Used for the bell badge and for cleanup.
      name: 'seenAt',
      type: 'date',
      admin: {
        position: 'sidebar',
        readOnly: true,
        description: 'Cleared from the bell when the user opens the inbox.',
      },
    },
    {
      // Links an event announcement to its event. Stops a re-publish from
      // sending the same event twice, and lets cleanup delete it after the
      // event has ended.
      name: 'event',
      type: 'relationship',
      relationTo: 'events',
      index: true,
      admin: {
        position: 'sidebar',
        description: 'Set for event announcements only.',
      },
    },
    {
      name: 'link',
      type: 'text',
      admin: {
        description: 'Optional link to redirect the user (e.g. /events/123)',
      },
    },
  ],
  timestamps: true,
}
