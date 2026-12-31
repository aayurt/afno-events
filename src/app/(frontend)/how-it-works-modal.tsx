'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Lock,
  Music,
  Pause,
  Play,
  PlayCircle,
  QrCode,
  Sparkles,
  Ticket,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/utilities/ui'

/** How long each step stays on screen before moving to the next one. */
const AUTO_ADVANCE_MS = 6500

const STEPS = [
  {
    key: 'create',
    title: '1. Create in 2 Mins',
    description:
      'Set up your event page with custom ticket tiers and zero hidden fees. Our admin team reviews it before it goes live.',
    url: 'afnoevents.co.uk/organiser/events/new',
  },
  {
    key: 'promote',
    title: '2. Promote to 16,000+',
    description:
      'Share one link everywhere. Your event reaches the active UK Nepalese community and your ticket sales update live.',
    url: 'afnoevents.co.uk/app/events/rhythm-nights',
  },
  {
    key: 'scan',
    title: '3. Scan at the Door',
    description:
      'Your gate team scans tickets with the phone scanner. Apple Wallet passes and QR codes check in instantly.',
    url: 'afnoevents.co.uk/organiser/scanner',
  },
] as const

const MODAL_CSS = `
@keyframes hiw-progress { from { width: 0% } to { width: 100% } }
@keyframes hiw-fade-up { from { opacity: 0; transform: translateY(10px) } to { opacity: 1; transform: translateY(0) } }
@keyframes hiw-fade-out { from { opacity: 1 } to { opacity: 0 } }
@keyframes hiw-pop { 0% { opacity: 0; transform: scale(0.55) } 60% { opacity: 1; transform: scale(1.08) } 100% { opacity: 1; transform: scale(1) } }
@keyframes hiw-type { from { width: 0 } to { width: 100% } }
@keyframes hiw-grow { from { transform: scaleX(0) } to { transform: scaleX(1) } }
@keyframes hiw-scan { 0% { top: 12% } 50% { top: 86% } 100% { top: 12% } }
@keyframes hiw-pulse { 0%, 100% { opacity: 0.35 } 50% { opacity: 1 } }
.hiw-paused *, .hiw-paused { animation-play-state: paused !important; }
`

/** Fade and slide an element in after a delay. Elements start hidden. */
function fadeUp(delay: number, duration = 0.45): React.CSSProperties {
  return {
    opacity: 0,
    animation: `hiw-fade-up ${duration}s ease-out ${delay}s forwards`,
  }
}

function popIn(delay: number, duration = 0.4): React.CSSProperties {
  return {
    opacity: 0,
    animation: `hiw-pop ${duration}s ease-out ${delay}s forwards`,
  }
}

function BrowserFrame({ url, children }: { url: string; children: React.ReactNode }) {
  return (
    <div className="rounded-[12px] border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-card overflow-hidden text-left">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80">
        <div className="flex gap-1.5 shrink-0">
          <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
          <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
        </div>
        <div className="flex-1 flex items-center gap-1.5 rounded-[6px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-1 min-w-0">
          <Lock size={10} className="text-emerald-600 shrink-0" />
          <span className="text-[10px] sm:text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
            {url}
          </span>
        </div>
      </div>
      <div className="p-3 sm:p-4">{children}</div>
    </div>
  )
}

