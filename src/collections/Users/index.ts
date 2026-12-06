// src/collections/Users/index.ts (vanilla starter uses folder-based collections)
import type { CollectionConfig } from 'payload'
import { betterAuthStrategy } from '@delmaredigital/payload-better-auth'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { tenantsArrayField } from '@payloadcms/plugin-multi-tenant/fields'
import { isModerator, isPlatformAdmin, isPlatformStaff, TENANT_ROLE_OPTIONS } from '@/access/tenancy'
import { updateAndDeleteAccess } from './access/updateAndDelete'
import { readAccess } from './access/read'
import { TAG_OPTIONS } from '@/config/tags'

const defaultTenantArrayField = tenantsArrayField({
  tenantsArrayFieldName: 'tenants',
  tenantsArrayTenantFieldName: 'tenant',
  tenantsCollectionSlug: 'tenants',
  arrayFieldAccess: {},
  tenantFieldAccess: {},
  rowFields: [
    {
      name: 'roles',
      type: 'select',
      defaultValue: ['tenant-viewer'],
      hasMany: true,
      options: TENANT_ROLE_OPTIONS,
      required: true,
    },
    {
      name: 'assignedEvents',
      type: 'relationship',
      relationTo: 'events',
      hasMany: true,
      admin: {
        description:
          'Door staff only: events this person may scan. Leave empty to allow every event in the organisation.',
        condition: (_data, siblingData) =>
          Array.isArray(siblingData?.roles) && siblingData.roles.includes('tenant-check-in'),
      },
    },
  ],
})
export const Users: CollectionConfig = {
  slug: 'users',
  trash: true,
  auth: {
    disableLocalStrategy: true,
    strategies: [betterAuthStrategy()],
    useAPIKey: true,
  },
  access: {
    // read: ({ req }) => {
    //   if (!req.user) return false
    //   if (req.user.role === 'admin') return true
    //   return { id: { equals: req.user.id } }
    // },
    create: () => true,
    delete: updateAndDeleteAccess,
    read: readAccess,
    update: updateAndDeleteAccess,
    // The Payload admin panel is platform-only; organisers work in /organiser.
    // Moderators need panel access to author draft events, but are not platform
    // admins: the Users collection itself stays hidden from them below.
    admin: ({ req: { user } }) => isPlatformStaff(user),
  },
  admin: {
    group: 'Users',
    useAsTitle: 'name',
    listSearchableFields: ['name', 'email'],
    description:
      'Deleting a user moves them to Trash — use the Trash filter to restore or permanently delete. Trashed emails stay reserved: re-registering the same email fails until the trashed account is permanently deleted.',
    hidden: ({ user }) => {
      if (!user) return true
      if (isPlatformAdmin(user)) return false
      return true
    },
  },
  fields: [
    { name: 'email', type: 'email', required: true, unique: true },
    { name: 'emailVerified', type: 'checkbox', defaultValue: false },
    { name: 'name', type: 'text' },
    {
      name: 'image',
      type: 'upload',
      relationTo: 'media',
      // required: true,
    },
    {
      name: 'phoneNumber',
      type: 'text',
      // required: true,
    },
    {
      name: 'role',
      type: 'select',
      defaultValue: 'user',
      options: [
        { label: 'User', value: 'user' },
        { label: 'Moderator', value: 'moderator' },
        { label: 'Super Admin', value: 'super-admin' },
      ],
    },
    {
      name: 'gender',
      type: 'select',
      options: [
        { label: 'Male', value: 'male' },
        { label: 'Female', value: 'female' },
        { label: 'Other', value: 'other' },
        { label: 'Prefer Not to Say', value: 'prefer-not-to-say' },
      ],
      defaultValue: 'prefer-not-to-say',
    },
    {
      name: 'language',
      type: 'select',
      defaultValue: 'en',
      options: [
        { label: 'English (UK)', value: 'en' },
        { label: 'Nepali', value: 'ne' },
      ],
      admin: { description: 'Interface language preference' },
    },
    {
      name: 'notifications',
      type: 'group',
      fields: [
        { name: 'push', type: 'checkbox', defaultValue: true, label: 'Push notifications' },
        { name: 'email', type: 'checkbox', defaultValue: true, label: 'Email notifications' },
      ],
      admin: { description: 'Notification preferences' },
    },
    {
      name: 'subscribedCategories',
      type: 'select',
      hasMany: true,
      options: TAG_OPTIONS as any,
      defaultValue: [],
      admin: { description: 'Categories the user wants push notifications for' },
    },
    {
      name: 'fcmTokens',
      type: 'json',
      defaultValue: [],
      admin: {
        description: 'FCM device tokens for push notifications',
      },
    },
    {
      // Optional on purpose: fan accounts belong to no organisation. Organiser
      // flows set it alongside the membership (see the organiser register and
      // team routes); the multi-tenant plugin is told not to add its own
      // required copy of this field (`users: { customTenantField: true }`).
      name: 'tenant',
      type: 'relationship',
      relationTo: 'tenants',
      index: true,
      label: 'Assigned Tenant',
      access: {
        read: () => true,
        update: ({ req }) => isPlatformStaff(req.user),
      },
      admin: {
        position: 'sidebar',
        description:
          'Optional. The organisation a staff or organiser account is scoped to; leave empty for fan accounts.',
      },
    },
    {
      ...defaultTenantArrayField,
      label: 'Tenants',
      admin: {
        ...(defaultTenantArrayField?.admin || {}),
        position: 'sidebar',
      },
    },
  ],
  endpoints: [
    {
      path: '/avatar',
      method: 'post',
      handler: async (req) => {
        if (!req.user) {
          return Response.json({ error: 'Unauthorized' }, { status: 401 })
        }

        let formData: FormData
        try {
          formData = (await req.formData!())!
        } catch {
          return Response.json({ error: 'Failed to parse form data' }, { status: 400 })
        }

        const file = formData.get('file') as File | null
        if (!file) {
          return Response.json({ error: 'file is required' }, { status: 400 })
        }

        // Explicit generous limit (Payload 3.x has no collection-level maxFileSize).
        const MAX_IMAGE_SIZE = 25 * 1024 * 1024 // 25MB
        if (file.size > MAX_IMAGE_SIZE) {
          return Response.json(
            { error: 'Image is too large. Maximum size is 25MB.' },
            { status: 413 },
          )
        }

        try {
          const arrayBuffer = await file.arrayBuffer()
          const buffer = Buffer.from(arrayBuffer)

          const tmpDir = os.tmpdir()
          const tmpPath = path.join(tmpDir, `avatar-${Date.now()}-${file.name}`)
          fs.writeFileSync(tmpPath, buffer)

          const resolveTenant = (val: any): string | number | null => {
            if (!val) return null
            return typeof val === 'object' ? val.id : val
          }

          let tenantId = resolveTenant((req.user as any).tenant)

          if (!tenantId) {
            const userDoc = await req.payload.findByID({
              collection: 'users',
              id: req.user.id,
              depth: 1,
            })
            const userTenant = Array.isArray(userDoc.tenants) && userDoc.tenants.length > 0
              ? userDoc.tenants[0]?.tenant
              : null
            tenantId = resolveTenant(userTenant)
          }

          const mediaData: any = { alt: `${req.user.name || 'User'}'s avatar` }
          if (tenantId) mediaData.tenant = tenantId

          const mediaDoc = await req.payload.create({
            collection: 'media',
            data: mediaData,
            filePath: tmpPath,
          })

          try { fs.unlinkSync(tmpPath) } catch {}

          await req.payload.update({
            collection: 'users',
            id: req.user.id,
            data: { image: mediaDoc.id, ...(tenantId ? { tenant: tenantId as any } : {}) },
          })

          return Response.json({
            url: mediaDoc.url,
            id: mediaDoc.id,
          })
        } catch (error: any) {
          req.payload.logger.error(`Avatar upload error: ${error.message}`)
          return Response.json({ error: error.message }, { status: 500 })
        }
      },
    },
    {
      path: '/register-fcm-token',
      method: 'post',
      handler: async (req) => {
        if (!req.user) {
          return Response.json({ error: 'Unauthorized' }, { status: 401 })
        }

        let body: { token?: string }
        try {
          body = (await req.json!())!
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }

        if (!body.token || typeof body.token !== 'string') {
          return Response.json({ error: 'token is required' }, { status: 400 })
        }

        try {
          const user = await req.payload.findByID({
            collection: 'users',
            id: req.user.id,
          })

          const tokens: string[] = Array.isArray((user as any).fcmTokens)
            ? (user as any).fcmTokens
            : []

          if (!tokens.includes(body.token)) {
            tokens.push(body.token)
            await req.payload.update({
              collection: 'users',
              id: req.user.id,
              data: { fcmTokens: tokens },
            })
          }

          return Response.json({ success: true })
        } catch (error) {
          req.payload.logger.error(`Error registering FCM token: ${error}`)
          return Response.json({ error: 'Internal Server Error' }, { status: 500 })
        }
      },
    },
    {
      path: '/unregister-fcm-token',
      method: 'post',
      handler: async (req) => {
        if (!req.user) {
          return Response.json({ error: 'Unauthorized' }, { status: 401 })
        }

        let body: { token?: string }
        try {
          body = (await req.json!())!
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }

        if (!body.token || typeof body.token !== 'string') {
          return Response.json({ error: 'token is required' }, { status: 400 })
        }

        try {
          const user = await req.payload.findByID({
            collection: 'users',
            id: req.user.id,
          })

          const tokens: string[] = Array.isArray((user as any).fcmTokens)
            ? (user as any).fcmTokens
            : []

          const filtered = tokens.filter((t) => t !== body.token)
          await req.payload.update({
            collection: 'users',
            id: req.user.id,
            data: { fcmTokens: filtered },
          })

          return Response.json({ success: true })
        } catch (error) {
          req.payload.logger.error(`Error unregistering FCM token: ${error}`)
          return Response.json({ error: 'Internal Server Error' }, { status: 500 })
        }
      },
    },
    {
      path: '/subscribed-categories',
      method: 'post',
      handler: async (req) => {
        let user: any = req.user
        if (!user) {
          try {
            const authResult = await req.payload.auth({
              headers: req.headers,
              canSetHeaders: false,
            })
            user = authResult?.user ?? null
          } catch {
            user = null
          }
        }

        if (!user) {
          return Response.json({ error: 'Unauthorized' }, { status: 401 })
        }

        let body: { categories?: string[] }
        try {
          body = (await req.json!())!
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }

        const categories = body.categories
        if (!Array.isArray(categories)) {
          return Response.json({ error: 'categories array is required' }, { status: 400 })
        }

        const validValues = TAG_OPTIONS.map((t) => t.value)
        const invalid = categories.filter((c) => !validValues.includes(c as any))
        if (invalid.length > 0) {
          return Response.json({ error: `Invalid categories: ${invalid.join(', ')}` }, { status: 400 })
        }

        try {
          await req.payload.update({
            collection: 'users',
            id: user.id,
            data: { subscribedCategories: categories } as any,
            overrideAccess: true,
          })
          return Response.json({ success: true, categories })
        } catch (error) {
          req.payload.logger.error(`Error updating subscribed categories: ${error}`)
          return Response.json({ error: 'Internal Server Error' }, { status: 500 })
        }
      },
    },
  ],
  hooks: {
    beforeChange: [
      async ({ data, req }) => {
        if (typeof data.image === 'string' && !/^\d+$/.test(data.image)) {
          // Social providers (Google/Apple) supply an avatar URL string, but the
          // users.image field is an upload (media) relationship. A URL string
          // fails Payload validation, so drop it and keep the user avatarless.
          delete data.image
        }
        if (data.email) {
          data.email = data.email.toLowerCase()
        }
        // Only platform admins may set a global role. Organiser access comes
        // from tenant memberships, which are edited on the tenants field.
        // Preserve a moderator's role on self-updates (otherwise saving a
        // profile would silently demote them), but never let them escalate.
        // Trusted server routes opt in with `context.allowPlatformRoleUpdate`
        // (only the super-admin people console does), because Local API calls
        // carry no request user of their own.
        if (
          !isPlatformAdmin(req.user) &&
          !(req.context as any)?.allowPlatformRoleUpdate
        ) {
          data.role = isModerator(req.user) ? 'moderator' : 'user'
        }
        // Memberships are organiser data, not profile data. Without this guard a
        // signed-in user could PATCH /api/users/<own id> with tenants[] and grant
        // themselves a role on any organisation. Trusted server code (organiser
        // register/team routes) opts in with `context.allowRoleUpdate`.
        if (!isPlatformAdmin(req.user) && !(req.context as any)?.allowRoleUpdate) {
          if ('tenants' in data) delete data.tenants
          if ('tenant' in data) delete data.tenant
        }
        // Accounts are created without a membership on purpose. This hook used
        // to add every new user as a `tenant-viewer` of the "Default" tenant 26,
        // which made buyers look like organisers (`/api/organiser/me` answered
        // 200 for them), sent them to the organiser portal at login, and left
        // the singular `tenant` field pointing at an organisation they never
        // joined — the cause of "Unauthorized tenant selection" when someone
        // registered as an organiser afterwards.
        //
        // A membership now comes from exactly two places: the organiser
        // registration/team endpoints (which opt in with
        // `context.allowRoleUpdate`) or a platform admin editing the user.
        return data
      },
    ],
    afterChange: [
      async ({ doc, operation, req }) => {
        if (operation === 'create') {
          // await req.payload.create({
          //   collection: 'notifications',
          //   data: {
          //     user: doc.id,
          //     title: 'Welcome to Afno Event!',
          //     message: `Hello ${doc.name || 'there'}! We're excited to have you here. Start exploring events now!`,
          //     type: 'info',
          //   },
          // })
        }
      },
    ],
    beforeDelete: [
      async ({ id, req }) => {
        // 1. Delete notifications
        await req.payload.delete({
          collection: 'notifications',
          where: {
            user: { equals: id },
          },
          overrideAccess: true,
        });

        // 2. Delete linked Better Auth accounts
        // Note: Better Auth usually uses 'userId' as a string field 
        // unless you mapped it as a relationship named 'user'. 
        // Check your 'accounts' collection fields!
        await req.payload.delete({
          collection: 'accounts',
          where: {
            user: { equals: id }, // Change to userId if that's the field name
          },
          overrideAccess: true,
        });

        // 3. Clear this specific user's preferences only
        // This prevents the "Failed query" crash by specifically 
        // targeting the preference entries.
        await req.payload.delete({
          collection: 'payload-preferences',
          where: {
            'user.value': { equals: id },
            'user.relationTo': { equals: 'users' }
          },
          overrideAccess: true,
        });
      }
    ]
  },
}
