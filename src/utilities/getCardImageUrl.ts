/**
 * Resolve a Payload media doc (coverImage / image / organisationImage etc.) —
 * or a plain URL string — to a usable image URL, preferring a generated size.
 *
 * Both the `medium` and `thumbnail` variants only exist when the collection
 * generates them (see `src/collections/Media.ts`); the original `url` is the
 * fallback, and `null` means there is nothing to render.
 */
export function getImageUrl(
  media: unknown,
  size: 'medium' | 'thumbnail' = 'medium',
): string | null {
  if (!media) return null
  if (typeof media === 'string') return media

  if (typeof media === 'object') {
    const m = media as Record<string, any>
    const url = typeof m.url === 'string' ? m.url : null
    const sizes = m.sizes as Record<string, any> | undefined
    const variant = sizes?.[size] as Record<string, any> | undefined
    const variantUrl = variant && typeof variant.url === 'string' ? variant.url : null
    return variantUrl ?? url
  }

  return null
}

/** List/detail card images: the `medium` (900px) variant when available. */
export function getCardImageUrl(media: unknown): string | null {
  return getImageUrl(media, 'medium')
}

/** Avatars and brand badges: the `thumbnail` (300px) variant when available. */
export function getThumbnailImageUrl(media: unknown): string | null {
  return getImageUrl(media, 'thumbnail')
}
