import {
  draftEventCreateAccess,
  draftEventReadAccess,
  draftEventWriteAccess,
  EVENT_ROLES,
  hasTenantRole,
  isModerator,
  isPlatformAdmin,
  resolveId,
} from '@/access/tenancy'
import { sendFCMTopicNotification } from '@/utilities/sendFCMNotification'
import { stripHtml } from '@/utilities/sanitizeHtml'
import { sendEventApprovalEmails } from '@/emails/eventApproval'
import { getCachedEvents } from '@/utilities/cache'
import { APIError, type CollectionConfig } from 'payload'
import { HeadingFeature, lexicalEditor } from '@payloadcms/richtext-lexical'
import { organiserSaveStatus } from '@/utilities/reviewState'
import { getStripe } from '@/utilities/stripe'
import { TAG_OPTIONS } from '@/config/tags'
import { applyModeratorDraftRules } from './moderatorRules'
import { firstScheduleIssue } from '@/utilities/eventSchedule'
import { removeEventRelations } from '@/utilities/eventRemoval'

function lexicalToPlainText(value: any): string {
  const parts: string[] = []
  const walk = (node: any) => {
    if (!node) return
    if (typeof node.text === 'string') parts.push(node.text)
    if (Array.isArray(node.children)) node.children.forEach(walk)
  }
  walk(value?.root ?? value)
  return parts.join(' ').replace(/\s+/g, ' ').trim()
}

