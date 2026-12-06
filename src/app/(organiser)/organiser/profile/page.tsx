'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  ExternalLink,
  Mail,
  Pencil,
  Phone,
  ShieldCheck,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { OrganiserAvatar } from '@/components/ui/organiser-avatar'
import { OrganiserHeader } from '@/components/organiser/OrganiserHeader'
import { DetailBlock, DetailList, DetailRow, StatusPill } from '@/components/organiser/DetailRow'
import {
  OrganiserBrandGuidelines,
  OrganiserBrandPreview,
} from '@/components/organiser/OrganiserBrandPreview'
import { getThumbnailImageUrl } from '@/utilities/getCardImageUrl'

/** The tenant slice `/api/organiser/me` returns for each membership. */
type Membership = {
  id: number
  name: string
  slug?: string
  verified?: boolean
  status?: string
  roles?: string[]
  permissions?: string[]
  contactInfo?: { email?: string | null; phone?: string | null } | null
  description?: string | null
  organisationImage?: unknown
}

const PENDING_STATUS = { label: 'Pending review', tone: 'warning' as const }
const STATUS_LABELS: Record<string, { label: string; tone: 'success' | 'warning' | 'danger' }> = {
  verified: { label: 'Verified', tone: 'success' },
  pending: PENDING_STATUS,
  rejected: { label: 'Rejected', tone: 'danger' },
}

/**
 * Read-only view of the organisation's public identity. Every member can see
 * this; only owner/admin get an EDIT action, mirroring `PATCH` on
 * `/api/organiser/tenant/[id]` (MONEY_ROLES). The form itself lives at
 * `/organiser/profile/edit`.
 */
