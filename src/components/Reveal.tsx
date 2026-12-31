'use client'

import { useEffect, useRef, useState } from 'react'
import { cn } from '@/utilities/ui'

type RevealProps = {
  children: React.ReactNode
  className?: string
  /**
   * 'block' fades the whole block in as one unit.
   * 'stagger' fades each direct child in one after another.
   */
  variant?: 'block' | 'stagger'
  /** Extra stagger steps before this block starts (each step is --staggered-delay seconds). */
  offset?: number
}

/**
 * Apple-style scroll reveal. Adds data-component-list="StaggeredFadeIn" and
 * flips data-visible to "true" the first time the block scrolls into view.
 * The animation itself lives in globals.css.
 */
export function Reveal({ children, className, variant = 'block', offset = 0 }: RevealProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return

    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true)
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true)
            observer.disconnect()
            break
          }
        }
      },
      { threshold: 0.1, rootMargin: '0px 0px -6% 0px' },
    )

    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={ref}
      data-component-list="StaggeredFadeIn"
      data-reveal={variant}
      data-visible={visible ? 'true' : 'false'}
      style={{ '--staggered-offset': offset } as React.CSSProperties}
      className={cn(className)}
    >
      {children}
    </div>
  )
}
