import type { Metadata } from 'next'
import { getServerSideURL } from './getURL'

/** Private pages (tickets, orders, profile…) must never show up in search. */
export const noIndexMetadata: Metadata = {
  robots: { index: false, follow: false, nocache: true },
}

/** Turn a relative media URL into an absolute one (Open Graph needs absolute). */
export const absoluteUrl = (path?: string | null): string | undefined => {
  if (!path) return undefined
  if (/^https?:\/\//i.test(path)) return path
  return `${getServerSideURL()}${path.startsWith('/') ? '' : '/'}${path}`
}

/**
 * Meta descriptions should sit under ~160 characters or Google cuts them.
 * Uses the fallback when the text is empty, and collapses newlines.
 */
export const metaDescription = (
  text?: string | null,
  fallback: string = '',
  max: number = 160,
): string => {
  const clean = (text || '').replace(/\s+/g, ' ').trim()
  const value = clean || fallback
  if (value.length <= max) return value
  return `${value.slice(0, max - 1).trimEnd()}…`
}
