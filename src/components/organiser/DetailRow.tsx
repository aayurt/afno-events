'use client'

import React from 'react'
import Link from 'next/link'
import { ArrowUpRight, type LucideIcon } from 'lucide-react'
import { cn } from '@/utilities/ui'

/**
 * Read-only building blocks for the organiser portal's profile and account
 * pages. These render values only — the portal's single write surface stays
 * `/organiser/profile/edit`, so nothing here needs state or validation.
 *
 * `DetailRow`/`DetailBlock` emit `<dt>`/`<dd>`, so they must be placed inside
 * a `DetailList` (a real `<dl>`; `<div>` wrappers around dt/dd are valid HTML5).
 */

export function DetailList({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return <dl className={cn('divide-y divide-alpine-500/15', className)}>{children}</dl>
}

const isOutbound = (href: string): boolean => /^(https?:|mailto:|tel:)/i.test(href)

/** Label on the left, value on the right. Empty values read "Not provided". */
export function DetailRow({
  icon: Icon,
  label,
  value,
  href,
  external = false,
  mono = false,
  emptyLabel = 'Not provided',
}: {
  icon?: LucideIcon
  label: string
  value?: string | number | null
  href?: string
  /** Open outbound/mail links in a new tab and mark them with an arrow. */
  external?: boolean
  mono?: boolean
  emptyLabel?: string
}) {
  const text = value === null || value === undefined ? '' : String(value).trim()
  const empty = text.length === 0
  const outbound = Boolean(href && isOutbound(href))
  const arrow = external || outbound

  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <dt className="flex items-center gap-1.5 shrink-0 pt-0.5 text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        {Icon && <Icon size={12} className="text-alpine-500 shrink-0" />}
        {label}
      </dt>
      <dd
        className={cn(
          'min-w-0 text-right break-words text-xs sm:text-sm text-slate-900 dark:text-slate-100',
          mono && 'font-mono text-xs',
          empty && 'italic font-mono text-[11px] text-muted-foreground',
        )}
      >
        {empty ? (
          emptyLabel
        ) : href && outbound ? (
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-alpine-600 dark:text-alpine-400 hover:underline"
          >
            <span className="break-all">{text}</span>
            {arrow && <ArrowUpRight size={12} className="shrink-0" />}
          </a>
        ) : href ? (
          <Link
            href={href}
            className="inline-flex items-center gap-1 text-alpine-600 dark:text-alpine-400 hover:underline"
          >
            <span className="break-all">{text}</span>
            {arrow && <ArrowUpRight size={12} className="shrink-0" />}
          </Link>
        ) : (
          text
        )}
      </dd>
    </div>
  )
}

/** Stacked variant for long text such as the organisation's "About" bio. */
export function DetailBlock({
  icon: Icon,
  label,
  children,
  emptyLabel = 'Not provided',
}: {
  icon?: LucideIcon
  label: string
  children?: React.ReactNode
  emptyLabel?: string
}) {
  // Plain-string children can be checked for emptiness; JSX children cannot,
  // so callers pass `undefined` when there is nothing to show.
  const empty =
    children === null ||
    children === undefined ||
    (typeof children === 'string' && children.trim().length === 0)

  return (
    <div className="space-y-1.5 py-3">
      <dt className="flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        {Icon && <Icon size={12} className="text-alpine-500 shrink-0" />}
        {label}
      </dt>
      <dd
        className={cn(
          'text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed',
          empty && 'italic font-mono text-[11px] text-muted-foreground',
        )}
      >
        {empty ? emptyLabel : children}
      </dd>
    </div>
  )
}

export type StatusTone = 'success' | 'warning' | 'danger' | 'neutral'

const STATUS_TONES: Record<StatusTone, string> = {
  success: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  warning: 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400',
  danger: 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400',
  neutral: 'border-alpine-500/30 bg-alpine-500/10 text-slate-600 dark:text-slate-300',
}

/** Small uppercase state pill, matching the header's VERIFIED/PENDING badges. */
export function StatusPill({ tone, children }: { tone: StatusTone; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-[3px] border px-1.5 py-0.5 text-[10px] font-mono font-semibold uppercase tracking-wide',
        STATUS_TONES[tone],
      )}
    >
      {children}
    </span>
  )
}
