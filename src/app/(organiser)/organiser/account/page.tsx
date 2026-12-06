'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  Bell,
  Building2,
  CalendarClock,
  Languages,
  Mail,
  Phone,
  ScanLine,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { OrganiserAvatar } from '@/components/ui/organiser-avatar'
import { OrganiserHeader } from '@/components/organiser/OrganiserHeader'
import { DetailList, DetailRow, StatusPill } from '@/components/organiser/DetailRow'
import { authClient } from '@/lib/auth/client'
import { getThumbnailImageUrl } from '@/utilities/getCardImageUrl'
import { TAG_OPTIONS } from '@/config/tags'

/** Wording matches the team page and the Users collection role options. */
const ROLE_LABELS: Record<string, string> = {
  'tenant-owner': 'Owner',
  'tenant-admin': 'Admin',
  'tenant-manager': 'Manager',
  'tenant-check-in': 'Check-in staff',
  'tenant-viewer': 'Viewer',
}

const PLATFORM_ROLE_LABELS: Record<string, string> = {
  user: 'User',
  moderator: 'Moderator',
  'super-admin': 'Super Admin',
}

const GENDER_LABELS: Record<string, string> = {
  male: 'Male',
  female: 'Female',
  other: 'Other',
  'prefer-not-to-say': 'Prefer not to say',
}

const LANGUAGE_LABELS: Record<string, string> = {
  en: 'English (UK)',
  ne: 'Nepali',
}

const PERMISSION_LABELS: Record<string, string> = {
  'manage-events': 'Create and edit events',
  'manage-money': 'Revenue, payouts and refunds',
  'manage-profile': 'Organisation profile',
  'view-team': 'View the team',
  'manage-team': 'Manage the team',
  'delete-organisation': 'Delete the organisation',
  scan: 'Door scanner',
}

/** One organisation row from `/api/organiser/me`. */
type MeTenant = {
  id: number
  name: string
  slug?: string
  roles?: string[]
  permissions?: string[]
  assignedEvents?: Array<string | number>
  /** false when the list is the super-admin's "every organisation" view. */
  isMembership?: boolean
}

type UserDoc = {
  id: string | number
  name?: string
  email?: string
  emailVerified?: boolean
  phoneNumber?: string
  gender?: string
  language?: string
  role?: string
  createdAt?: string
  image?: unknown
  notifications?: { push?: boolean; email?: boolean }
  subscribedCategories?: string[]
  tenants?: Array<{
    tenant?: { id: number; name?: string; slug?: string } | number
    roles?: string[]
    assignedEvents?: unknown[]
  }>
}

type MembershipRow = {
  key: string
  name: string
  roles: string[]
  assignedEvents: string[]
  assignedEventsCount: number
}

const tagLabel = (value: string): string =>
  TAG_OPTIONS.find((option) => option.value === value)?.label || value

const roleList = (roles: string[]): string =>
  roles.length ? roles.map((role) => ROLE_LABELS[role] || role).join(' · ') : 'No role assigned'

/** Assigned events may arrive populated (title), as ids, or as nulls. */
const normaliseAssignedEvents = (
  events: unknown,
): Pick<MembershipRow, 'assignedEvents' | 'assignedEventsCount'> => {
  const list = Array.isArray(events) ? events : []
  const titles = list
    .map((event) =>
      event && typeof event === 'object' && 'title' in (event as Record<string, unknown>)
        ? String((event as { title?: unknown }).title || '')
        : '',
    )
    .filter((title) => title.length > 0)
  return { assignedEvents: titles, assignedEventsCount: list.length }
}

/**
 * Read-only detail page for the signed-in organiser: who they are signed in
 * as, their platform role, every organisation they belong to with the role
 * they hold there, and the capabilities the workspace grants them.
 *
 * Personal details are edited from the Afno Events account (or by support), so
 * nothing here writes — it exists to make the session legible, especially for
 * viewer and check-in members.
 */
