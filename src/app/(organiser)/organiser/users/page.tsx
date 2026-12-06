'use client'

import React, { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { format } from 'date-fns'
import {
  Search,
  Users,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { OrganiserHeader } from '@/components/organiser/OrganiserHeader'
import {
  PLATFORM_ROLE_DESCRIPTIONS,
  PLATFORM_ROLE_LABELS,
  PLATFORM_ROLES,
} from '@/access/platformRoles'

type Membership = { tenantId: number | null; tenantName: string; roles: string[] }

type Person = {
  id: number
  name: string
  email: string
  role: string
  createdAt: string | null
  memberships: Membership[]
}

type Payload = {
  users: Person[]
  totalDocs: number
  page: number
  totalPages: number
  counts: Record<string, number>
  viewerId: number | string
}

const PERSON_ROLE_LABEL: Record<string, string> = {
  'tenant-owner': 'Owner',
  'tenant-admin': 'Admin',
  'tenant-manager': 'Manager',
  'tenant-check-in': 'Door',
  'tenant-viewer': 'Viewer',
}

const roleTone: Record<string, string> = {
  'super-admin': 'border-alpine-500/40 bg-alpine-500/10 text-alpine-700 dark:text-alpine-300',
  moderator: 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-400',
  user: 'border-slate-400/30 bg-slate-500/10 text-slate-600 dark:text-slate-300',
}

export default function UsersPage() {
  const router = useRouter()
  const [allowed, setAllowed] = useState<boolean | null>(null)
  const [data, setData] = useState<Payload | null>(null)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [savingId, setSavingId] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    fetch('/api/organiser/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((me) => {
        const admin = Boolean(me?.user?.isPlatformAdmin)
        setAllowed(admin)
        if (!admin) router.replace('/organiser/dashboard')
      })
      .catch(() => setAllowed(false))
  }, [router])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ page: String(page), limit: '25' })
      if (query) params.set('search', query)
      const res = await fetch(`/api/organiser/users?${params.toString()}`)
      if (!res.ok)
        throw new Error((await res.json().catch(() => null))?.error || 'Could not load people.')
      setData(await res.json())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load people.')
    } finally {
      setLoading(false)
    }
  }, [page, query])

  useEffect(() => {
    if (allowed) load()
  }, [allowed, load])

  const changeRole = async (person: Person, nextRole: string) => {
    const previous = person.role
    setSavingId(person.id)
    setError('')
    setNotice('')
    // Optimistic: the select has already moved, keep the row in step.
    setData((current) =>
      current
        ? {
            ...current,
            users: current.users.map((u) => (u.id === person.id ? { ...u, role: nextRole } : u)),
            counts: {
              ...current.counts,
              [previous]: Math.max((current.counts[previous] ?? 1) - 1, 0),
              [nextRole]: (current.counts[nextRole] ?? 0) + 1,
            },
          }
        : current,
    )

    try {
      const res = await fetch(`/api/organiser/users/${person.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: nextRole }),
      })
      if (!res.ok) {
        throw new Error((await res.json().catch(() => null))?.error || 'Could not change the role.')
      }
      setNotice(
        `${person.email} is now a ${PLATFORM_ROLE_LABELS[nextRole as keyof typeof PLATFORM_ROLE_LABELS] || nextRole}.`,
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not change the role.')
      load()
    } finally {
      setSavingId(null)
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-50 pb-20">
      <OrganiserHeader title="Users" />

      <main className="container mx-auto px-4 md:px-6 py-6 space-y-5 max-w-6xl">
        {allowed === null && (
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span className="font-mono uppercase tracking-wider text-[11px]">Checking access…</span>
          </div>
        )}

        {allowed === false && (
          <div className="rounded-[6px] border border-rose-500/30 bg-rose-500/5 p-4 flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>People management is limited to super admins.</span>
          </div>
        )}

        {allowed && (
          <>
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
              <div>
                <h1 className="font-sans text-xl sm:text-2xl font-bold tracking-tight">People</h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Every account on the platform. Upgrade or downgrade platform roles; organiser
                  access comes from organisation memberships.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {data ? `${data.totalDocs} accounts` : '—'}
                </span>
                <Link
                  href="/admin/collections/users"
                  className="h-8 px-2.5 inline-flex items-center rounded-[4px] border border-alpine-500/35 dark:border-alpine-400/35 bg-white dark:bg-slate-800 hover:bg-alpine-500/10 font-mono text-[11px] text-slate-700 dark:text-slate-200 transition-colors"
                >
                  ADMIN VIEW →
                </Link>
              </div>
            </div>

            {/* Role totals */}
            <div className="grid grid-cols-3 gap-2.5">
              {PLATFORM_ROLES.map((role) => (
                <div
                  key={role}
                  className="rounded-[6px] border border-alpine-500/25 dark:border-alpine-400/25 bg-white dark:bg-slate-900 px-3 py-2.5"
                >
                  <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                    {PLATFORM_ROLE_LABELS[role]}
                  </p>
                  <p className="text-lg font-semibold tracking-tight mt-0.5">
                    {data ? (data.counts[role] ?? 0) : '—'}
                  </p>
                </div>
              ))}
            </div>

            {/* Search */}
            <form
              onSubmit={(e) => {
                e.preventDefault()
                setPage(1)
                setQuery(search.trim())
              }}
              className="flex items-center gap-2"
            >
              <div className="relative flex-1">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by email or name"
                  className="w-full h-9 pl-8 pr-3 rounded-[4px] border border-alpine-500/35 dark:border-alpine-400/35 bg-white dark:bg-slate-900 text-xs focus:outline-none focus:ring-1 focus:ring-alpine-500/50"
                />
              </div>
              <button
                type="submit"
                className="h-9 px-3 rounded-[4px] bg-alpine-600 hover:bg-alpine-700 text-white font-mono text-[11px] uppercase tracking-wider transition-colors"
              >
                Search
              </button>
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('')
                    setQuery('')
                    setPage(1)
                  }}
                  className="h-9 px-2.5 rounded-[4px] border border-alpine-500/35 dark:border-alpine-400/35 font-mono text-[11px] uppercase tracking-wider text-slate-600 dark:text-slate-300 hover:bg-alpine-500/10 transition-colors"
                >
                  Clear
                </button>
              )}
            </form>

            {error && (
              <div className="rounded-[4px] border border-rose-500/30 bg-rose-500/5 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            {notice && !error && (
              <div className="rounded-[4px] border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>{notice}</span>
              </div>
            )}

            {/* Table */}
            <div className="rounded-[6px] border border-alpine-500/25 dark:border-alpine-400/25 bg-white dark:bg-slate-900 overflow-hidden shadow-card">
              <div className="hidden md:grid grid-cols-[1.6fr_0.9fr_1.2fr_0.6fr] gap-3 px-3.5 py-2 border-b border-alpine-500/20 dark:border-alpine-400/20 bg-slate-50/60 dark:bg-slate-950/40">
                {['Account', 'Platform role', 'Organisations', 'Joined'].map((h) => (
                  <span
                    key={h}
                    className="font-mono text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400"
                  >
                    {h}
                  </span>
                ))}
              </div>

              {loading && !data && (
                <div className="px-3.5 py-6 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading people…</span>
                </div>
              )}

              {data?.users.length === 0 && (
                <div className="px-3.5 py-8 text-center">
                  <Users className="w-5 h-5 mx-auto text-slate-400" />
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    No accounts match “{query}”.
                  </p>
                </div>
              )}

              {data?.users.map((person) => {
                const isSelf = String(person.id) === String(data.viewerId)
                const saving = savingId === person.id
                return (
                  <div
                    key={person.id}
                    className="grid grid-cols-1 md:grid-cols-[1.6fr_0.9fr_1.2fr_0.6fr] gap-2 md:gap-3 px-3.5 py-3 border-b border-alpine-500/15 dark:border-alpine-400/15 last:border-b-0 items-center"
                  >
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-medium truncate">
                        {person.name || person.email.split('@')[0]}
                        {isSelf && (
                          <span className="ml-1.5 font-mono text-[10px] uppercase tracking-wider text-slate-400">
                            you
                          </span>
                        )}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {person.email}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-flex items-center rounded-[3px] border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider md:hidden ${roleTone[person.role] || roleTone.user}`}
                      >
                        {PLATFORM_ROLE_LABELS[person.role as keyof typeof PLATFORM_ROLE_LABELS] ||
                          person.role}
                      </span>
                      <select
                        value={person.role}
                        disabled={isSelf || saving}
                        title={
                          isSelf
                            ? 'You cannot change your own platform role.'
                            : PLATFORM_ROLE_DESCRIPTIONS[
                                person.role as keyof typeof PLATFORM_ROLE_DESCRIPTIONS
                              ]
                        }
                        onChange={(e) => changeRole(person, e.target.value)}
                        className="h-8 w-full max-w-[9.5rem] px-2 rounded-[4px] border border-alpine-500/35 dark:border-alpine-400/35 bg-white dark:bg-slate-800 text-[11px] disabled:opacity-60 focus:outline-none focus:ring-1 focus:ring-alpine-500/50"
                      >
                        {PLATFORM_ROLES.map((role) => (
                          <option key={role} value={role}>
                            {PLATFORM_ROLE_LABELS[role]}
                          </option>
                        ))}
                      </select>
                      {saving && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-alpine-500 shrink-0" />
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1 min-w-0">
                      {person.memberships.length === 0 ? (
                        <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                          fan account
                        </span>
                      ) : (
                        person.memberships.map((m) => (
                          <Link
                            key={`${person.id}-${m.tenantId}`}
                            href={
                              m.tenantId
                                ? `/organiser/team?tenantId=${m.tenantId}`
                                : '/organiser/team'
                            }
                            className="inline-flex items-center gap-1 rounded-[3px] border border-alpine-500/25 dark:border-alpine-400/25 bg-alpine-500/5 px-1.5 py-0.5 text-[10px] text-slate-600 dark:text-slate-300 truncate max-w-full hover:bg-alpine-500/15 transition-colors"
                            title={`${m.tenantName} — ${m.roles
                              .map((r) => PERSON_ROLE_LABEL[r] || r)
                              .join(', ')}. Open the organisation team.`}
                          >
                            <span className="truncate max-w-[9rem]">{m.tenantName}</span>
                            <span className="font-mono uppercase tracking-wider text-alpine-600 dark:text-alpine-400">
                              {m.roles.map((r) => PERSON_ROLE_LABEL[r] || r).join('/')}
                            </span>
                          </Link>
                        ))
                      )}
                    </div>

                    <span className="font-mono text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {person.createdAt ? format(new Date(person.createdAt), 'd MMM yyyy') : '—'}
                    </span>
                  </div>
                )
              })}
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Organiser access is per organisation, not a platform role. Open a member&apos;s
              organisation chip to change their role there (owner, admin, manager, door, viewer), or
              use{' '}
              <Link
                href="/organiser/team"
                className="text-alpine-600 dark:text-alpine-400 hover:underline"
              >
                Team
              </Link>{' '}
              for any organisation.
            </p>

            {/* Pagination */}
            {data && data.totalPages > 1 && (
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(p - 1, 1))}
                  disabled={page <= 1 || loading}
                  className="h-8 px-2.5 inline-flex items-center gap-1 rounded-[4px] border border-alpine-500/35 dark:border-alpine-400/35 font-mono text-[11px] uppercase tracking-wider disabled:opacity-50 hover:bg-alpine-500/10 transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Prev
                </button>
                <span className="font-mono text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Page {data.page} of {data.totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(p + 1, data.totalPages))}
                  disabled={page >= data.totalPages || loading}
                  className="h-8 px-2.5 inline-flex items-center gap-1 rounded-[4px] border border-alpine-500/35 dark:border-alpine-400/35 font-mono text-[11px] uppercase tracking-wider disabled:opacity-50 hover:bg-alpine-500/10 transition-colors"
                >
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  )
}