function CreateDemo() {
  return (
    <div className="h-[248px] flex flex-col gap-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
          New Event
        </span>
        <span className="relative inline-block h-4 w-[62px] text-right">
          <span
            className="absolute inset-y-0 right-0 text-[10px] font-mono font-bold text-alpine-600 dark:text-alpine-400"
            style={{ animation: 'hiw-fade-out 0.25s ease-out 2s forwards' }}
          >
            Draft
          </span>
          <span
            className="absolute inset-y-0 right-0 inline-flex items-center gap-1 text-[10px] font-mono font-bold text-amber-600 dark:text-amber-400 whitespace-nowrap"
            style={popIn(2.2)}
          >
            <Clock size={10} /> In Review
          </span>
        </span>
      </div>

      {/* Event title field with a typing animation */}
      <div className="space-y-1">
        <div className="text-[9px] font-mono uppercase tracking-wider text-muted-foreground">
          Event title
        </div>
        <div className="h-8 rounded-[6px] border border-alpine-500/45 bg-alpine-50/40 dark:bg-slate-800 px-2.5 flex items-center overflow-hidden">
          <span
            className="inline-block overflow-hidden whitespace-nowrap text-xs font-semibold text-slate-900 dark:text-slate-100"
            style={{ animation: 'hiw-type 1.1s steps(22, end) 0.2s forwards', width: 0 }}
          >
            Rhythm Nights: Live Music
          </span>
        </div>
      </div>

      {/* Date and time fields */}
      <div className="grid grid-cols-2 gap-2.5" style={fadeUp(0.75)}>
        <div className="space-y-1">
          <div className="text-[9px] font-mono uppercase tracking-wider text-muted-foreground">
            Date
          </div>
          <div className="h-7 rounded-[6px] border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 flex items-center text-[11px] text-slate-700 dark:text-slate-200">
            20 Jan 2027
          </div>
        </div>
        <div className="space-y-1">
          <div className="text-[9px] font-mono uppercase tracking-wider text-muted-foreground">
            Time
          </div>
          <div className="h-7 rounded-[6px] border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 flex items-center text-[11px] text-slate-700 dark:text-slate-200">
            19:30
          </div>
        </div>
      </div>

      {/* Ticket tiers */}
      <div className="space-y-1.5">
        <div
          className="flex items-center justify-between rounded-[6px] border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-2.5 py-1.5"
          style={fadeUp(1.05)}
        >
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200">
            <Ticket size={11} className="text-alpine-600 dark:text-alpine-400" />
            General Admission · £15.00
          </span>
          <span
            className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-emerald-500 text-white"
            style={popIn(1.25)}
          >
            <Check size={10} />
          </span>
        </div>
        <div
          className="flex items-center justify-between rounded-[6px] border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-2.5 py-1.5"
          style={fadeUp(1.3)}
        >
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200">
            <Ticket size={11} className="text-alpine-600 dark:text-alpine-400" />
            VIP · £35.00
          </span>
          <span
            className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-emerald-500 text-white"
            style={popIn(1.5)}
          >
            <Check size={10} />
          </span>
        </div>
      </div>

      {/* Submit button that flips to Pending Admin Review */}
      <div className="relative h-8 mt-auto">
        <div
          className="absolute inset-0 rounded-[6px] bg-alpine-600 text-white text-xs font-bold flex items-center justify-center gap-1.5"
          style={{ animation: 'hiw-fade-out 0.3s ease-out 2s forwards' }}
        >
          Submit for Review
        </div>
        <div
          className="absolute inset-0 rounded-[6px] bg-amber-500 text-white text-[11px] font-bold flex items-center justify-center gap-1.5"
          style={popIn(2.2)}
        >
          <Clock size={13} /> Pending Admin Review
        </div>
      </div>
    </div>
  )
}

function PromoteDemo() {
  return (
    <div className="h-[248px] flex flex-col gap-2.5">
      {/* Event row */}
      <div className="flex items-center gap-2.5">
        <div className="w-10 h-12 rounded-[6px] bg-gradient-to-br from-alpine-500 via-rose-500 to-alpine-700 flex items-center justify-center shrink-0">
          <Music size={18} className="text-white" />
        </div>
        <div className="min-w-0">
          <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
            Rhythm Nights: Live Music
          </div>
          <div className="text-[10px] font-mono text-muted-foreground">
            20 Jan 2027 · 19:30 · London
          </div>
        </div>
        <span
          className="ml-auto shrink-0 inline-flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 text-[9px] font-mono font-bold uppercase tracking-wider"
          style={popIn(0.7)}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          Live
        </span>
      </div>

      {/* Shareable link row with Copy button */}
      <div className="flex items-center gap-1.5 rounded-[6px] border border-alpine-500/35 bg-alpine-50/50 dark:bg-slate-800 p-1.5" style={fadeUp(0.35)}>
        <span className="flex-1 min-w-0 truncate text-[10px] sm:text-[11px] font-mono text-slate-600 dark:text-slate-300 px-1">
          afnoevents.co.uk/app/events/rhythm-nights
        </span>
        <span className="relative shrink-0 w-[74px] h-7">
          <span
            className="absolute inset-0 rounded-[4px] border border-alpine-500/40 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-[10px] font-mono font-bold flex items-center justify-center gap-1"
            style={{ animation: 'hiw-fade-out 0.25s ease-out 1.15s forwards' }}
          >
            <Copy size={10} /> Copy
          </span>
          <span
            className="absolute inset-0 rounded-[4px] bg-alpine-600 text-white text-[10px] font-mono font-bold flex items-center justify-center gap-1"
            style={popIn(1.3)}
          >
            <Check size={10} /> Copied
          </span>
        </span>
      </div>

      {/* Reach and sales bars */}
      <div className="space-y-2 pt-0.5" style={fadeUp(0.7)}>
        <div>
          <div className="flex items-baseline justify-between text-[10px] font-mono">
            <span className="uppercase tracking-wider text-muted-foreground">Reach this week</span>
            <span className="font-bold text-alpine-600 dark:text-alpine-400">16,000+</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-alpine-500/15 overflow-hidden">
            <div
              className="h-full w-[88%] rounded-full bg-alpine-600 origin-left"
              style={{ animation: 'hiw-grow 1.1s ease-out 0.95s forwards', transform: 'scaleX(0)' }}
            />
          </div>
        </div>
        <div>
          <div className="flex items-baseline justify-between text-[10px] font-mono">
            <span className="uppercase tracking-wider text-muted-foreground">Tickets sold</span>
            <span className="font-bold text-slate-900 dark:text-slate-100">342</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-alpine-500/15 overflow-hidden">
            <div
              className="h-full w-[64%] rounded-full bg-gradient-to-r from-alpine-500 to-rose-500 origin-left"
              style={{ animation: 'hiw-grow 1.3s ease-out 1.25s forwards', transform: 'scaleX(0)' }}
            />
          </div>
        </div>
      </div>
    </div>
  )
}

