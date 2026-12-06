'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { authClient } from '@/lib/auth/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { AlertCircle, ArrowRight, Building2, Loader2 } from 'lucide-react'
import { PasswordInput } from '@/components/ui/password-input'
import { OrganiserHeader } from '@/components/organiser/OrganiserHeader'

/**
 * Dedicated organiser login. Fans use /app/auth/login; organisers land here.
 * After sign-in we verify role=admin/organiser before letting them into /organiser.
 */
export default function OrganiserLoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [checking, setChecking] = useState(true)
  const [notOrganiser, setNotOrganiser] = useState(false)
  const [staffRole, setStaffRole] = useState<string | null>(null)
  const [orgName, setOrgName] = useState('')
  const [requesting, setRequesting] = useState(false)
  const [requestError, setRequestError] = useState<string | null>(null)
  const [requestSent, setRequestSent] = useState(false)

  // Platform staff (moderator / super-admin) belong in the admin console, not
  // the organiser workspace: `/api/organiser/me` answers 403 for them because
  // `isOrganiser` needs membership or super-admin. Telling a moderator their
  // account is a "fan account" was simply wrong.
  const isStaffRole = (role?: string | null): boolean =>
    role === 'moderator' || role === 'super-admin'

  const STAFF_LABELS: Record<string, string> = {
    moderator: 'Moderator',
    'super-admin': 'Super Admin',
  }

  // 403 from /api/organiser/me: staff get pointed at the console, everyone
  // else sees the fan-account upgrade path.
  function handleNoWorkspace(role?: string | null) {
    if (isStaffRole(role)) {
      setStaffRole(role as string)
      setNotOrganiser(false)
      return
    }
    setStaffRole(null)
    setNotOrganiser(true)
  }

  async function handleSignOut() {
    await authClient.signOut().catch(() => null)
    setStaffRole(null)
    setNotOrganiser(false)
    setEmail('')
    setPassword('')
  }

  // Already signed in? Route them straight in (or show the not-organiser note).
  useEffect(() => {
    let active = true
    authClient
      .getSession()
      .then(async (result) => {
        if (!active) return
        const user = result.data?.user
        if (!user) {
          setChecking(false)
          return
        }
        // Membership, not a global role, decides who is an organiser.
        const meRes = await fetch('/api/organiser/me', { credentials: 'include' }).catch(() => null)
        if (!active) return
        if (meRes?.ok) {
          router.replace('/organiser/dashboard')
        } else {
          handleNoWorkspace((user as { role?: string }).role)
          setChecking(false)
        }
      })
      .catch(() => {
        if (active) setChecking(false)
      })

    return () => {
      active = false
    }
  }, [router])

  // A cancelled or failed OAuth round-trip comes back as ?error=...
  useEffect(() => {
    const oauthError = new URLSearchParams(window.location.search).get('error')
    if (!oauthError) return
    setError(
      oauthError === 'access_denied'
        ? 'Google sign-in was cancelled.'
        : 'Google sign-in could not be completed. Try email and password instead.',
    )
    window.history.replaceState({}, '', window.location.pathname)
  }, [])

  // Fan account signed in on the organiser portal: let them request an
  // upgrade in place. Reuses /api/organiser/register, which provisions a
  // pending tenant and promotes the existing user to admin — new orgs can
  // draft immediately, events go live after admin verification.
  async function handleRequestAccess(e: React.FormEvent) {
    e.preventDefault()
    if (!orgName.trim() || requesting) return
    setRequesting(true)
    setRequestError(null)
    try {
      const session = await authClient.getSession().catch(() => null)
      const sessionUser = session?.data?.user as { name?: string; email?: string } | undefined
      const res = await fetch('/api/organiser/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          organisationName: orgName.trim(),
          name: sessionUser?.name || '',
          email: sessionUser?.email || email,
        }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error || 'Could not submit your request')
      setRequestSent(true)
      setTimeout(() => {
        window.location.href = '/organiser/dashboard'
      }, 1500)
    } catch (err: any) {
      setRequestError(err?.message || 'Could not submit your request. Please try again.')
    } finally {
      setRequesting(false)
    }
  }
  // Google OAuth. Better Auth handles the redirect; we return to this page so
  // the membership check above runs and decides between the dashboard and the
  // "request organiser access" panel.
  async function handleGoogle() {
    setError(null)
    setNotOrganiser(false)
    setGoogleLoading(true)
    try {
      const result = await authClient.signIn.social({
        provider: 'google',
        callbackURL: `${window.location.origin}/organiser/login`,
      })
      if ((result as any)?.error) {
        setError(
          (result as any).error?.message ||
            'Google sign-in could not be started. Use email and password instead.',
        )
        setGoogleLoading(false)
      }
    } catch (err: any) {
      setError(err?.message || 'Google sign-in could not be started.')
      setGoogleLoading(false)
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setNotOrganiser(false)
    setStaffRole(null)
    setLoading(true)
    try {
      const result = await authClient.signIn.email({ email, password })
      if ((result as any)?.error) {
        setError((result as any).error?.message || 'Failed to sign in')
        return
      }

      // Authoritative verification via /api/organiser/me (tenant membership).
      const meRes = await fetch('/api/organiser/me', { credentials: 'include' }).catch(() => null)
      if (meRes && meRes.ok) {
        window.location.href = '/organiser/dashboard'
        return
      }

      const session = await authClient.getSession().catch(() => null)
      handleNoWorkspace((session?.data?.user as { role?: string } | undefined)?.role)
    } catch (err: any) {
      setError(err?.message || 'An unexpected error occurred')
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <OrganiserHeader title="Workspace" />
      <div className="flex min-h-[calc(100vh-3.5rem)] items-center justify-center px-4 py-12">
        <div className="w-full max-w-[420px] space-y-6">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-muted-foreground border border-border/80 bg-muted/40 px-2 py-0.5 rounded">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              Organiser Workspace
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground pt-1">Sign in</h1>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Manage your event ticketing, door scanning, and attendees.
            </p>
          </div>

          <div className="border border-alpine-500/35 bg-alpine-50/70 dark:bg-slate-900 rounded-[8px] p-6 sm:p-7 shadow-card">
            {checking ? (
              <div className="flex items-center justify-center py-10 text-muted-foreground">
                <Loader2 className="animate-spin text-alpine-600" size={18} />
              </div>
            ) : (
              <div className="space-y-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleGoogle}
                  disabled={loading || googleLoading}
                  className="w-full h-10 rounded-[4px] border-alpine-500/35 bg-white dark:bg-slate-800 text-xs font-mono uppercase tracking-wider font-medium flex items-center justify-center gap-2 hover:bg-alpine-50 dark:hover:bg-slate-700 transition-all"
                >
                  {googleLoading ? <Loader2 className="animate-spin" size={15} /> : <GoogleIcon />}
                  Continue with Google
                </Button>

                <div className="flex items-center gap-3">
                  <span className="h-px flex-1 bg-alpine-500/20" />
                  <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                    or continue with email
                  </span>
                  <span className="h-px flex-1 bg-alpine-500/20" />
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="email"
                      className="text-xs font-mono uppercase tracking-wider text-muted-foreground"
                    >
                      Email address
                    </Label>
                    <Input
                      id="email"
                      type="email"
                      autoComplete="email"
                      placeholder="name@organisation.co.uk"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      disabled={loading}
                      className="h-10 rounded-[4px] border-alpine-500/30 bg-white dark:bg-slate-800 text-sm focus-visible:ring-1 focus-visible:ring-alpine-600 focus-visible:border-alpine-600 transition-all shadow-xs"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label
                        htmlFor="password"
                        className="text-xs font-mono uppercase tracking-wider text-muted-foreground"
                      >
                        Password
                      </Label>
                      <Link
                        href="/organiser/forgot-password"
                        className="text-xs font-mono text-alpine-600 hover:text-alpine-700 transition-colors"
                      >
                        Forgot password?
                      </Link>
                    </div>
                    <PasswordInput
                      id="password"
                      autoComplete="current-password"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      disabled={loading}
                      className="h-10 rounded-[4px] border-alpine-500/30 bg-white dark:bg-slate-800 text-sm focus-visible:ring-1 focus-visible:ring-alpine-600 focus-visible:border-alpine-600 transition-all shadow-xs"
                    />
                  </div>

                  {error && (
                    <div className="flex items-start gap-2 text-xs text-red-600 dark:text-red-400 bg-red-500/10 border border-red-500/20 rounded-[6px] p-3 font-mono">
                      <AlertCircle size={14} className="shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                  )}

                  {staffRole && (
                    <div className="text-xs rounded-[6px] p-3.5 space-y-3 text-alpine-700 dark:text-alpine-300 bg-alpine-500/10 border border-alpine-500/25">
                      <p className="font-mono font-bold uppercase tracking-wider text-[10px]">
                        {STAFF_LABELS[staffRole] || staffRole} account
                      </p>
                      <p className="leading-relaxed">
                        You&apos;re signed in as a {STAFF_LABELS[staffRole] || staffRole}. The
                        organiser workspace is for organisation members — platform moderation
                        happens in the admin console, where you can review any organisation&apos;s
                        events.
                      </p>
                      <div className="flex flex-col sm:flex-row gap-2 pt-0.5">
                        <Button
                          asChild
                          size="sm"
                          className="h-8 rounded-[4px] bg-alpine-600 hover:bg-alpine-700 text-white text-[11px] font-mono uppercase tracking-wider"
                        >
                          <Link href="/admin">
                            Open admin console <ArrowRight size={12} className="ml-1" />
                          </Link>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={handleSignOut}
                          className="h-8 rounded-[4px] border-alpine-500/35 text-[11px] font-mono uppercase tracking-wider hover:bg-alpine-50 dark:hover:bg-slate-800"
                        >
                          Sign out
                        </Button>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Need your own organisation instead?{' '}
                        <Link
                          href="/organiser/register"
                          className="underline hover:text-foreground"
                        >
                          Register organiser access
                        </Link>
                      </p>
                    </div>
                  )}

                  {notOrganiser && (
                    <div className="text-xs rounded-[6px] p-3.5 space-y-3 text-amber-700 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20">
                      {requestSent ? (
                        <p className="font-medium font-mono">
                          Request received — setting up your workspace…
                        </p>
                      ) : (
                        <>
                          <p className="leading-relaxed">
                            This account is a fan account. Enter your organisation name below to
                            request organiser access.
                          </p>
                          <form onSubmit={handleRequestAccess} className="space-y-2">
                            <Input
                              type="text"
                              placeholder="Organisation name"
                              value={orgName}
                              onChange={(e) => setOrgName(e.target.value)}
                              disabled={requesting}
                              required
                              className="h-9 rounded-[4px] border-alpine-500/30 bg-white dark:bg-slate-800 text-xs"
                            />
                            {requestError && <p className="text-red-500 text-xs">{requestError}</p>}
                            <Button
                              type="submit"
                              size="sm"
                              className="w-full h-8 rounded-[4px] bg-alpine-600 hover:bg-alpine-700 text-white text-xs font-medium font-mono uppercase tracking-wider"
                              disabled={requesting || !orgName.trim()}
                            >
                              {requesting ? (
                                <>
                                  <Loader2 className="animate-spin" size={12} /> Submitting…
                                </>
                              ) : (
                                'Request organiser access'
                              )}
                            </Button>
                          </form>
                          <p className="text-[11px] text-muted-foreground">
                            Prefer to speak first?{' '}
                            <Link href="/contact" className="underline hover:text-foreground">
                              Contact team
                            </Link>
                          </p>
                        </>
                      )}
                    </div>
                  )}

                  <Button
                    type="submit"
                    size="default"
                    className="w-full h-10 rounded-[4px] bg-alpine-600 hover:bg-alpine-700 text-white font-medium text-xs font-mono uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 shadow-sm"
                    disabled={loading}
                  >
                    {loading ? (
                      <>
                        <Loader2 className="animate-spin" size={14} /> Signing in…
                      </>
                    ) : (
                      <>
                        Sign in <ArrowRight size={14} />
                      </>
                    )}
                  </Button>
                </form>
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-1 text-xs text-muted-foreground font-mono">
            <span>
              New promoter?{' '}
              <Link
                href="/organiser/register"
                className="text-foreground underline underline-offset-4 hover:opacity-80 transition-opacity"
              >
                Register access
              </Link>
            </span>
            <Link href="/contact" className="hover:text-foreground transition-colors">
              Contact support →
            </Link>
          </div>
        </div>
      </div>
    </>
  )
}

/** Google's brand mark (four-colour G), inline so no extra request is needed. */
function GoogleIcon({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3h3.86c2.26-2.09 3.56-5.17 3.56-8.87z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A11.99 11.99 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29a7.2 7.2 0 0 1 0-4.58V6.62H1.29a11.99 11.99 0 0 0 0 10.76l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.69 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z"
      />
    </svg>
  )
}
