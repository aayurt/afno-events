'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { readConsent, saveConsent } from './GoogleTagManager'

type Choice = 'granted' | 'denied' | null

/**
 * Ask the visitor before Google Analytics uses cookies, as UK GDPR requires.
 * The banner shows only when there is no saved choice yet.
 */
export function CookieConsent() {
  const [choice, setChoice] = useState<Choice>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    setChoice(readConsent())
    setReady(true)
  }, [])

  if (!ready || choice !== null) return null

  const decide = (value: 'granted' | 'denied') => {
    saveConsent(value)
    setChoice(value)
  }

  return (
    <div
      role="dialog"
      aria-label="Cookie choice"
      aria-live="polite"
      className="fixed inset-x-3 bottom-3 z-[1200] mx-auto max-w-2xl rounded-[8px] border border-alpine-500/30 bg-white/95 p-4 shadow-lg backdrop-blur dark:border-alpine-500/30 dark:bg-slate-900/95 sm:inset-x-4 sm:bottom-4"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-700 dark:text-slate-200">
          We use Google Analytics cookies to see which events people open. Accept to help us
          improve the site. You can decline and still use everything.{' '}
          <Link className="underline underline-offset-2" href="/privacy">
            Privacy
          </Link>
        </p>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={() => decide('denied')}
            className="h-9 rounded-[4px] border border-alpine-500/30 px-3 font-mono text-xs uppercase tracking-wider text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Decline
          </button>
          <button
            type="button"
            onClick={() => decide('granted')}
            className="h-9 rounded-[4px] bg-alpine-600 px-3 font-mono text-xs uppercase tracking-wider text-white shadow-sm transition-colors hover:bg-alpine-700"
          >
            Accept
          </button>
        </div>
      </div>
    </div>
  )
}