export const Events: CollectionConfig = {
  slug: 'events',
  access: {
    create: draftEventCreateAccess,
    delete: draftEventWriteAccess,
    read: draftEventReadAccess,
    update: draftEventWriteAccess,
  },
  admin: {
    useAsTitle: 'title',
    group: 'Events',
    defaultColumns: ['title', 'tenant', 'approvalStatus', 'enabled', 'startDatetime'],
    description:
      'Moderators can draft and submit events for any organisation, but only super-admins can approve and publish them (set Approval Status to Approved).',
  },
  endpoints: [
    {
      path: '/cached',
      method: 'get',
      handler: async (req) => {
        try {
          const events = await getCachedEvents(req.payload)
          return Response.json(events)
        } catch (error) {
          req.payload.logger.error(`Error in /events/cached: ${error}`)
          return Response.json({ error: 'Internal Server Error' }, { status: 500 })
        }
      },
    },
  ],
  hooks: {
    beforeChange: [
      async ({ data, operation, req, originalDoc }) => {
        // Organiser writes through the REST endpoint must not be able to spoof
        // publication, or touch another organisation's event. Server-side calls
        // (no request user) and platform admins keep full control.
        const actor: any = req?.user
        if (isModerator(actor)) {
          // Moderators author drafts only: force draft status and never publish.
          applyModeratorDraftRules({
            data: data as any,
            originalDoc: originalDoc as any,
            operation,
          })
        } else if (actor && !isPlatformAdmin(actor)) {
          const tenantId =
            resolveId((data as any).tenant) ?? resolveId((originalDoc as any)?.tenant)
          if (tenantId !== null && !hasTenantRole(actor, tenantId, EVENT_ROLES)) {
            throw new APIError('You can only manage events for your own organisation.', 403)
          }
          if (tenantId !== null && req?.payload) {
            const tenantDoc = await req.payload
              .findByID({
                collection: 'tenants',
                id: tenantId as any,
                depth: 0,
                overrideAccess: true,
              })
              .catch(() => null)
            const verified = Boolean(
              (tenantDoc as any)?.verified || (tenantDoc as any)?.status === 'verified',
            )
            const requestedEnabled =
              data.enabled !== undefined
                ? !!data.enabled
                : Boolean((originalDoc as any)?.enabled)
            if (!verified) {
              data.enabled = false
              data.approvalStatus = organiserSaveStatus(
                (originalDoc as any)?.approvalStatus,
                requestedEnabled,
              )
            } else if ((originalDoc as any)?.approvalStatus !== 'rejected') {
              data.approvalStatus = 'approved'
            }
          }
        }

        // Super-admin review is the publish gate: approving a submission posts
        // it, rejecting it takes it back offline. Approving is an explicit
        // publish action, so force `enabled` true even when the form re-sent
        // the draft's disabled value.
        if (isPlatformAdmin(actor)) {
          const wasApproved = (originalDoc as any)?.approvalStatus === 'approved'
          if (data.approvalStatus === 'approved' && !wasApproved) {
            data.enabled = true
          }
          if (data.approvalStatus === 'rejected') {
            data.enabled = false
          }
        }
        // A timestamp field will happily store any date, so a mistyped year
        // (1483 for 2023) saved cleanly and the event quietly disappeared from
        // every listing. Check the schedule here: every writer — organiser
        // form, admin panel, REST and local API — passes through this hook.
        const scheduleIssue = firstScheduleIssue({
          start: (data as any).startDatetime ?? (originalDoc as any)?.startDatetime,
          end: (data as any).endDatetime ?? (originalDoc as any)?.endDatetime,
        })
        if (scheduleIssue) {
          throw new APIError(scheduleIssue.message, 400)
        }

        // Keep the plain description in sync with the rich text field so emails,
        // calendar exports and search keep working when rich text is used.
        const richDescription = (data as any).richDescription
        if (richDescription) {
          const plain = lexicalToPlainText(richDescription)
          if (plain) (data as any).description = plain
        }

        // Sync with Stripe only if it's a paid event
        if ((operation === 'create' || operation === 'update') && data?.pricing?.type === 'paid') {
          try {
            const stripe = getStripe()
            // 1. Ensure Stripe Product exists for the Event
            let stripeProductID = data.stripeProductID

            if (!stripeProductID) {
              const product = await stripe.products.create({
                name: data.title,
                description: stripHtml(data.description || ''),
              })
              stripeProductID = product.id
              data.stripeProductID = stripeProductID
            } else {
              await stripe.products.update(stripeProductID, {
                name: data.title,
                description: stripHtml(data.description || ''),
              })
            }

            // 2. Sync Ticket Types to Stripe Prices
            if (data.pricing?.ticketTypes && Array.isArray(data.pricing.ticketTypes)) {
              for (const ticketType of data.pricing.ticketTypes) {
                // If price changed or it's a new ticket type, create/update Stripe Price
                // Note: Stripe Prices are immutable, so we create a new one if amount changes
                // But for simplicity, we just create a price if it doesn't exist.
                if (!ticketType.stripePriceID) {
                  const price = await stripe.prices.create({
                    unit_amount: Math.round(ticketType.price * 100), // Stripe expects cents
                    currency: 'gbp', // Defaulting to GBP for now, can be made dynamic
                    product: stripeProductID,
                    metadata: {
                      name: ticketType.name,
                    },
                  })
                  ticketType.stripePriceID = price.id
                }
                // If we want to handle price updates, we'd need to compare and create new prices
                // and archive old ones, which is standard Stripe practice.
              }
            }
          } catch (error) {
            req.payload.logger.error(`Error syncing with Stripe: ${error}`)
            // We can decide whether to block the save or just log the error
          }
        }
        // TODO: need to delete user fav of deleted before event delete

        return data
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, operation, req }) => {
        // Only notify users when an event is PUBLISHED for the first time
        const isNewlyPublished = doc.enabled === true && (!previousDoc || previousDoc.enabled === false)
        if (!isNewlyPublished || !req?.payload) {
          return doc
        }

        try {
          // Only users who asked for one of the event's categories get an inbox
          // row. An empty preference list means "all categories" — the app's
          // default — so those users still get it.
          const notifyTags: string[] = Array.isArray(doc.tags) ? doc.tags : []
          const allUsers = await req.payload.find({
            collection: 'users',
            limit: 1000,
            depth: 0,
            pagination: false,
            select: { subscribedCategories: true } as any,
          })
          const recipients = allUsers.docs.filter((user: any) => {
            if (notifyTags.length === 0) return true
            const prefs = Array.isArray(user.subscribedCategories)
              ? user.subscribedCategories
              : []
            if (prefs.length === 0) return true
            return prefs.some((tag: string) => notifyTags.includes(tag))
          })

          // One row per user per event, even if the event is published, hidden
          // and published again.
          const existing = await req.payload.find({
            collection: 'notifications',
            where: { event: { equals: doc.id } } as any,
            limit: 1000,
            depth: 0,
            pagination: false,
            select: { user: true } as any,
          })
          const alreadySent = new Set(
            existing.docs.map((row: any) =>
              typeof row.user === 'object' && row.user ? row.user.id : row.user,
            ),
          )
          const pending = recipients.filter((user: any) => !alreadySent.has(user.id))

          // Small batches keep the save responsive instead of one long chain of
          // 1000 awaits. allSettled so one bad row cannot abort the rest.
          const BATCH_SIZE = 10
          for (let i = 0; i < pending.length; i += BATCH_SIZE) {
            const results = await Promise.allSettled(
              pending.slice(i, i + BATCH_SIZE).map((user: any) =>
                req.payload.create({
                  collection: 'notifications',
                  data: {
                    user: user.id,
                    title: 'Check out for ' + doc.title + ' event.',
                    message: doc.description || 'Check out the ' + doc.title + ' event.',
                    type: 'event',
                    link: `/events/${doc.slug}`,
                    event: doc.id,
                  } as any,
                }),
              ),
            )
            for (const result of results) {
              if (result.status === 'rejected') {
                console.error('[fanout] notification create failed:', result.reason)
              }
            }
          }
          const ci = typeof doc.coverImage === 'object' ? doc.coverImage : null
          const imageUrl = ci?.url
          const eventTags: string[] = Array.isArray(doc.tags) ? doc.tags : []
          if (eventTags.length > 0) {
            for (const tag of eventTags) {
              try {
                await sendFCMTopicNotification({
                  topic: `category-${tag}`,
                  notification: {
                    title: 'New ' + tag + ' event: ' + doc.title,
                    body: stripHtml(doc.description || '') || 'Check out the ' + doc.title + ' event.',
                    imageUrl: typeof imageUrl === 'string' ? imageUrl : undefined,
                    id: doc.id,
                  },
                })
              } catch (topicErr) {
                console.error(`FCM topic notification failed for category-${tag}:`, topicErr)
              }
            }
          } else {
            try {
              await sendFCMTopicNotification({
                topic: 'afno-app-event',
                notification: {
                  title: 'Check out for ' + doc.title + ' event.',
                  body: stripHtml(doc.description || '') || 'Check out the ' + doc.title + ' event.',
                  imageUrl: typeof imageUrl === 'string' ? imageUrl : undefined,
                  id: doc.id,
                },
              })
            } catch (topicErr) {
              console.error('FCM topic notification failed:', topicErr)
            }
          }
        } catch (err) {
          console.error('FCM notification failed (non-fatal):', err)
        }
        return doc
      },
      async ({ doc, previousDoc, req }) => {
        // A moderator submitting a draft for review pings the reviewers by email.
        const actor: any = req?.user
        const becamePending =
          doc.approvalStatus === 'pending_review' &&
          (previousDoc as any)?.approvalStatus !== 'pending_review' &&
          isModerator(actor)

        if (!becamePending || !req?.payload) {
          return doc
        }

        try {
          const tenantId = resolveId((doc as any).tenant)
          const tenantDoc =
            tenantId !== null
              ? await req.payload
                  .findByID({
                    collection: 'tenants',
                    id: tenantId as any,
                    depth: 0,
                    overrideAccess: true,
                  })
                  .catch(() => null)
              : null
          const tenant = tenantDoc as any

          const start = (doc as any).startDatetime ? new Date((doc as any).startDatetime) : null
          const dateText = start
            ? start.toLocaleDateString('en-GB', {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })
            : 'TBA'
          const location = (doc as any).location || {}
          const pricing = (doc as any).pricing || {}
          const cover = typeof doc.coverImage === 'object' ? (doc.coverImage as any) : null

          await sendEventApprovalEmails(actor?.email || '', {
            eventTitle: doc.title,
            eventDateText: dateText,
            eventVenue: location.location || location.mapLocation || 'TBA',
            eventPriceRange:
              pricing.priceRange || (pricing.type === 'free' ? 'Free' : 'To be announced'),
            eventId: doc.id,
            organisationName: tenant?.name || 'Organisation',
            contactName: actor?.name || actor?.email || 'Moderator',
            contactEmail: actor?.email || undefined,
            contactPhone: actor?.phoneNumber || undefined,
            coverImageUrl: cover?.url || undefined,
          })
        } catch (err) {
          console.error('Moderator review notification failed (non-fatal):', err)
        }

        return doc
      },
    ],
    beforeDelete: [
      async ({ id, req }) => {
        // Favourites, gallery unlocks and guest photos reference the event
        // through nullable FKs and would otherwise outlive it. The utility
        // deletes them with overrideAccess, so every member's rows go, not just
        // the actor's.
        const failed = await removeEventRelations(req.payload, id)
        if (failed.length > 0) {
          req.payload.logger.warn(
            `Event ${id} deleted with leftover ${failed.join(', ')} rows`,
          )
        }
      },
    ],
  },
  fields: [
    {
      name: 'title',
      type: 'text',
      required: true,
    },
    {
      name: 'description',
      required: false,
      type: 'textarea',
    },
    {
      name: 'richDescription',
      type: 'richText',
      label: 'Rich description (WYSIWYG)',
      editor: lexicalEditor({
        features: ({ rootFeatures }) => [
          ...rootFeatures,
          HeadingFeature({ enabledHeadingSizes: ['h2', 'h3', 'h4'] }),
        ],
      }),
      admin: {
        description: 'Optional rich text. When set, it replaces the plain description on the website.',
      },
    },
    {
      name: 'coverImage',
      type: 'upload',
      relationTo: 'media',
      // required: true,
    },
    {
      name: 'showcaseImages',
      type: 'array',
      admin: {
        description: 'Curated showcase images (visible on event detail page)',
      },
      fields: [
        {
          name: 'image',
          type: 'upload',
          relationTo: 'media',
        },
      ],
    },
    {
      name: 'galleryEnabled',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        description: 'Enable user-submitted photo gallery for this event',
        position: 'sidebar',
      },
    },
    {
      name: 'galleryPrice',
      type: 'number',
      defaultValue: 2.99,
      admin: {
        description: 'Price in GBP to unlock the gallery (default: £2.99)',
        position: 'sidebar',
        condition: (data) => data?.galleryEnabled === true,
      },
    },
    {
      name: 'location',
      type: 'group',
      fields: [
        {
          name: 'location',
          type: 'text',
          required: false,
          admin: {
            description: 'Location of the event (Auto-set after map selection)',
            readOnly: true,
          },
        },
        {
          name: 'mapLocation',
          type: 'text',
          required: false,
          admin: {
            description: 'Map address for Google/Apple Maps',
            readOnly: true,
          },
          // hidden: true
        },
        {
          name: 'latitude',
          type: 'number',
          required: false,
          admin: {
            description: 'Latitude coordinate',
            step: 0.000001,
            readOnly: true,
          },
          // hidden: true

        },
        {
          name: 'longitude',
          type: 'number',
          required: false,
          admin: {
            description: 'Longitude coordinate',
            step: 0.000001,
            readOnly: true,
          },
          // hidden: true

        },
        {
          type: 'ui',
          name: 'mapPicker',
          admin: {
            components: {
              Field: {
                path: '@/fields/mapPicker/MapPickerDynamic#MapPickerDynamic',
                clientProps: {
                  latPath: 'location.latitude',
                  lngPath: 'location.longitude',
                  namePath: 'location.location',
                },
              },
            },
          },
        },
      ],
    },
    {
      name: 'startDatetime',
      type: 'date',
      required: false,
      defaultValue: new Date().toISOString(),
      timezone: true,
      admin: {
        date: {
          pickerAppearance: 'dayAndTime',
          displayFormat: 'MMM d, yyyy h:mm a',
        },
      },
    },
    {
      name: 'endDatetime',
      type: 'date',
      required: false,
      defaultValue: new Date().toISOString(),
      timezone: true,
      admin: {
        date: {
          pickerAppearance: 'dayAndTime',
          displayFormat: 'MMM d, yyyy h:mm a',
        },
      },
    },
    {
      name: 'timezone',
      type: 'select',
      defaultValue: 'Europe/London',
      admin: {
        position: 'sidebar',
        description: 'Timezone for event date and time',
      },
      options: [
        { label: 'UK (GMT/BST)', value: 'Europe/London' },
        { label: 'Central Europe', value: 'Europe/Berlin' },
        { label: 'US Eastern', value: 'America/New_York' },
        { label: 'US Central', value: 'America/Chicago' },
        { label: 'US Mountain', value: 'America/Denver' },
        { label: 'US Pacific', value: 'America/Los_Angeles' },
        { label: 'India (UTC+5:30)', value: 'Asia/Kolkata' },
        { label: 'Nepal (UTC+5:45)', value: 'Asia/Kathmandu' },
        { label: 'Bangladesh (UTC+6)', value: 'Asia/Dhaka' },
        { label: 'Australia Eastern', value: 'Australia/Sydney' },
        { label: 'Japan (UTC+9)', value: 'Asia/Tokyo' },
        { label: 'Dubai (UTC+4)', value: 'Asia/Dubai' },
      ],
    },
    {
      name: 'tags',
      type: 'select',
      hasMany: true,
      options: TAG_OPTIONS as any,
      admin: {
        description: 'Select one or more tags for this event',
        position: 'sidebar',
      },
    },
    {
      name: 'pricing',
      type: 'group',
      fields: [
        {
          name: 'paymentExternalLink',
          type: 'text',
          admin: {
            description:
              'Third-party ticket link (Eventbrite, Fatsoma, bank transfer page…). When set, the event page sends buyers here instead of selling in-platform.',
          },
          validate: (value: string | null | undefined) => {
            if (!value) return true
            if (/^https?:\/\/\S+$/i.test(value.trim())) return true
            return 'Enter a full link starting with http:// or https://'
          },
        },
        {
          name: 'type',
          type: 'select',
          defaultValue: 'free',
          options: [
            { label: 'Free', value: 'free' },
            { label: 'Paid', value: 'paid' },
            { label: 'Third-party link (sold elsewhere)', value: 'external' },
          ],
        },
        {
          name: 'priceRange',
          type: 'text',
          defaultValue: 'Free',
          admin: {
            description: 'Display price (e.g., "£5.00 - £15.00" or "Free")',
          },
        },
        {
          name: 'ticketTypes',
          type: 'array',
          fields: [
            {
              name: 'name',
              type: 'text',
              required: true,
              admin: {
                placeholder: 'e.g. VIP, General, Early Bird',
              },
            },
            {
              name: 'price',
              type: 'number',
              required: true,
              admin: {
                placeholder: 'e.g. 10',
              },
            },
            {
              name: 'description',
              type: 'textarea',
            },
            {
              name: 'maxPerOrder',
              type: 'number',
              min: 1,
              admin: {
                placeholder: 'e.g. 4 (blank = no limit)',
                description: 'Max tickets of this type per order. Leave blank for no limit.',
              },
            },
            {
              name: 'totalStock',
              type: 'number',
              min: 1,
              admin: {
                placeholder: 'e.g. 50 (blank = unlimited)',
                description:
                  'Total tickets of this type that can ever be sold. Sales stop at 0 remaining. Leave blank for unlimited.',
              },
            },
            {
              name: 'stripePriceID',
              type: 'text',
              admin: {
                readOnly: true,
                position: 'sidebar',
              },
            },
          ],
          admin: {
            condition: (data) => data?.pricing?.type === 'paid',
          },
        },
      ],
    },
    {
      name: 'stripeProductID',
      type: 'text',
      admin: {
        readOnly: true,
        position: 'sidebar',
      },
      hidden: true,
    },
    {
      name: 'enabled',
      type: 'checkbox',
      required: true,
      defaultValue: true,
      // Moderators can never publish: the checkbox is read-only for them and the
      // beforeChange hook forces it back to false regardless.
      access: {
        update: ({ req }) => !isModerator(req.user),
      },
      admin: {
        description: 'Enable or disable this event',
        position: 'sidebar',
      },
    },
    {
      name: 'isBookable',
      type: 'checkbox',
      required: false,
      defaultValue: true,
      admin: {
        description: 'Open for booking (uncheck to disable booking/tickets)',
        position: 'sidebar',
      },
    },
    {
      name: 'limitOneOrderPerAccount',
      type: 'checkbox',
      required: false,
      defaultValue: false,
      admin: {
        description: 'Each account can place only one order for this event',
        position: 'sidebar',
      },
    },
    {
      name: 'approvalStatus',
      type: 'select',
      defaultValue: 'approved',
      options: [
        { label: 'Draft', value: 'draft' },
        { label: 'Pending Admin Review', value: 'pending_review' },
        { label: 'Approved', value: 'approved' },
        { label: 'Rejected', value: 'rejected' },
      ],
      admin: {
        position: 'sidebar',
        description:
          'Review status. Moderators: set "Pending Admin Review" to submit a draft. Only super-admins can set Approved (which publishes the event).',
      },
    },
  ],
}
