'use client'

import { useEffect, useState } from 'react'
import { AlertCircle, Loader2, Trash2, X } from 'lucide-react'

export type DeletableEvent = { id: number | string; title?: string | null }

/**
 * Confirmation for the one irreversible action in the portal.
 *
 * The dialog never guesses what the server will allow: if the event has sales,
 * the API answers 409 and its explanation is shown here verbatim, because
 * "unpublish it instead" is the only useful thing to say at that point.
 */
export function DeleteEventDialog({
  event,
  onClose,
  onDeleted,
}: {
  event: DeletableEvent | null
  onClose: () => void
  onDeleted?: (id: number | string) => void
}) {
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Each new target starts clean: a stale refusal from the last event must not
  // appear against this one.
  useEffect(() => {
    setError(null)
    setDeleting(false)
  }, [event?.id])

  useEffect(() => {
    if (!event) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [event, deleting, onClose])

  if (!event) return null

  const handleDelete = async () => {
    setDeleting(true)
    setError(null)
    try {
      const res = await fetch(`/api/organiser/events/${event.id}`, {
        method: 'DELETE',
        credentials: 'include',
      })

      if (res.status === 401) {
        window.location.href = '/organiser/login'
        return
      }

      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data?.error || 'This event could not be deleted. Please try again.')
      }

      onDeleted?.(event.id)
      onClose()
    } catch (err: any) {
      setError(err?.message || 'This event could not be deleted. Please try again.')
      setDeleting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-event-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !deleting) onClose()
      }}
    >
      <div className="relative w-full max-w-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-alpine-500/40 dark:border-alpine-400/40 rounded-[6px] p-6 shadow-expedition space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-alpine-500/25 dark:border-alpine-400/25 pb-3">
          <div className="min-w-0">
            <span className="font-mono text-[10px] uppercase tracking-wider text-rose-600 dark:text-rose-400">
              Irreversible
            </span>
            <h3
              id="delete-event-title"
              className="font-sans font-bold text-base text-slate-900 dark:text-slate-100 mt-0.5"
            >
              Delete this event?
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={deleting}
            aria-label="Close"
            className="h-7 w-7 inline-flex items-center justify-center rounded-[4px] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-alpine-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2">
          <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            <strong className="font-semibold">{event.title || 'This event'}</strong> and its guest
            list will be permanently removed from your workspace and from the public site. This
            cannot be undone.
          </p>
          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 leading-relaxed">
            Want to keep the record? Close this and switch the event to a draft instead.
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-[4px] bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-[11px] font-mono flex items-start gap-2">
            <AlertCircle size={14} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="pt-2 flex items-center justify-end gap-2 border-t border-alpine-500/25 dark:border-alpine-400/25">
          <button
            type="button"
            onClick={onClose}
            disabled={deleting}
            autoFocus
            className="h-8 px-3 inline-flex items-center justify-center rounded-[4px] border border-alpine-500/35 dark:border-alpine-400/35 bg-white dark:bg-slate-800 hover:bg-alpine-500/10 text-slate-800 dark:text-slate-200 font-mono text-[11px] transition-colors disabled:opacity-50"
          >
            Keep event
          </button>
          <button
            type="button"
            onClick={handleDelete}
            disabled={deleting}
            className="h-8 px-3 inline-flex items-center gap-1.5 rounded-[4px] bg-rose-600 hover:bg-rose-700 text-white font-mono text-[11px] shadow-trail transition-colors disabled:opacity-50"
          >
            {deleting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Trash2 className="w-3.5 h-3.5" />
            )}
            {deleting ? 'DELETING…' : 'DELETE PERMANENTLY'}
          </button>
        </div>
      </div>
    </div>
  )
}
