'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { authClient } from '@/lib/auth/client'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Loader2, Moon, Sun } from 'lucide-react'
import { PasswordInput } from '@/components/ui/password-input'
import { useTheme } from '@/providers/Theme'
import '@/components/auth/index.scss'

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
  const { theme, setTheme } = useTheme()
  const [mountedUi, setMountedUi] = useState(false)

  useEffect(() => {
    setMountedUi(true)
  }, [])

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
    <div className="login-page relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-white dark:bg-slate-950 px-4 py-10">
      {/* Soft brand glow at the top */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[440px]"
        aria-hidden="true"
        style={{
          background:
            'radial-gradient(60% 100% at 50% 0%, rgba(244, 63, 94, 0.16), rgba(244, 63, 94, 0.04) 45%, transparent 75%)',
        }}
      />

      <div className="relative w-full max-w-[420px] flex flex-col items-center">
        <Link href="/" className="flex items-center gap-2 mb-10">
          <img src="/logo.png" alt="AfnoEvent" className="h-8 w-8" />
          <span className="text-lg font-sans font-black tracking-tight text-slate-900 dark:text-slate-100">
            AfnoEvent
          </span>
        </Link>

        <div className="text-center mb-8 space-y-1.5">
          <h1 className="text-3xl sm:text-[34px] font-sans font-black tracking-tight text-slate-900 dark:text-slate-100">
            Sign in
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 font-sans">
            Organiser workspace for events, door scanning and attendees.
          </p>
        </div>

        <div className="login-container">
          <div className="login-card">
            <button
              type="button"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-label="Toggle theme"
              style={{
                position: 'absolute',
                top: '1.25rem',
                right: '1.25rem',
                width: '2.25rem',
                height: '2.25rem',
                borderRadius: '10px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '1px solid var(--login-border)',
                color: 'var(--login-muted)',
                background: 'transparent',
                cursor: 'pointer',
                zIndex: 1,
              }}
            >
              {mountedUi ? (
                theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />
              ) : (
                <span style={{ width: 18, height: 18, display: 'block' }} />
              )}
            </button>

            <div className="login-brand">
              <img src="/logo.png" alt="AfnoEvent" className="login-brand-logo" />
              <span className="login-brand-name">AfnoEvent</span>
            </div>

            <div className="login-header">
              <h2 className="login-title">Sign in to your account</h2>
              <p className="login-description">Welcome back! Enter your details to continue.</p>
            </div>

            <div className="login-content">
              {checking ? (
                <div className="flex items-center justify-center py-10">
                  <Loader2 className="animate-spin" size={20} />
                </div>
              ) : (
                <>
                  <div className="social-buttons">
                    <button
                      type="button"
                      className="social-btn"
                      style={{ gridColumn: '1 / -1' }}
                      onClick={handleGoogle}
                      disabled={loading || googleLoading}
                    >
                      {googleLoading ? <Loader2 className="spinner" /> : <GoogleIcon size={16} />}
                      <span className="text">Continue with Google</span>
                    </button>
                  </div>

                  <div className="divider-container">
                    <span className="divider-line" aria-hidden="true" />
                    <span className="divider-text">or continue with email</span>
                    <span className="divider-line" aria-hidden="true" />
                  </div>

                  <form onSubmit={handleSubmit} className="login-form">
                    <div className="form-group">
                      <Label htmlFor="email">Email Address</Label>
                      <Input
                        id="email"
                        type="email"
                        autoComplete="email"
                        placeholder="name@organisation.co.uk"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                        disabled={loading}
                      />
                    </div>

                    <div className="form-group">
                      <div className="password-header">
                        <Label htmlFor="password">Password</Label>
                        <Link href="/organiser/forgot-password" className="forgot-password-link">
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
                      />
                    </div>

                    {error && <div className="error-message">{error}</div>}

                    {staffRole && (
                      <div className="rounded-[10px] p-3.5 space-y-3 text-xs leading-relaxed bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                        <p className="font-bold">{STAFF_LABELS[staffRole] || staffRole} account</p>
                        <p>
                          You&apos;re signed in as a {STAFF_LABELS[staffRole] || staffRole}. The
                          organiser workspace is for organisation members — platform moderation
                          happens in the admin console, where you can review any
                          organisation&apos;s events.
                        </p>
                        <div className="flex flex-col sm:flex-row gap-2 pt-0.5">
                          <Link
                            href="/admin"
                            className="inline-flex items-center justify-center h-9 px-3 rounded-[8px] bg-alpine-600 hover:bg-alpine-700 text-white text-xs font-semibold"
                          >
                            Open admin console
                          </Link>
                          <button
                            type="button"
                            onClick={handleSignOut}
                            className="inline-flex items-center justify-center h-9 px-3 rounded-[8px] border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                          >
                            Sign out
                          </button>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Need your own organisation instead?{' '}
                          <Link href="/organiser/register" className="underline hover:text-slate-900 dark:hover:text-slate-100">
                            Register organiser access
                          </Link>
                        </p>
                      </div>
                    )}

                    {notOrganiser && (
                      <div className="rounded-[10px] p-3.5 space-y-3 text-xs leading-relaxed bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300">
                        {requestSent ? (
                          <p className="font-semibold">
                            Request received — setting up your workspace…
                          </p>
                        ) : (
                          <>
                            <p>
                              This account is a fan account. Enter your organisation name below
                              to request organiser access.
                            </p>
                            <div className="space-y-2">
                              <Input
                                type="text"
                                placeholder="Organisation name"
                                value={orgName}
                                onChange={(e) => setOrgName(e.target.value)}
                                disabled={requesting}
                                required
                              />
                              {requestError && <p className="text-red-600 text-xs">{requestError}</p>}
                              <button
                                type="button"
                                onClick={(e) => handleRequestAccess(e as any)}
                                disabled={requesting || !orgName.trim()}
                                className="submit-button"
                                style={{ padding: '0.6rem 0.75rem', fontSize: '0.8rem' }}
                              >
                                {requesting ? (
                                  <>
                                    <Loader2 className="animate-spin" size={12} /> Submitting…
                                  </>
                                ) : (
                                  'Request organiser access'
                                )}
                              </button>
                            </div>
                            <p className="text-[11px]">
                              Prefer to speak first?{' '}
                              <Link href="/contact" className="underline">
                                Contact team
                              </Link>
                            </p>
                          </>
                        )}
                      </div>
                    )}

                    <button type="submit" className="submit-button" disabled={loading}>
                      {loading ? (
                        <>
                          <Loader2 className="spinner" /> Signing in…
                        </>
                      ) : (
                        'Sign In'
                      )}
                    </button>
                  </form>

                  <div className="signup-container">
                    New promoter?{' '}
                    <Link href="/organiser/register" className="signup-link">
                      Register access
                    </Link>
                  </div>
                  <div className="signup-container" style={{ marginTop: 0 }}>
                    Are you a fan?{' '}
                    <Link href="/app/auth/login" className="signup-link">
                      Sign in here
                    </Link>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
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
