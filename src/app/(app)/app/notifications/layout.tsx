import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { noIndexMetadata } from '@/utilities/seo'

export const metadata: Metadata = noIndexMetadata

export default function NotificationsLayout({ children }: { children: ReactNode }) {
  return children
}
