import { cn } from '@/utilities/ui'

/**
 * Dark wash with a "PAST" stamp, laid over the poster of a finished event.
 * It sits on the image only (`pointer-events-none`), so the card, the heart
 * button and the poster zoom keep working.
 */
export function PastEventOverlay({
  label,
  className,
}: {
  label: string
  className?: string
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        // An arbitrary value, not `bg-slate-950/60`: Tailwind v3 drops the
        // opacity slash on this theme's oklch colours and the wash vanishes.
        'pointer-events-none absolute inset-0 flex items-center justify-center bg-[rgba(2,6,23,0.62)]',
        className,
      )}
    >
      <span className="-rotate-6 rounded-[4px] border-2 border-white/70 bg-black/30 px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.3em] text-white/95 backdrop-blur-sm">
        {label}
      </span>
    </div>
  )
}
