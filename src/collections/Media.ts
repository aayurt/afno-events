import type { CollectionConfig } from 'payload'

import {
  FixedToolbarFeature,
  InlineToolbarFeature,
  lexicalEditor,
} from '@payloadcms/richtext-lexical'
import path from 'path'
import { fileURLToPath } from 'url'

import { anyone } from '../access/anyone'
import { authenticated } from '../access/authenticated'
import { isModerator, isPlatformAdmin } from '@/access/tenancy'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

export const Media: CollectionConfig = {
  slug: 'media',
  access: {
    create: authenticated,
    delete: authenticated,
    read: anyone,
    update: authenticated,
  },
  fields: [
    {
      name: 'alt',
      type: 'text',
      //required: true,
    },
    {
      name: 'caption',
      type: 'richText',
      editor: lexicalEditor({
        features: ({ rootFeatures }) => {
          return [...rootFeatures, FixedToolbarFeature(), InlineToolbarFeature()]
        },
      }),
    },
  ],
  admin: {
    // Organisers upload through /api/organiser/media; the panel is platform-only,
    // but moderators need it to attach cover/showcase images to draft events.
    hidden: ({ user }) => !isPlatformAdmin(user) && !isModerator(user),
  },
  upload: {
    // Upload to the public/media directory in Next.js making them publicly accessible even outside of Payload
    staticDir: process.env.PAYLOAD_MEDIA_DIR || path.resolve(process.cwd(), 'public/media'),
    adminThumbnail: 'thumbnail',
    focalPoint: true,
    mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
    // Only the sizes actually consumed anywhere are generated:
    //  - thumbnail: Payload admin list thumbnails
    //  - medium: list/detail cards in the mobile app and web event lists
    //  - og: Open Graph share images (frontend pages/posts)
    // Removed square/small/large/xlarge — nothing ever rendered them.
    imageSizes: [
      {
        name: 'thumbnail',
        width: 300,
      },
      {
        name: 'medium',
        width: 900,
      },
      {
        name: 'og',
        width: 1200,
        height: 630,
        crop: 'center',
      },
    ],
  },
}
