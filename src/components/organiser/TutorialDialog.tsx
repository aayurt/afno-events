'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CalendarPlus,
  Check,
  ClipboardCheck,
  Coins,
  HelpCircle,
  Images,
  LifeBuoy,
  ScanLine,
  ShieldAlert,
  Ticket,
  Users,
  X,
} from 'lucide-react'

export type TutorialRole = 'organiser' | 'moderator' | 'super-admin'

type Step = {
  title: string
  body: string
  points?: string[]
  icon: React.ComponentType<{ className?: string }>
  tip?: string
}

const ORGANISER_STEPS: Step[] = [
  {
    title: 'Welcome to your workspace',
    body: 'This is where you run your shows end to end — build the event, sell the tickets, and scan people in at the door. Nothing here is visible to the public until you publish.',
    icon: BadgeCheck,
    points: [
      'Dashboard — every event with live ticket and check-in counters',
      'NEW EVENT — build a listing in a few minutes',
      'PROFILE — your organisation page and verification',
    ],
    tip: 'Everything saves as a draft first, so you can leave and come back.',
  },
  {
    title: 'Create your event',
    body: 'Start from NEW EVENT. Add the title, date and time, venue, and a poster — the poster is what people see first in the feed, so use a good landscape image.',
    icon: CalendarPlus,
    points: [
      'The event page address is generated from the title',
      'Add an age limit and category so the right people find it',
      'Save as draft any time; publish when it is ready',
    ],
    tip: 'Open the public page with the ↗ button to see exactly what a buyer sees.',
  },
  {
    title: 'Tickets and pricing',
    body: 'Events are free or paid, with one or more ticket tiers — early bird, general, VIP. Each tier has its own price, quantity and sales window.',
    icon: Ticket,
    points: [
      'Tickets left updates live as people buy',
      'Set per-order limits to stop bulk grabs',
      'Free events still issue tickets so you can scan and count',
    ],
    tip: 'Editing a live tier is fine — already-issued tickets keep their original price.',
  },
  {
    title: 'Publishing and review',
    body: 'A verified organisation publishes instantly. A new or unverified organisation submits to admin review: the event waits in Pending Review until it is approved, then goes live on the public feed.',
    icon: ShieldAlert,
    points: [
      'Pending Review — submitted, waiting for the platform team',
      'Draft — saved but not submitted',
      'Rejected — admin left a reason; edit and resubmit',
    ],
    tip: 'Finish your profile and verification in PROFILE to publish without waiting.',
  },
  {
    title: 'Selling and sharing',
    body: 'A published event has a shareable public page. Copy the link into Instagram, WhatsApp or TikTok — buyers check out as guests or with an account, and their tickets land in their inbox and account.',
    icon: Images,
    points: [
      'Orders and buyer details appear on the event as they come in',
      'Refunds and cancellations are handled from the event',
      'Revenue is visible to owners and admins only',
    ],
  },
  {
    title: 'Your team and the door',
    body: 'Add people to your organisation with the role they need: admins run the show with you, managers handle events, door staff only scan. Assign door staff to specific events if you like.',
    icon: Users,
    points: [
      'Owner — everything, including payouts and deleting the organisation',
      'Admin / Manager — events and money, no team changes',
      'Check-in staff — scanner and guest list for their assigned events',
    ],
    tip: 'Open Team from the dashboard to invite someone by email.',
  },
  {
    title: 'On the night',
    body: 'Open the SCANNER on a phone at the door. It reads the QR code on a ticket, marks it checked in, and refuses a duplicate — no app install needed.',
    icon: ScanLine,
    points: [
      'Search the guest list by name or ticket code',
      'Check someone in by hand if their phone is dead',
      'Every scan and manual check-in is timestamped',
    ],
    tip: 'Test the scanner on your own ticket before the doors open.',
  },
  {
    title: 'Getting paid',
    body: 'Paid events collect through the platform. Your payout details live in the organisation profile, and each event shows gross sales, fees and what is due.',
    icon: Coins,
    points: [
      'Only owners can view revenue and payout settings',
      'Payouts are batched after the event settles',
      'Keep your contact and bank details current in PROFILE',
    ],
  },
  {
    title: 'When something goes wrong',
    body: 'You can pause sales, take an event down, or ask for help at any point. Reopen this guide any time from the TUTORIAL button in the header.',
    icon: LifeBuoy,
    points: [
      'Unpublish to hide an event without deleting it',
      'Contact the platform team for refunds and disputes',
      'Your data stays yours — export attendee lists per event',
    ],
  },
]

