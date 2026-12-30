'use client'

import { useState } from 'react'
import { ImageLightbox } from '@/components/ui/image-lightbox'
import { cn } from '@/utilities/ui'

/**
 * Clickable event cover: opens the shared fullscreen lightbox for a
 * larger view. Wraps the hero artwork (mobile + desktop variants).
 *
 * Only the artwork itself takes the click. The button fills the band for
 * layout, but it ignores pointer events, so taps on the space around the
 * poster go to the page. The image sets pointer events back on and is
 * sized to the artwork, so taps outside it do nothing.
 */
export function EventCoverImage({
  src,
  alt,
  className,
  imgClassName,
  fill = false,
  flow = false,
}: {
  src: string
  alt: string
  className?: string
  imgClassName?: string
  /** True = crop the artwork to fill the box (poster card). False = show all of it. */
  fill?: boolean
  /** True = the image sets the box height (hero band), capped by imgClassName max-h. */
  flow?: boolean
}) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <div className={className}>
        <div className={flow ? 'relative w-full' : 'relative h-full w-full'}>
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="View cover image larger"
            className={cn(
              'group block',
              flow ? 'w-full' : 'pointer-events-none absolute inset-0',
            )}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt={alt}
              className={cn(
                flow
                  ? 'pointer-events-auto block h-auto w-full cursor-zoom-in object-contain'
                  : fill
                    ? 'pointer-events-auto absolute inset-0 h-full w-full object-cover cursor-zoom-in'
                    : 'pointer-events-auto absolute inset-0 m-auto block max-h-full max-w-full cursor-zoom-in',
                imgClassName,
              )}
            />
          </button>
        </div>
      </div>
      {open && (
        <ImageLightbox images={[src]} index={0} onClose={() => setOpen(false)} onNavigate={() => {}} />
      )}
    </>
  )
}