function ScanDemo() {
  return (
    <div className="h-[248px] flex items-center gap-4 sm:gap-5">
      {/* Scanner panel with a moving scan line */}
      <div className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-[14px] border border-alpine-500/35 bg-slate-950 flex items-center justify-center shrink-0 overflow-hidden">
        <QrCode size={58} className="text-white" />
        {/* Corner brackets */}
        <span className="absolute top-2 left-2 w-4 h-4 border-t-2 border-l-2 border-alpine-400 rounded-tl-[4px]" />
        <span className="absolute top-2 right-2 w-4 h-4 border-t-2 border-r-2 border-alpine-400 rounded-tr-[4px]" />
        <span className="absolute bottom-2 left-2 w-4 h-4 border-b-2 border-l-2 border-alpine-400 rounded-bl-[4px]" />
        <span className="absolute bottom-2 right-2 w-4 h-4 border-b-2 border-r-2 border-alpine-400 rounded-br-[4px]" />
        {/* Moving scan line */}
        <span
          className="absolute left-3 right-3 h-0.5 rounded-full bg-alpine-400 shadow-[0_0_10px_2px_rgba(225,29,72,0.7)]"
          style={{ animation: 'hiw-scan 1.8s ease-in-out infinite' }}
        />
      </div>

      <div className="flex-1 min-w-0 space-y-2.5">
        <div style={fadeUp(0.3)}>
          <div className="text-[9px] font-mono uppercase tracking-wider text-muted-foreground">
            Ticket holder
          </div>
          <div className="text-sm font-bold text-slate-900 dark:text-slate-100">Aarav Sharma</div>
          <div className="text-[10px] font-mono text-muted-foreground">General Admission · #A-1042</div>
        </div>

        <div
          className="inline-flex items-center gap-1.5 rounded-[6px] bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1.5 text-emerald-700 dark:text-emerald-400 text-xs font-bold"
          style={popIn(1.5)}
        >
          <CheckCircle2 size={14} /> Checked in
        </div>

        <div className="text-[10px] font-mono text-muted-foreground" style={fadeUp(1.9)}>
          <span className="font-bold text-slate-900 dark:text-slate-100">1,248</span> tickets
          scanned today
        </div>
      </div>
    </div>
  )
}