const MODERATOR_STEPS: Step[] = [
  {
    title: 'Moderator mode',
    body: 'You review the platform, not one organisation. The dashboard lists events from every organisation, and you can create or edit listings to help organisers — but nothing you save goes live.',
    icon: ShieldAlert,
    points: [
      'Drafts and pending submissions only',
      'A super admin publishes what you prepare',
      'No money, payouts, team or organisation settings',
    ],
  },
  {
    title: 'What to check',
    body: 'Before you submit an event for approval, make sure the listing is honest and clear.',
    icon: ClipboardCheck,
    points: [
      'Title, date and time match the venue and poster',
      'Prices and tiers make sense and include the right currency',
      'Venue address is complete and the poster is real, not a placeholder',
      'Category and age limit are set',
    ],
    tip: 'Submit for review from the event form; it lands in the super-admin queue.',
  },
  {
    title: 'Published events are locked',
    body: 'An event that is already live can only be edited or taken down by a super admin. If a live event needs a change, prepare the fix and flag it for them.',
    icon: ShieldAlert,
    points: [
      'Read the event, note exactly what must change',
      'Create or edit the draft version if the organiser agrees',
      'Never promise a change you cannot publish',
    ],
  },
  {
    title: 'Guest lists, not money',
    body: 'You can read an event guest list to verify complaints, but check-ins stay with the organisation’s door staff and revenue stays hidden.',
    icon: Users,
  },
]

const SUPER_ADMIN_STEPS: Step[] = [
  {
    title: 'Platform console',
    body: 'As a super admin you see every organisation and every account. The workspace review tools are the same ones organisers use — plus the power to publish.',
    icon: BadgeCheck,
    points: [
      'USERS in the header — change anyone’s platform role',
      'Team — manage any organisation’s members',
      'Events from every organisation appear on the dashboard',
    ],
  },
  {
    title: 'Publishing and moderation',
    body: 'Events waiting in Pending Review are yours to approve or reject. Approving makes the event live on the public feed immediately; rejecting should come with a reason the organiser can act on.',
    icon: ClipboardCheck,
    tip: 'Review the poster, pricing and venue before approving — that is what buyers rely on.',
  },
  {
    title: 'People and roles',
    body: 'Platform roles are User, Moderator and Super Admin. Moderators draft for any organisation; super admins publish and manage people. Organisation-level roles (owner, admin, manager, door, viewer) are separate and live on the team page.',
    icon: Users,
    points: [
      'You cannot change your own role, and the last super admin stays put',
      'Promoting someone to Moderator gives them the reviewer workspace',
    ],
  },
]

const STEPS_BY_ROLE: Record<TutorialRole, Step[]> = {
  organiser: ORGANISER_STEPS,
  moderator: MODERATOR_STEPS,
  'super-admin': SUPER_ADMIN_STEPS,
}

const ROLE_LABEL: Record<TutorialRole, string> = {
  organiser: 'Organiser guide',
  moderator: 'Moderator guide',
  'super-admin': 'Super admin guide',
}

