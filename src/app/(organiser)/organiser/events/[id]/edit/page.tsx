'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, ArrowUpRight, ExternalLink, Loader2, Trash2, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { EventForm, EventFormData } from '@/components/organiser/EventForm'
import { OrganiserHeader } from '@/components/organiser/OrganiserHeader'
import { DeleteEventDialog } from '@/components/organiser/DeleteEventDialog'

export default function EditEventPage() {
  const params = useParams()
  const router = useRouter()
  const id = params?.id as string

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [eventData, setEventData] = useState<EventFormData | null>(null)
  const [isTenantVerified, setIsTenantVerified] = useState(true)
  const [isModeratorMode, setIsModeratorMode] = useState(false)
  const [approvalStatus, setApprovalStatus] = useState<string>('draft')
  const [resubmitting, setResubmitting] = useState(false)
  const [resubmitError, setResubmitError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [myTenants, setMyTenants] = useState<any[]>([])
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false)

  useEffect(() => {
    fetch('/api/organiser/me', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        // Moderators author drafts only, whatever the organisation's status is.
        const moderatorMode = data?.user?.role === 'moderator'
        setIsModeratorMode(moderatorMode)
        setIsPlatformAdmin(Boolean(data?.user?.isPlatformAdmin))
        setMyTenants(Array.isArray(data?.tenants) ? data.tenants : [])
        if (data?.tenants && Array.isArray(data.tenants)) {
          const verified = data.tenants.some((t: any) => t.verified || t.status === 'verified')
          setIsTenantVerified(moderatorMode ? false : Boolean(verified))
        } else {
          setIsTenantVerified(!moderatorMode)
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    let active = true
    async function load() {
      try {
        const res = await fetch(`/api/organiser/events/${id}`, { credentials: 'include' })
        if (!active) return
        if (res.status === 401) {
          router.replace('/organiser/login')
          return
        }
        if (!res.ok) throw new Error('Failed to load event')
        const data = await res.json()
        if (!active) return
        setApprovalStatus(data.approvalStatus || 'draft')

        const cover = typeof data.coverImage === 'object' ? data.coverImage : null
        setEventData({
          id: data.id,
          title: data.title,
          description: data.description || '',
          coverImage: cover?.id || data.coverImage || null,
          coverImageUrl: cover?.sizes?.thumbnail?.url || cover?.url || null,
          startDatetime: data.startDatetime,
          endDatetime: data.endDatetime,
          location: data.location,
          tags: data.tags || [],
          pricing: data.pricing,
          enabled: data.enabled ?? true,
          isBookable: data.isBookable ?? true,
          publish: data.enabled ?? true,
          tenant: data.tenant ?? null,
          limitOneOrderPerAccount: data.limitOneOrderPerAccount ?? false,
        })
      } catch (err: any) {
        if (active) setError(err.message || 'Failed to load event')
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => {
      active = false
    }
  }, [id, router])

  const handleUpdate = async (formData: any) => {
    const res = await fetch(`/api/organiser/events/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(formData),
      credentials: 'include',
    })

    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Failed to update event' }))
      throw new Error(err.error || 'Failed to update event')
    }

    router.push('/organiser/dashboard')
  }

  // Status-only update: the PATCH endpoint leaves pricing untouched when it is
  // not supplied, so this resubmits the current event without re-sending the
  // whole form.
  const handleResubmit = async (wantPublish: boolean) => {
    setResubmitting(true)
    setResubmitError(null)
    try {
      const res = await fetch(`/api/organiser/events/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ publish: wantPublish }),
        credentials: 'include',
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Failed to resubmit event' }))
        throw new Error(err.error || 'Failed to resubmit event')
      }
      const updated = await res.json().catch(() => null)
      setApprovalStatus(
        updated?.approvalStatus || (isTenantVerified ? 'approved' : 'pending_review'),
      )
    } catch (err: any) {
      setResubmitError(err.message || 'Failed to resubmit event')
    } finally {
      setResubmitting(false)
    }
  }

  // Who may destroy this event: the capability is per-organisation, so match on
  // the event's own tenant rather than assuming it is the first membership.
  // Moderators never hold it (their permission set has no delete-event), which
  // keeps this page in step with the dashboard's trash button.
  const eventTenantId =
    eventData?.tenant && typeof eventData.tenant === 'object'
      ? (eventData.tenant as any).id
      : eventData?.tenant
  const eventTenant =
    myTenants.find((t: any) => Number(t.id) === Number(eventTenantId)) ?? myTenants[0]
  const eventPermissions: string[] = Array.isArray(eventTenant?.permissions)
    ? eventTenant.permissions
    : []
  const canDelete = isPlatformAdmin || eventPermissions.includes('delete-event')

  if (loading) {
    return (
      <>
        <OrganiserHeader title="Edit Event" />
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
          <div className="space-y-2">
            <Skeleton className="h-4 w-32 rounded-[2px]" />
            <Skeleton className="h-8 w-64 rounded-[4px]" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-7 xl:col-span-7 space-y-6">
              <div className="rounded-[6px] border border-alpine-500/20 p-5 space-y-4 bg-white dark:bg-slate-900">
                <Skeleton className="h-5 w-36 rounded-[2px]" />
                <Skeleton className="h-9 w-full rounded-[4px]" />
                <Skeleton className="h-20 w-full rounded-[4px]" />
              </div>
              <div className="rounded-[6px] border border-alpine-500/20 p-5 space-y-4 bg-white dark:bg-slate-900">
                <Skeleton className="h-5 w-36 rounded-[2px]" />
                <Skeleton className="h-36 w-28 rounded-[4px]" />
              </div>
            </div>
            <div className="lg:col-span-5 xl:col-span-5">
              <div className="rounded-[6px] border border-alpine-500/20 p-5 space-y-4 bg-white dark:bg-slate-900">
                <Skeleton className="h-4 w-40 rounded-[2px]" />
                <Skeleton className="aspect-[16/10] w-full rounded-[4px]" />
                <Skeleton className="h-6 w-3/4 rounded-[2px]" />
              </div>
            </div>
          </div>
        </div>
      </>
    )
  }

  if (error || !eventData) {
    return (
      <>
        <OrganiserHeader title="Edit Event" />
        <div className="mx-auto max-w-4xl px-4 py-16 text-center space-y-4">
          <p className="text-destructive font-mono font-semibold text-sm">
            {error || 'Event not found'}
          </p>
          <Button
            asChild
            variant="outline"
            className="rounded-[4px] font-mono text-xs border-alpine-500/30"
          >
            <Link href="/organiser/dashboard">Return to dashboard</Link>
          </Button>
        </div>
      </>
    )
  }

  return (
    <>
      <OrganiserHeader title="Edit Event" />
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <Link
              href="/organiser/dashboard"
              className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-muted-foreground hover:text-foreground mb-3 transition-colors"
            >
              <ArrowLeft size={13} className="text-alpine-500" /> Back to Dashboard
            </Link>
            <h1 className="text-xl sm:text-2xl font-sans font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Edit Event
            </h1>
            <p className="text-xs sm:text-sm font-mono text-muted-foreground mt-0.5">
              Update event details, artwork, map location, and tickets.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              asChild
              variant="outline"
              size="sm"
              className="gap-1.5 font-mono text-xs h-8 rounded-[4px] border-alpine-500/35 hover:bg-alpine-50 dark:hover:bg-slate-800"
            >
              <Link href={`/organiser/events/${id}/attendees`}>
                <Users size={13} className="text-alpine-500" /> Attendees & Guestlist
              </Link>
            </Button>
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="gap-1.5 font-mono text-xs h-8 rounded-[4px] border border-alpine-500/25 hover:bg-alpine-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
            >
              <Link href={`/app/events/${id}`} target="_blank">
                View Public <ExternalLink size={13} />
              </Link>
            </Button>
          </div>
        </div>

        {approvalStatus === 'rejected' && (
          <div className="rounded-[6px] border border-rose-500/40 bg-rose-500/5 dark:bg-rose-500/10 p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
              <div className="space-y-1">
                <p className="font-mono text-xs font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                  Rejected — not published
                </p>
                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                  A platform admin rejected this event, so it is not visible to the public. Make the
                  requested changes and resubmit it for review.
                </p>
                {resubmitError && (
                  <p className="font-mono text-[11px] text-rose-600 dark:text-rose-400">
                    {resubmitError}
                  </p>
                )}
              </div>
              <Button
                size="sm"
                disabled={resubmitting}
                onClick={() => handleResubmit(true)}
                className="gap-1.5 font-mono text-xs h-8 rounded-[4px] shrink-0"
              >
                {resubmitting ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <ArrowUpRight size={13} />
                )}
                Resubmit for review
              </Button>
            </div>
          </div>
        )}

        {approvalStatus === 'pending_review' && (
          <div className="rounded-[6px] border border-amber-500/40 bg-amber-500/5 dark:bg-amber-500/10 p-4">
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
              In review — not yet public
            </p>
            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 mt-1">
              Waiting for a platform admin to approve this event. Edits are saved without losing
              your place in the queue.
            </p>
          </div>
        )}

        {isModeratorMode && approvalStatus === 'approved' && eventData?.enabled ? (
          <div className="rounded-[6px] border border-alpine-500/35 bg-white dark:bg-slate-900 p-5 space-y-2">
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              Published event — read only
            </p>
            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300">
              This event is live. Only a platform admin can edit or take down an event that is on
              sale; moderators can still fix approved events that were never switched on.
            </p>
            <Button
              asChild
              variant="outline"
              size="sm"
              className="rounded-[4px] font-mono text-xs h-8 border-alpine-500/35"
            >
              <Link href="/organiser/dashboard">Back to dashboard</Link>
            </Button>
          </div>
        ) : (
          <EventForm
            initial={eventData}
            onSubmit={handleUpdate}
            submitLabel="Save Changes"
            isTenantVerified={isTenantVerified}
            statusNotice={
              isModeratorMode
                ? 'Moderator mode: saving keeps this event in draft, or queues it for super-admin review. Moderators cannot publish.'
                : undefined
            }
          />
        )}

        {/* Danger Zone: owner/admin only, mirroring DELETE /api/organiser/events/[id].
            Hidden for a moderator looking at a live event, since the API refuses
            that delete outright. */}
        {canDelete && (
          <div className="rounded-[6px] border border-red-500/35 bg-white dark:bg-slate-900 p-5 space-y-3 shadow-card">
            <div>
              <h3 className="font-mono font-bold text-xs uppercase tracking-wider text-red-600 dark:text-red-400">
                Danger Zone: Delete Event
              </h3>
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Permanently deletes “{eventData.title}” and its guest list. This action cannot be
                reversed. Events with tickets sold cannot be deleted — switch them to a draft
                instead.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmDelete(true)}
              className="h-8 px-3 rounded-[4px] font-mono text-xs text-red-600 dark:text-red-400 border-red-500/35 hover:bg-red-500/10 hover:text-red-600"
            >
              <Trash2 size={13} className="mr-1.5" /> Delete Event…
            </Button>
          </div>
        )}
      </div>

      <DeleteEventDialog
        event={confirmDelete ? { id: String(id), title: eventData.title } : null}
        onClose={() => setConfirmDelete(false)}
        onDeleted={() => router.push('/organiser/dashboard')}
      />
    </>
  )
}