export default function OrganiserAccountPage() {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [forbidden, setForbidden] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [user, setUser] = useState<UserDoc | null>(null)
  const [meUser, setMeUser] = useState<{
    name?: string
    email?: string
    role?: string
    isPlatformAdmin?: boolean
  } | null>(null)
  const [memberships, setMemberships] = useState<MembershipRow[]>([])
  // Super-admins with no membership rows see every organisation; that list is
  // not a list of their memberships, so it must not be presented as one.
  const [allOrganisations, setAllOrganisations] = useState(false)
  const [active, setActive] = useState<MeTenant | null>(null)

  useEffect(() => {
    document.title = 'Your Account | Afno Events'
  }, [])

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const meRes = await fetch('/api/organiser/me', { credentials: 'include' })
        if (meRes.status === 401) {
          if (!cancelled) setForbidden(true)
          router.replace('/organiser/login')
          return
        }
        if (!meRes.ok) {
          if (!cancelled) setForbidden(true)
          return
        }

        const me = await meRes.json()
        const meTenants: MeTenant[] = Array.isArray(me?.tenants) ? me.tenants : []
        if (cancelled) return

        const listAll = meTenants.length > 0 && meTenants.every((t) => t.isMembership === false)
        setAllOrganisations(listAll)
        setActive(meTenants[0] || null)
        setMeUser({
          name: me?.user?.name,
          email: me?.user?.email,
          role: me?.user?.role,
          isPlatformAdmin: Boolean(me?.user?.isPlatformAdmin),
        })

        // Fallback rows so the organisations are still named if the user
        // document cannot be read.
        setMemberships(
          listAll
            ? []
            : meTenants.map((tenant) => ({
                key: String(tenant.id),
                name: tenant.name,
                roles: tenant.roles || [],
                ...normaliseAssignedEvents(tenant.assignedEvents),
              })),
        )

        const session = await authClient.getSession().catch(() => null)
        const liveUser = session?.data?.user as
          | { id?: string | number; name?: string; email?: string; image?: string }
          | undefined
        if (cancelled) return
        if (liveUser) {
          setMeUser((current) => ({
            name: liveUser.name || current?.name,
            email: liveUser.email || current?.email,
            role: current?.role,
            isPlatformAdmin: current?.isPlatformAdmin,
          }))
        }

        const userId = liveUser?.id || me?.user?.id
        if (!userId) return

        // depth 1 populates `tenants.tenant` and `tenants.assignedEvents`.
        const userRes = await fetch(`/api/users/${userId}?depth=1`, { credentials: 'include' })
        if (!userRes.ok) return // Identity card still renders from the session.
        const doc: UserDoc = await userRes.json()
        if (cancelled) return
        setUser(doc)

        const rows = Array.isArray(doc.tenants) ? doc.tenants : []
        if (rows.length > 0 && !listAll) {
          setMemberships(
            rows.map((row, index) => {
              const tenant =
                typeof row.tenant === 'object' && row.tenant !== null ? row.tenant : null
              return {
                key: String(tenant?.id ?? index),
                name: tenant?.name || 'Organisation',
                roles: Array.isArray(row.roles) ? row.roles : [],
                ...normaliseAssignedEvents(row.assignedEvents),
              }
            }),
          )
        }
      } catch {
        if (!cancelled) setError('Some account details could not be loaded.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [router])

  if (loading) {
    return (
      <>
        <OrganiserHeader title="Account" />
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
          <Skeleton className="h-4 w-32 rounded-[2px]" />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 space-y-4">
              <Skeleton className="h-64 w-full rounded-[6px]" />
            </div>
            <div className="lg:col-span-5 space-y-4">
              <Skeleton className="h-48 w-full rounded-[6px]" />
            </div>
          </div>
        </div>
      </>
    )
  }

  if (forbidden) {
    return (
      <>
        <OrganiserHeader title="Account" />
        <div className="mx-auto max-w-md py-16 px-4 text-center space-y-4">
          <UserIcon size={40} className="mx-auto text-alpine-500 opacity-60" />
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

  const detailsReady = Boolean(user)
  const name = (user?.name || meUser?.name || '').trim()
  const email = (user?.email || meUser?.email || '').trim()
  const avatarUrl = getThumbnailImageUrl(user?.image) || null
  const platformRole = meUser?.role || (meUser?.isPlatformAdmin ? 'super-admin' : '')
  const activeRoles = active?.roles || []
  const isCheckInOnly =
    !allOrganisations &&
    activeRoles.includes('tenant-check-in') &&
    !activeRoles.some(
      (role) => role === 'tenant-owner' || role === 'tenant-admin' || role === 'tenant-manager',
    )
  const permissions: string[] = Array.isArray(active?.permissions) ? active.permissions : []
  const categories = Array.isArray(user?.subscribedCategories) ? user.subscribedCategories : []
  const activeMembership = memberships.find((row) => String(row.key) === String(active?.id)) || null

  const memberSince = user?.createdAt
    ? new Date(user.createdAt).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : ''

  return (
    <>
      <OrganiserHeader title="Account" />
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
                Your Account
              </h1>
              <p className="text-xs sm:text-sm font-mono text-muted-foreground mt-0.5">
                The person behind this session and what the workspace lets you do.
              </p>
            </div>
            <Button
              asChild
              variant="outline"
              className="h-9 px-3 rounded-[4px] font-mono text-xs border-alpine-500/35 hover:bg-alpine-50 dark:hover:bg-slate-800 shrink-0"
            >
              <Link href="/organiser/profile">ORGANISATION PROFILE</Link>
            </Button>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-[4px] border border-red-500/30 bg-red-500/10 text-xs font-mono text-red-600 dark:text-red-400 flex items-center gap-2">
            <AlertCircle size={14} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: identity + memberships */}
          <div className="lg:col-span-7 space-y-6">
            <Card className="rounded-[6px] border border-alpine-500/35 dark:border-alpine-400/35 bg-white dark:bg-slate-900 shadow-card">
              <CardContent className="p-5 space-y-4">
                <div className="flex items-center gap-4 pb-4 border-b border-alpine-500/20">
                  <div className="w-16 h-16 rounded-full bg-alpine-50/60 dark:bg-slate-900 border border-alpine-500/30 flex items-center justify-center overflow-hidden shrink-0">
                    <OrganiserAvatar
                      name={name || email}
                      imageUrl={avatarUrl}
                      className="w-full h-full"
                      textClassName="text-xl"
                    />
                  </div>
                  <div className="min-w-0 space-y-1.5">
                    <h2 className="font-sans font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100 truncate">
                      {name || 'Signed-in organiser'}
                    </h2>
                    {email && (
                      <p className="font-mono text-xs text-muted-foreground truncate">{email}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {detailsReady ? (
                        user?.emailVerified ? (
                          <StatusPill tone="success">
                            <BadgeCheck size={11} /> Email verified
                          </StatusPill>
                        ) : (
                          <StatusPill tone="warning">Email unverified</StatusPill>
                        )
                      ) : (
                        <StatusPill tone="neutral">Details unavailable</StatusPill>
                      )}
                      {platformRole && (
                        <StatusPill tone="neutral">
                          {PLATFORM_ROLE_LABELS[platformRole] || platformRole}
                        </StatusPill>
                      )}
                    </div>
                  </div>
                </div>

                {detailsReady ? (
                  <DetailList>
                    <DetailRow icon={Phone} label="Phone" value={user?.phoneNumber} mono />
                    <DetailRow
                      icon={UserIcon}
                      label="Gender"
                      value={user?.gender ? GENDER_LABELS[user.gender] || user.gender : ''}
                    />
                    <DetailRow
                      icon={Languages}
                      label="Language"
                      value={user?.language ? LANGUAGE_LABELS[user.language] || user.language : ''}
                    />
                    <DetailRow icon={CalendarClock} label="Member since" value={memberSince} mono />
                  </DetailList>
                ) : (
                  <p className="text-[11px] font-mono text-muted-foreground italic">
                    Personal details could not be loaded for this account.
                  </p>
                )}

                <p className="pt-1 text-[11px] font-mono text-muted-foreground leading-relaxed border-t border-alpine-500/15">
                  These details come from your Afno Events account. Contact support to change your
                  email address.
                </p>
              </CardContent>
            </Card>

            <Card className="rounded-[6px] border border-alpine-500/35 dark:border-alpine-400/35 bg-white dark:bg-slate-900 shadow-card">
              <CardContent className="p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-mono font-bold text-xs uppercase tracking-wider text-slate-800 dark:text-slate-200">
                    Organisation memberships
                  </h3>
                  <span className="font-mono text-[10px] text-muted-foreground uppercase">
                    {allOrganisations
                      ? 'Platform admin'
                      : `${memberships.length} ${
                          memberships.length === 1 ? 'organisation' : 'organisations'
                        }`}
                  </span>
                </div>

                {allOrganisations ? (
                  <p className="text-[11px] font-mono text-muted-foreground leading-relaxed">
                    As a platform administrator you can work in every organisation. Individual
                    memberships are managed from each organisation&apos;s team page.
                  </p>
                ) : memberships.length === 0 ? (
                  <p className="text-[11px] font-mono text-muted-foreground italic">
                    No organisations linked to this account yet.
                  </p>
                ) : (
                  <div className="divide-y divide-alpine-500/15">
                    {memberships.map((row) => (
                      <div key={row.key} className="flex items-start gap-3 py-2.5">
                        <div className="w-8 h-8 rounded-[4px] bg-alpine-50/50 dark:bg-slate-800 border border-alpine-500/25 flex items-center justify-center shrink-0">
                          <Building2 size={14} className="text-alpine-500" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {row.name}
                            </p>
                            {String(row.key) === String(active?.id) && (
                              <StatusPill tone="neutral">Current</StatusPill>
                            )}
                          </div>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            {roleList(row.roles)}
                          </p>
                          {row.roles.includes('tenant-check-in') && (
                            <p className="mt-1 flex items-center gap-1 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                              <ScanLine size={11} className="text-alpine-500 shrink-0" />
                              {row.assignedEvents.length > 0
                                ? `Scans: ${row.assignedEvents.slice(0, 2).join(', ')}${
                                    row.assignedEvents.length > 2
                                      ? ` +${row.assignedEvents.length - 2} more`
                                      : ''
                                  }`
                                : row.assignedEventsCount > 0
                                  ? `Scans: ${row.assignedEventsCount} assigned events`
                                  : 'Scans: all events'}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Right: capabilities + preferences */}
          <div className="lg:col-span-5 space-y-4">
            <div className="lg:sticky lg:top-20 space-y-4">
              <Card className="rounded-[6px] border border-alpine-500/35 dark:border-alpine-400/35 bg-white dark:bg-slate-900 shadow-card">
                <CardContent className="p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                      What you can do here
                    </span>
                    <span className="text-[10px] font-mono text-muted-foreground uppercase truncate max-w-[130px]">
                      {allOrganisations ? 'All organisations' : active?.name || 'No organisation'}
                    </span>
                  </div>

                  {isCheckInOnly && (
                    <p className="text-[11px] font-mono text-muted-foreground leading-relaxed">
                      Door staff: you can scan tickets
                      {activeMembership
                        ? activeMembership.assignedEventsCount > 0
                          ? ' for your assigned events.'
                          : ' for every event in this organisation.'
                        : '.'}
                    </p>
                  )}

                  {permissions.length === 0 ? (
                    <p className="text-[11px] font-mono text-muted-foreground italic leading-relaxed">
                      Read-only membership: you can view the workspace but not change anything.
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {permissions.map((permission) => (
                        <li
                          key={permission}
                          className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300"
                        >
                          <BadgeCheck size={13} className="text-emerald-500 shrink-0" />
                          {PERMISSION_LABELS[permission] || permission}
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="pt-2 border-t border-alpine-500/15">
                    <p className="text-[10px] font-mono text-muted-foreground leading-relaxed">
                      {allOrganisations
                        ? 'Platform administrators hold every capability in every organisation.'
                        : `Your capabilities come from your role${
                            active ? ` in ${active.name}` : ''
                          }. An owner can change them from the team page.`}
                    </p>
                  </div>
                </CardContent>
              </Card>

              {detailsReady && (
                <Card className="rounded-[6px] border border-alpine-500/25 dark:border-alpine-400/25 bg-alpine-50/40 dark:bg-slate-900 shadow-card">
                  <CardContent className="p-5 space-y-2">
                    <span className="flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      <Bell size={12} className="text-alpine-500" /> Notification preferences
                    </span>
                    <div className="space-y-1 text-[11px] font-mono text-muted-foreground">
                      <p>
                        Push notifications: {user?.notifications?.push === false ? 'Off' : 'On'}
                      </p>
                      <p>
                        Email notifications: {user?.notifications?.email === false ? 'Off' : 'On'}
                      </p>
                      <p>
                        Followed categories:{' '}
                        {categories.length > 0 ? categories.map(tagLabel).join(', ') : 'None'}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              )}

              <div className="rounded-[6px] border border-alpine-500/25 dark:border-alpine-400/25 bg-alpine-50/40 dark:bg-slate-900 p-4 space-y-1.5">
                <span className="flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  <ShieldCheck size={12} className="text-alpine-500" /> Read-only page
                </span>
                <p className="text-[11px] font-mono text-muted-foreground leading-relaxed">
                  Account details, roles and permissions are managed elsewhere — by you in the Afno
                  Events app, or by an owner from the organisation team page.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
