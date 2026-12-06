'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertCircle, ArrowLeft, Loader2, Plus, Trash2, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { OrganiserHeader } from '@/components/organiser/OrganiserHeader'

type Tenant = { id: number; name: string; roles?: string[] }
type EventOption = { id: number; title: string }
type Member = { id: number; name: string; email: string; roles: string[]; assignedEvents: number[] }

const ROLE_OPTIONS = [
  { value: 'tenant-owner', label: 'Owner' },
  { value: 'tenant-admin', label: 'Admin' },
  { value: 'tenant-manager', label: 'Manager' },
  { value: 'tenant-check-in', label: 'Check-in staff' },
  { value: 'tenant-viewer', label: 'Viewer' },
]

const isCheckIn = (roles: string[]) => roles.includes('tenant-check-in')

/**
 * Organisation team. Only owners can change roles; admins can look. Door staff
 * are added here with the `Check-in staff` role and, optionally, the events
 * they may scan (an empty list means every event in the organisation).
 */
export default function OrganiserTeamPage() {
  const [tenants, setTenants] = useState<Tenant[]>([])
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false)
  const [tenantId, setTenantId] = useState<number | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [events, setEvents] = useState<EventOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('tenant-check-in')
  const [assignedEventIds, setAssignedEventIds] = useState<number[]>([])

  const selectedTenant = tenants.find((tenant) => tenant.id === tenantId) || null
  // A platform admin may manage any organisation's team (the API already lets
  // them); an organiser needs the owner role on the selected organisation.
  const canManage = isPlatformAdmin || Boolean(selectedTenant?.roles?.includes('tenant-owner'))

  useEffect(() => {
    let active = true
    fetch('/api/organiser/me', { credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) throw new Error('You do not have organiser access.')
        return res.json()
      })
      .then((data) => {
        if (!active) return
        const list: Tenant[] = data?.tenants || []
        setTenants(list)
        setIsPlatformAdmin(Boolean(data?.user?.isPlatformAdmin))
        // Deep link from the people console: /organiser/team?tenantId=<id>
        const requested = Number(new URLSearchParams(window.location.search).get('tenantId') || '')
        const requestedTenant = Number.isInteger(requested)
          ? list.find((t) => t.id === requested)
          : undefined
        const owned =
          requestedTenant || list.find((t) => t.roles?.includes('tenant-owner')) || list[0]
        setTenantId(owned?.id ?? null)
      })
      .catch((err) => active && setError(err.message))
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!tenantId) return
    let active = true
    setLoading(true)
    setError(null)
    fetch(`/api/organiser/team?tenantId=${tenantId}`, { credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) throw new Error('Only owners and admins can view the team.')
        return res.json()
      })
      .then((data) => active && setMembers(data.members || []))
      .catch((err) => active && setError(err.message))
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [tenantId])

  // Event choices for assigning door staff to specific events.
  useEffect(() => {
    if (!tenantId) return
    let active = true
    fetch(`/api/organiser/events?limit=100&tenantId=${tenantId}`, { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return
        const list: any[] = Array.isArray(data?.events) ? data.events : []
        setEvents(list.map((event) => ({ id: event.id, title: event.title })))
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [tenantId])

  async function reload() {
    if (!tenantId) return
    const res = await fetch(`/api/organiser/team?tenantId=${tenantId}`, {
      credentials: 'include',
    })
    if (res.ok) {
      const data = await res.json()
      setMembers(data.members || [])
    }
  }

  function toggleEvent(id: number) {
    setAssignedEventIds((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    )
  }

  async function addMember(e: React.FormEvent) {
    e.preventDefault()
    if (!tenantId || !email.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/organiser/team', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId,
          email: email.trim(),
          roles: [role],
          assignedEvents: role === 'tenant-check-in' ? assignedEventIds : [],
        }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error || 'Could not add that person.')
      setEmail('')
      setAssignedEventIds([])
      await reload()
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function changeRole(member: Member, nextRole: string) {
    if (!tenantId || busy) return
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/organiser/team', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ tenantId, userId: member.id, roles: [nextRole] }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error || 'Could not change that role.')
      await reload()
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function changeAssignedEvents(member: Member, nextIds: number[]) {
    if (!tenantId || busy) return
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/organiser/team', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId,
          userId: member.id,
          roles: member.roles,
          assignedEvents: nextIds,
        }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error || 'Could not update those events.')
      await reload()
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function removeMember(member: Member) {
    if (!tenantId || busy) return
    if (!window.confirm(`Remove ${member.name || member.email} from this organisation?`)) return
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/organiser/team', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ tenantId, userId: member.id }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error || 'Could not remove that person.')
      await reload()
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <OrganiserHeader title="Team" />
      <div className="mx-auto w-full max-w-3xl px-4 py-10 space-y-6">
        <div className="space-y-1">
          <Link
            href="/organiser/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft size={12} /> Dashboard
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <Users size={20} /> Team
          </h1>
          <p className="text-sm text-muted-foreground">
            Add door staff, managers and admins. Check-in staff only see the scanner and guest list
            for the events you assign them — with none assigned they see every event.
          </p>
        </div>

        {tenants.length > 1 && (
          <div className="space-y-1.5">
            <label className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
              Organisation
            </label>
            <select
              value={tenantId ?? ''}
              onChange={(e) => setTenantId(Number(e.target.value))}
              className="h-10 w-full rounded-[4px] border border-border bg-background px-3 text-sm"
            >
              {tenants.map((tenant) => (
                <option key={tenant.id} value={tenant.id}>
                  {tenant.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {!canManage && !loading && (
          <div className="rounded-[6px] border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
            Only an organisation owner can change roles or assigned events. You can still view the
            team.
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-[6px] border border-red-500/20 bg-red-500/10 p-3 text-xs text-red-600 dark:text-red-400 font-mono">
            <AlertCircle size={14} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {canManage && (
          <form onSubmit={addMember} className="space-y-2">
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                type="email"
                placeholder="name@organisation.co.uk"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={busy}
                className="h-10 rounded-[4px]"
                required
              />
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="h-10 rounded-[4px] border border-border bg-background px-3 text-sm"
              >
                {ROLE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <Button type="submit" disabled={busy || !tenantId} className="h-10 rounded-[4px]">
                {busy ? <Loader2 className="animate-spin" size={14} /> : <Plus size={14} />}
                Add
              </Button>
            </div>

            {role === 'tenant-check-in' && (
              <div className="space-y-1.5 rounded-[6px] border border-border p-3">
                <p className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
                  Events this person may scan (optional)
                </p>
                {events.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No events yet — they will be able to scan every event.
                  </p>
                ) : (
                  <div className="max-h-32 space-y-1 overflow-y-auto">
                    {events.map((event) => (
                      <label key={event.id} className="flex items-center gap-2 text-xs">
                        <input
                          type="checkbox"
                          checked={assignedEventIds.includes(event.id)}
                          onChange={() => toggleEvent(event.id)}
                          disabled={busy}
                        />
                        <span className="truncate">{event.title}</span>
                      </label>
                    ))}
                  </div>
                )}
                <p className="text-[11px] text-muted-foreground">
                  Leave all unchecked to allow every event in the organisation.
                </p>
              </div>
            )}
          </form>
        )}

        <div className="rounded-[6px] border border-border divide-y divide-border">
          {loading ? (
            <div className="flex items-center justify-center py-10 text-muted-foreground">
              <Loader2 className="animate-spin" size={16} />
            </div>
          ) : members.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">No members yet.</p>
          ) : (
            members.map((member) => (
              <div key={member.id} className="space-y-2 p-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{member.name || 'Unnamed'}</p>
                    <p className="truncate text-xs text-muted-foreground">{member.email}</p>
                  </div>
                  <select
                    value={member.roles[0] || 'tenant-viewer'}
                    onChange={(e) => changeRole(member, e.target.value)}
                    disabled={busy || !canManage}
                    className="h-8 rounded-[4px] border border-border bg-background px-2 text-xs"
                  >
                    {ROLE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => removeMember(member)}
                      disabled={busy}
                      className="inline-flex h-8 items-center gap-1 rounded-[4px] border border-border px-2 text-xs text-muted-foreground hover:text-red-600"
                    >
                      <Trash2 size={12} /> Remove
                    </button>
                  )}
                </div>

                {isCheckIn(member.roles) && (
                  <div className="space-y-1.5 rounded-[4px] bg-muted/30 p-2.5">
                    <p className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
                      Assigned events
                    </p>
                    {events.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No events yet.</p>
                    ) : (
                      <div className="max-h-28 space-y-1 overflow-y-auto">
                        {events.map((event) => (
                          <label key={event.id} className="flex items-center gap-2 text-xs">
                            <input
                              type="checkbox"
                              checked={member.assignedEvents.includes(event.id)}
                              onChange={() =>
                                changeAssignedEvents(
                                  member,
                                  member.assignedEvents.includes(event.id)
                                    ? member.assignedEvents.filter((id) => id !== event.id)
                                    : [...member.assignedEvents, event.id],
                                )
                              }
                              disabled={busy || !canManage}
                            />
                            <span className="truncate">{event.title}</span>
                          </label>
                        ))}
                      </div>
                    )}
                    <p className="text-[11px] text-muted-foreground">
                      {member.assignedEvents.length === 0
                        ? 'No events assigned — can scan every event.'
                        : `${member.assignedEvents.length} assigned.`}
                    </p>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </>
  )
}