export default function OrganiserProfilePage() {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [forbidden, setForbidden] = useState(false)
  const [membership, setMembership] = useState<Membership | null>(null)

  useEffect(() => {
    document.title = 'Organisation Profile | Afno Events'
  }, [])

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const res = await fetch('/api/organiser/me', { credentials: 'include' })
        if (res.status === 401) {
          if (!cancelled) setForbidden(true)
          router.replace('/organiser/login')
          return
        }
        if (!res.ok) {
          if (!cancelled) setForbidden(true)
          return
        }
        const data = await res.json()
        const active: Membership | undefined = data?.tenants?.[0]
        if (cancelled) return
        if (!active) {
          setForbidden(true)
          return
        }
        setMembership(active)
      } catch {
        if (!cancelled) setForbidden(true)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [router])

  const permissions: string[] = Array.isArray(membership?.permissions) ? membership.permissions : []
  const canEditProfile = permissions.includes('manage-profile')

  if (loading) {
    return (
      <>
        <OrganiserHeader title="Profile" />
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
          <Skeleton className="h-4 w-32 rounded-[2px]" />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 space-y-4">
              <Skeleton className="h-72 w-full rounded-[6px]" />
            </div>
            <div className="lg:col-span-5 space-y-4">
              <Skeleton className="h-64 w-full rounded-[6px]" />
            </div>
          </div>
        </div>
      </>
    )
  }

  if (forbidden || !membership) {
    return (
      <>
        <OrganiserHeader title="Profile" />
        <div className="mx-auto max-w-md py-16 px-4 text-center space-y-4">
          <Building2 size={40} className="mx-auto text-alpine-500 opacity-60" />
          <h1 className="text-xl font-bold font-sans">Organiser Access Required</h1>
          <p className="text-xs font-mono text-muted-foreground">
            This account is not linked to an organisation yet.
          </p>
          <Button
            asChild
            className="rounded-[4px] font-mono text-xs bg-alpine-600 hover:bg-alpine-700 text-white"
          >
            <Link href="/organiser/login">Back to sign in</Link>
          </Button>
        </div>
      </>
    )
  }

  const name = (membership.name || '').trim()
  const email = membership.contactInfo?.email?.trim() || ''
  const phone = membership.contactInfo?.phone?.trim() || ''
  const description = membership.description?.trim() || ''
  const slug = (membership.slug || '').trim()
  // `verified` is the authoritative flag: the Tenants collection keeps it
  // separate from `status`, and the header badge follows it too.
  const isVerified = Boolean(membership.verified || membership.status === 'verified')
  const status =
    STATUS_LABELS[isVerified ? 'verified' : membership.status || 'pending'] ?? PENDING_STATUS
  const avatarUrl = getThumbnailImageUrl(membership.organisationImage)

  return (
    <>
      <OrganiserHeader title="Profile" />
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Top Header */}
        <div>
          <Link
            href="/organiser/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-muted-foreground hover:text-foreground mb-3 transition-colors"
          >
            <ArrowLeft size={13} className="text-alpine-500" /> Back to Dashboard
          </Link>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h1 className="text-xl sm:text-2xl font-sans font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Organisation Profile
              </h1>
              <p className="text-xs sm:text-sm font-mono text-muted-foreground mt-0.5">
                How your organisation appears to attendees across Afno Events.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {slug && (
                <Button
                  asChild
                  variant="outline"
                  className="h-9 px-3 rounded-[4px] font-mono text-xs border-alpine-500/35 hover:bg-alpine-50 dark:hover:bg-slate-800"
                >
                  <a href={`/app/organisers/${slug}`} target="_blank" rel="noreferrer">
                    <ExternalLink size={13} className="mr-1.5" /> PUBLIC PAGE
                  </a>
                </Button>
              )}
              {canEditProfile && (
                <Button
                  asChild
                  className="h-9 px-4 rounded-[4px] font-mono font-bold text-xs bg-alpine-600 hover:bg-alpine-700 text-white shadow-card"
                >
                  <Link href="/organiser/profile/edit">
                    <Pencil size={13} className="mr-1.5" /> EDIT PROFILE
                  </Link>
                </Button>
              )}
            </div>
          </div>
        </div>

        {!isVerified && (
          <div className="p-3.5 rounded-[4px] border border-amber-500/40 bg-amber-500/10 text-xs font-mono text-amber-700 dark:text-amber-400 flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>
              <strong>Pending Verification:</strong> your organiser account is awaiting
              administrator review. Published events go live once approved.
            </span>
          </div>
        )}

        {!canEditProfile && (
          <div className="p-3.5 rounded-[4px] border border-alpine-500/35 bg-alpine-50/50 dark:bg-slate-900 text-xs font-mono text-slate-600 dark:text-slate-300 flex items-start gap-2">
            <ShieldCheck size={15} className="shrink-0 text-alpine-500 mt-0.5" />
            <span>
              <strong>Read-only access.</strong> Your role does not allow changes to the
              organisation profile — ask an owner or admin if something needs updating.
            </span>
          </div>
        )}

        {/* 2-Column Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: read-only details */}
          <div className="lg:col-span-7 space-y-6">
            <Card className="rounded-[6px] border border-alpine-500/35 dark:border-alpine-400/35 bg-white dark:bg-slate-900 shadow-card">
              <CardContent className="p-5 space-y-4">
                <div className="flex items-center gap-4 pb-4 border-b border-alpine-500/20">
                  <div className="w-20 h-20 rounded-[6px] bg-alpine-50/50 dark:bg-slate-900 border border-alpine-500/30 flex items-center justify-center overflow-hidden shrink-0">
                    {avatarUrl ? (
                      <OrganiserAvatar
                        name={name}
                        imageUrl={avatarUrl}
                        className="w-full h-full"
                        textClassName="text-2xl"
                      />
                    ) : (
                      <Building2 size={32} className="text-alpine-500 opacity-60" />
                    )}
                  </div>
                  <div className="min-w-0 space-y-1.5">
                    <h2 className="font-sans font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100 truncate">
                      {name || 'Organisation name'}
                    </h2>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusPill tone={status.tone}>
                        {status.tone === 'success' && <ShieldCheck size={11} />}
                        {status.label}
                      </StatusPill>
                      {slug && (
                        <span className="font-mono text-[10px] text-muted-foreground">/{slug}</span>
                      )}
                    </div>
                  </div>
                </div>

                <DetailList>
                  <DetailRow
                    icon={Mail}
                    label="Support email"
                    value={email}
                    href={email ? `mailto:${email}` : undefined}
                  />
                  <DetailRow
                    icon={Phone}
                    label="Phone / WhatsApp"
                    value={phone}
                    href={phone ? `tel:${phone.replace(/\s+/g, '')}` : undefined}
                    mono
                  />
                  <DetailRow
                    icon={ExternalLink}
                    label="Public page"
                    value={slug ? `/app/organisers/${slug}` : ''}
                    href={slug ? `/app/organisers/${slug}` : undefined}
                    external
                  />
                  <DetailBlock label="About">{description || undefined}</DetailBlock>
                </DetailList>
              </CardContent>
            </Card>
          </div>

          {/* Right: public brand preview */}
          <div className="lg:col-span-5 space-y-4">
            <div className="lg:sticky lg:top-20 space-y-4">
              <div className="flex items-center justify-between pb-1 border-b border-alpine-500/20">
                <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  Public Brand Preview
                </span>
                <span className="text-[10px] font-mono text-muted-foreground uppercase">
                  Attendee View
                </span>
              </div>

              <OrganiserBrandPreview
                name={name}
                description={description}
                email={email}
                phone={phone}
                avatarUrl={avatarUrl}
                statusLabel={status.tone === 'success' ? 'Verified organiser' : status.label}
                statusTone={status.tone}
              />

              <OrganiserBrandGuidelines />
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
