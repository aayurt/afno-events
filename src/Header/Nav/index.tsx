'use client'

import React, { useState, useEffect } from 'react'
import type { Header as HeaderType } from '@/payload-types'
import { CMSLink } from '@/components/Link'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { SearchIcon, ExternalLink, Menu, X, Building2, ChevronRight, Sun, Moon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTheme } from '@/providers/Theme'

const defaultNavLinks = [
  { label: 'Events', href: '/app/events' },
  { label: 'Host an Event', href: '/organiser' },
  { label: 'Contact', href: '/contact' },
]

const getNavItemHref = (link: any) =>
  link?.type === 'reference' && typeof link?.reference?.value === 'object' && (link.reference.value as any)?.slug
    ? `${link.reference?.relationTo !== 'pages' ? `/${link.reference?.relationTo}` : ''}/${(link.reference.value as any).slug}`
    : link?.url || '/'

export const HeaderNav: React.FC<{ data: HeaderType }> = ({ data }) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const pathname = usePathname()
  const { theme, setTheme } = useTheme()
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  const toggleTheme = () => {
    setTheme(theme === 'dark' ? 'light' : 'dark')
  }

  // Auto-close on route transition
  useEffect(() => {
    setMobileMenuOpen(false)
  }, [pathname])

  // Close on Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  // Lock body scroll when mobile menu is open
  useEffect(() => {
    if (mobileMenuOpen) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => {
      document.body.style.overflow = ''
    }
  }, [mobileMenuOpen])

  const navItems = (data?.navItems || []).map((item) => {
    // Route Organisation/Organiser links to /organiser
    if (
      item.link?.url === '/admin' ||
      item.link?.label?.toLowerCase().includes('organis')
    ) {
      return {
        ...item,
        link: {
          ...item.link,
          url: '/organiser',
        },
      }
    }
    return item
  })

  return (
    <div className="flex items-center">
      {/* Desktop Navigation */}
      <nav className="hidden md:flex gap-4 lg:gap-6 items-center">
        {defaultNavLinks.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="text-sm font-medium text-primary hover:text-primary/80 transition-colors"
          >
            {item.label}
          </Link>
        ))}
        {navItems
          .filter(({ link }) => !defaultNavLinks.some((d) => d.href === getNavItemHref(link)))
          .map(({ link }, i) => {
            return (
              <CMSLink
                key={i}
                {...link}
                appearance="link"
                className="text-sm font-medium text-primary hover:text-primary/80 transition-colors"
              />
            )
          })}
        <Link
          href="/app/auth/login"
          className="text-sm font-medium text-primary hover:text-primary/80 transition-colors"
        >
          Sign In
        </Link>
        <Link
          href="/search"
          className="p-2 rounded-full text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
          title="Search"
          aria-label="Search"
        >
          <SearchIcon className="w-5 h-5 text-primary" />
        </Link>
        <button
          type="button"
          onClick={toggleTheme}
          className="p-2 rounded-full text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label="Toggle Theme"
        >
          {mounted ? (
            theme === 'dark' ? <Sun className="w-5 h-5 text-amber-400" /> : <Moon className="w-5 h-5 text-slate-700" />
          ) : (
            <span className="w-5 h-5 block" />
          )}
        </button>
        <Link
          href="/app"
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-full bg-primary text-white hover:bg-primary/90 transition-colors shadow-xs"
        >
          <ExternalLink size={14} />
          Web App
        </Link>
      </nav>

      {/* Mobile Controls */}
      <div className="flex md:hidden items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={toggleTheme}
          className="p-2 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label="Toggle Theme"
        >
          {mounted ? (
            theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-700" />
          ) : (
            <span className="w-4 h-4 block" />
          )}
        </button>
        <Link
          href="/search"
          className="p-2 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
          aria-label="Search"
        >
          <SearchIcon className="w-5 h-5 text-primary" />
        </Link>

        <Link
          href="/app"
          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-full bg-primary text-white hover:bg-primary/90 transition-colors shrink-0"
        >
          <ExternalLink size={12} />
          <span>App</span>
        </Link>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl hover:bg-muted/70 text-foreground shrink-0"
          aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={mobileMenuOpen}
        >
          {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
        </Button>
      </div>

      {/* Mobile Overlay Menu */}
      {mobileMenuOpen && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 top-[60px] sm:top-[76px] bg-black/60 backdrop-blur-sm z-40 md:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />

          {/* Menu Card Dropdown */}
          <div className="absolute top-full left-0 right-0 p-4 bg-card/95 backdrop-blur-md border-b border-border shadow-2xl z-50 md:hidden flex flex-col space-y-3 animate-in fade-in slide-in-from-top-2 duration-150">
            <div className="flex flex-col divide-y divide-border/60">
              {[
                ...defaultNavLinks,
                ...navItems.map(({ link }) => ({ label: link?.label || '', href: getNavItemHref(link) })),
              ]
                .filter((item, i, arr) => item.href && arr.findIndex((x) => x.href === item.href) === i)
                .map((item, i) => {
                  const isOrganiser = item.href === '/organiser' || item.label.toLowerCase().includes('organis')

                  return (
                    <Link
                      key={i}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex items-center justify-between py-3.5 px-3 rounded-xl transition-colors ${
                        isOrganiser
                          ? 'bg-alpine-50 text-primary font-bold my-1'
                          : 'text-foreground hover:bg-muted/50 font-medium text-sm'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        {isOrganiser && <Building2 size={18} className="text-primary" />}
                        <span>{item.label}</span>
                      </span>
                      <ChevronRight size={16} className="text-muted-foreground/60" />
                    </Link>
                  )
                })}
            </div>

            <div className="pt-2 border-t border-border flex flex-col gap-2">
              <Link
                href="/app/auth/login"
                onClick={() => setMobileMenuOpen(false)}
                className="w-full flex items-center justify-center gap-2 h-11 rounded-xl border border-border bg-card text-foreground font-semibold text-sm"
              >
                Sign In
              </Link>
              <Link
                href="/app"
                onClick={() => setMobileMenuOpen(false)}
                className="w-full flex items-center justify-center gap-2 h-11 rounded-xl bg-primary text-white font-bold text-sm shadow-sm"
              >
                <ExternalLink size={15} />
                Explore Web App
              </Link>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
