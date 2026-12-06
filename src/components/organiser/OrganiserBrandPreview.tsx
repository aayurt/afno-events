'use client'

import { Building2, Mail, Phone } from 'lucide-react'
import { OrganiserAvatar } from '@/components/ui/organiser-avatar'
import { StatusPill, type StatusTone } from '@/components/organiser/DetailRow'

/**
 * The attendee-facing brand card, shared by the read-only profile page and the
 * edit page's live preview so the two can never drift apart (the edit page used
 * to hardcode "VERIFIED ORGANISER" even for pending organisations).
 */
export function OrganiserBrandPreview({
  name,
  description,
  email,
  phone,
  avatarUrl,
  statusLabel,
  statusTone,
  className,
}: {
  name: string
  description: string
  email: string
  phone: string
  avatarUrl: string | null
  statusLabel: string
  statusTone: StatusTone
  className?: string
}) {
  return (
    <div className={className}>
      <div className="rounded-[6px] border border-alpine-500/35 dark:border-alpine-400/35 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-card">
        <div className="flex items-start gap-3.5">
          <div className="w-14 h-14 rounded-[6px] bg-alpine-50/50 dark:bg-slate-900 border border-alpine-500/30 flex items-center justify-center overflow-hidden shrink-0">
            {avatarUrl ? (
              <OrganiserAvatar
                name={name}
                imageUrl={avatarUrl}
                className="w-full h-full"
                textClassName="text-xl"
              />
            ) : (
              <Building2 size={26} className="text-alpine-500 opacity-60" />
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <h3 className="font-sans font-bold text-base text-slate-900 dark:text-slate-100 truncate">
              {name.trim() || 'Organiser Name'}
            </h3>
            <StatusPill tone={statusTone}>{statusLabel}</StatusPill>
          </div>
        </div>

        {description.trim() ? (
          <p className="text-xs font-sans text-slate-600 dark:text-slate-400 leading-relaxed border-t border-alpine-500/15 pt-3">
            {description.trim()}
          </p>
        ) : (
          <p className="text-xs font-mono text-muted-foreground italic border-t border-alpine-500/15 pt-3">
            No bio description provided yet.
          </p>
        )}

        <div className="pt-2 border-t border-alpine-500/15 space-y-1.5 text-xs font-mono text-slate-600 dark:text-slate-300">
          {email.trim() && (
            <div className="flex items-center gap-2">
              <Mail size={12} className="text-alpine-500 shrink-0" />
              <span className="truncate">{email.trim()}</span>
            </div>
          )}
          {phone.trim() && (
            <div className="flex items-center gap-2">
              <Phone size={12} className="text-alpine-500 shrink-0" />
              <span>{phone.trim()}</span>
            </div>
          )}
          {!email.trim() && !phone.trim() && (
            <p className="text-[11px] text-muted-foreground italic">
              Attendees see no contact details yet.
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

/** Static guidance shown under the preview on both profile screens. */
export function OrganiserBrandGuidelines() {
  return (
    <div className="rounded-[6px] border border-alpine-500/25 dark:border-alpine-400/25 bg-alpine-50/40 dark:bg-slate-900 p-4 space-y-2 text-xs font-mono">
      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
        Brand Guidelines
      </span>
      <p className="text-[11px] text-muted-foreground leading-relaxed">
        Your organiser brand card is featured across all your event tickets, receipts, and
        discoverable event headers. Keep support details up to date so attendees can reach your team
        quickly.
      </p>
    </div>
  )
}