export function TutorialDialog({
  open,
  onClose,
  role = 'organiser',
}: {
  open: boolean
  onClose: () => void
  role?: TutorialRole
}) {
  const steps = useMemo(() => STEPS_BY_ROLE[role] ?? ORGANISER_STEPS, [role])
  const [index, setIndex] = useState(0)
  const [mounted, setMounted] = useState(false)
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const previouslyFocused = useRef<HTMLElement | null>(null)

  useEffect(() => {
    setMounted(true)
  }, [])

  const lastStep = index >= steps.length - 1
  // `noUncheckedIndexedAccess` is on: fall back to the first step rather than
  // carrying a possibly-undefined step through the whole render.
  const step = steps[Math.min(index, steps.length - 1)] ?? ORGANISER_STEPS[0]!

  const next = useCallback(() => setIndex((i) => Math.min(i + 1, steps.length - 1)), [steps.length])
  const back = useCallback(() => setIndex((i) => Math.max(i - 1, 0)), [])

  // Reset to the first step each time the guide is opened.
  useEffect(() => {
    if (open) setIndex(0)
  }, [open])

  // Escape closes, arrows page through, and the page behind does not scroll.
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      } else if (event.key === 'ArrowRight') {
        next()
      } else if (event.key === 'ArrowLeft') {
        back()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
    }
  }, [open, onClose, next, back])

  // Put focus on the dialog when it opens, and hand it back when it closes.
  useEffect(() => {
    if (open) {
      previouslyFocused.current = document.activeElement as HTMLElement
      dialogRef.current?.focus()
    } else {
      previouslyFocused.current?.focus?.()
    }
  }, [open])

  if (!open || !mounted) return null

  const Icon = step.icon

  const overlay = (
    <div
      // Above the organiser header (z-[1001]): overlays are layer 1100.
      className="fixed inset-0 z-[1100] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="presentation"
    >
      <div
        className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tutorial-title"
        tabIndex={-1}
        className="relative w-full sm:max-w-lg rounded-t-[8px] sm:rounded-[8px] border border-alpine-500/30 dark:border-alpine-400/30 bg-white dark:bg-slate-900 shadow-card outline-none max-h-[92vh] flex flex-col"
      >
        {/* Top bar */}
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-alpine-500/20 dark:border-alpine-400/20">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
              {ROLE_LABEL[role]}
            </span>
            <span className="font-mono text-[10px] uppercase tracking-wider text-alpine-600 dark:text-alpine-400 shrink-0">
              {index + 1}/{steps.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tutorial"
            className="h-7 w-7 inline-flex items-center justify-center rounded-[4px] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-alpine-50 dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-4 sm:px-5 py-4 overflow-y-auto">
          <div className="flex items-start gap-3">
            <span className="h-9 w-9 shrink-0 inline-flex items-center justify-center rounded-[6px] border border-alpine-500/30 bg-alpine-500/10">
              <Icon className="w-4 h-4 text-alpine-600 dark:text-alpine-400" />
            </span>
            <div className="min-w-0">
              <h2
                id="tutorial-title"
                className="font-sans text-base font-semibold tracking-tight text-slate-900 dark:text-slate-50"
              >
                {step.title}
              </h2>
              <p className="mt-1 text-xs sm:text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {step.body}
              </p>
            </div>
          </div>

          {step.points && step.points.length > 0 && (
            <ul className="mt-3.5 space-y-1.5">
              {step.points.map((point) => (
                <li key={point} className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <Check className="w-3.5 h-3.5 mt-[1px] shrink-0 text-alpine-500" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          )}

          {step.tip && (
            <div className="mt-3.5 flex items-start gap-2 rounded-[4px] border border-amber-500/30 bg-amber-500/5 px-2.5 py-2">
              <HelpCircle className="w-3.5 h-3.5 mt-[1px] shrink-0 text-amber-500" />
              <p className="text-[11px] leading-relaxed text-amber-800 dark:text-amber-300">{step.tip}</p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-t border-alpine-500/20 dark:border-alpine-400/20">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {steps.map((s, i) => (
              <button
                key={s.title}
                type="button"
                onClick={() => setIndex(i)}
                tabIndex={-1}
                className={`h-1.5 rounded-full transition-all ${
                  i === index
                    ? 'w-4 bg-alpine-600 dark:bg-alpine-400'
                    : 'w-1.5 bg-slate-300 dark:bg-slate-600 hover:bg-alpine-500/60'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={back}
              disabled={index === 0}
              className="h-8 px-2.5 inline-flex items-center gap-1 rounded-[4px] border border-alpine-500/35 dark:border-alpine-400/35 bg-white dark:bg-slate-800 font-mono text-[11px] uppercase tracking-wider text-slate-700 dark:text-slate-200 disabled:opacity-40 hover:bg-alpine-500/10 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
            {lastStep ? (
              <button
                type="button"
                onClick={onClose}
                className="h-8 px-3 inline-flex items-center gap-1 rounded-[4px] bg-alpine-600 hover:bg-alpine-700 text-white font-mono text-[11px] uppercase tracking-wider transition-colors"
              >
                <Check className="w-3.5 h-3.5" />
                Got it
              </button>
            ) : (
              <button
                type="button"
                onClick={next}
                className="h-8 px-3 inline-flex items-center gap-1 rounded-[4px] bg-alpine-600 hover:bg-alpine-700 text-white font-mono text-[11px] uppercase tracking-wider transition-colors"
              >
                Next
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )

  // Render into <body>: the header that owns the button has `backdrop-blur`,
  // and a filtered ancestor becomes the containing block for `fixed`, which
  // pinned this overlay to the top strip of the page instead of the viewport.
  return createPortal(overlay, document.body)
}

export default TutorialDialog
