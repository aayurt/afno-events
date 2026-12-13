import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { notFound } from 'next/navigation'
import { noIndexMetadata } from '@/utilities/seo'
import { SQUADS_ENABLED } from '@/lib/features'

export const metadata: Metadata = noIndexMetadata

export default function CirclesLayout({ children }: { children: ReactNode }) {
  // Squads are still being built: no tab, no bell, and no page.
  if (!SQUADS_ENABLED) notFound()

  return children
}