export function HowItWorksModal() {
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState(0)
  const [paused, setPaused] = useState(false)
  const cardRef = useRef<HTMLDivElement>(null)
  const elapsedRef = useRef(0)
  const lastStep = STEPS.length - 1

  const openModal = useCallback(() => {
    setStep(0)
    setPaused(false)
    setOpen(true)
  }, [])

  const closeModal = useCallback(() => {
    setOpen(false)
    setPaused(false)
  }, [])

  // Moving by hand always resumes the tutorial so the new step's demo plays.
  const goNext = useCallback(() => {
    setPaused(false)
    setStep((s) => Math.min(s + 1, lastStep))
  }, [lastStep])

  const goPrev = useCallback(() => {
    setPaused(false)
    setStep((s) => Math.max(s - 1, 0))
  }, [])

  // Lock page scroll, close on Escape, and focus the dialog when it opens.
  useEffect(() => {
    if (!open) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeModal()
    }
    window.addEventListener('keydown', onKeyDown)
    cardRef.current?.focus()
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open, closeModal])

  // Reset the autoplay timer when the modal opens or the step changes.
  useEffect(() => {
    elapsedRef.current = 0
  }, [open, step])

  // Auto-advance to the next step after AUTO_ADVANCE_MS of unpaused time.
  useEffect(() => {
    if (!open || paused || step >= lastStep) return
    let frame = 0
    let last = performance.now()
    const tick = (now: number) => {
      elapsedRef.current += now - last
      last = now
      if (elapsedRef.current >= AUTO_ADVANCE_MS) {
        elapsedRef.current = 0
        setStep((s) => Math.min(s + 1, lastStep))
        return
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [open, paused, step, lastStep])

  const current = STEPS[step] ?? STEPS[0]
  const demos = {
    create: <CreateDemo />,
    promote: <PromoteDemo />,
    scan: <ScanDemo />,
  }
  const isLast = step === lastStep

  return (
    <>
      <Button
        variant="outline"
        size="lg"
        onClick={openModal}
        className="w-full sm:w-auto rounded-[8px] border-alpine-500/40 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-alpine-50 dark:hover:bg-slate-700 font-sans font-semibold text-sm px-6 py-3 gap-2"
      >
        <PlayCircle size={16} className="text-alpine-600 dark:text-alpine-400" />
        How It Works
        <ArrowRight size={16} />
      </Button>

      {open && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="hiw-title"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeModal()
          }}
        >
          <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm" aria-hidden="true" />
          <style>{MODAL_CSS}</style>

          <div
            ref={cardRef}
            tabIndex={-1}
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight') {
                event.preventDefault()
                goNext()
              } else if (event.key === 'ArrowLeft') {
                event.preventDefault()
                goPrev()
              }
            }}
            className={cn(
              'hiw-root relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-[16px] border border-alpine-500/25 dark:border-alpine-400/25 bg-white dark:bg-slate-900 shadow-2xl outline-none',
              paused && 'hiw-paused'
            )}
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 px-5 sm:px-8 pt-5">
              <div className="flex items-center gap-2 text-[11px] font-mono font-bold uppercase tracking-widest text-alpine-600 dark:text-alpine-400">
                <Sparkles size={14} /> How Afno Events Works
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPaused((p) => !p)}
                  aria-label={paused ? 'Resume tutorial' : 'Pause tutorial'}
                  title={paused ? 'Resume' : 'Pause'}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-alpine-50 dark:hover:bg-slate-800 transition-colors"
                >
                  {paused ? <Play size={15} /> : <Pause size={15} />}
                </button>
                <button
                  type="button"
                  onClick={closeModal}
                  aria-label="Close tutorial"
                  title="Close"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-alpine-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <X size={17} />
                </button>
              </div>
            </div>

            {/* Step progress segments */}
            <div className="flex gap-1.5 px-5 sm:px-8 pt-3">
              {STEPS.map((s, index) => (
                <div
                  key={s.key}
                  className="h-1.5 flex-1 rounded-full bg-alpine-500/15 overflow-hidden"
                >
                  {index < step && <div className="h-full w-full bg-alpine-600 rounded-full" />}
                  {index === step && (
                    <div
                      key={step}
                      className="h-full bg-alpine-600 rounded-full"
                      style={
                        isLast
                          ? { width: '100%' }
                          : {
                              animation: `hiw-progress ${AUTO_ADVANCE_MS}ms linear forwards`,
                              width: 0,
                            }
                      }
                    />
                  )}
                </div>
              ))}
            </div>

            {/* Demo and copy */}
            <div className="px-5 sm:px-8 pt-5 pb-5">
              <div key={current.key}>
                <BrowserFrame url={current.url}>{demos[current.key]}</BrowserFrame>
              </div>

              <div className="mt-4 text-center sm:text-left">
                <h3
                  id="hiw-title"
                  className="text-lg sm:text-xl font-sans font-bold text-slate-900 dark:text-slate-100"
                >
                  {current.title}
                </h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 leading-relaxed font-sans sm:min-h-[2.75rem]">
                  {current.description}
                </p>
              </div>
            </div>

            {/* Footer: navigation */}
            <div className="flex items-center justify-between gap-2 sm:gap-3 px-5 sm:px-8 py-4 border-t border-alpine-500/15 bg-alpine-50/40 dark:bg-slate-800/40">
              <Button
                variant="outline"
                onClick={goPrev}
                disabled={step === 0}
                className="rounded-[6px] border-alpine-500/40 font-mono text-xs font-bold uppercase tracking-wider h-9 px-3 sm:px-4 gap-1"
              >
                <ChevronLeft size={15} /> Previous
              </Button>

              <div className="hidden sm:flex flex-col items-center leading-tight">
                <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                  Step {step + 1} of {STEPS.length}
                </span>
                <span className="text-[9px] font-mono text-muted-foreground/70">
                  {paused ? 'Paused' : isLast ? 'Ready to start' : 'Auto-advances'}
                </span>
              </div>

              {isLast ? (
                <Link href="/organiser/register" onClick={closeModal}>
                  <Button className="rounded-[6px] bg-alpine-600 hover:bg-alpine-700 text-white font-mono text-xs font-bold uppercase tracking-wider h-9 px-4 gap-1.5">
                    Start Listing Free <ArrowRight size={14} />
                  </Button>
                </Link>
              ) : (
                <Button
                  onClick={goNext}
                  className="rounded-[6px] bg-alpine-600 hover:bg-alpine-700 text-white font-mono text-xs font-bold uppercase tracking-wider h-9 px-4 gap-1"
                >
                  Next <ChevronRight size={15} />
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
