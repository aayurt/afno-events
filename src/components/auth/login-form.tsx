'use client'

import { signIn } from '@/lib/auth/client'
import {
  createPayloadAuthClient,
  type PayloadAuthClient,
} from '@delmaredigital/payload-better-auth/client'
import { Apple, Loader2, Moon, Sun } from 'lucide-react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PasswordInput } from '@/components/ui/password-input'
import './index.scss'
export type LoginViewProps = {
  /** Optional pre-configured auth client */
  authClient?: PayloadAuthClient
  /** Custom logo element */
  logo?: React.ReactNode
  /** Login page title. Default: 'Login' */
  title?: string
  /** Path to redirect after successful login. Default: '/admin' */
  afterLoginPath?: string
  /**
   * Required role(s) for admin access.
   * - string: Single role required (default: 'admin')
   * - string[]: Multiple roles (behavior depends on requireAllRoles)
   * - null/undefined: Disable role checking
   * For complex RBAC beyond these options, disable the login view and create your own.
   */
  requiredRole?: string | string[] | null
  /**
   * When requiredRole is an array, require ALL roles (true) or ANY role (false).
   * Default: false (any matching role grants access)
   */
  requireAllRoles?: boolean
  /**
   * Enable passkey (WebAuthn) sign-in option.
   * - true: Always show passkey button
   * - false: Never show passkey button
   * - 'auto' (default): Auto-detect if passkey plugin is available
   */
  enablePasskey?: boolean | 'auto'
  /** Custom sign-up URL. Default: '/admin/signup' */
  signUpUrl?: string
  /**
   * Enable user registration (sign up) option.
   * - true: Always show "Create account" link
   * - false: Never show registration option
   * - 'auto' (default): Auto-detect if sign-up endpoint is available
   */
  enableSignUp?: boolean | 'auto'
  /**
   * Default role to assign to new users during registration.
   * Default: 'user'
   */
  defaultSignUpRole?: string
  /**
   * Enable forgot password option.
   * - true: Always show "Forgot password?" link
   * - false: Never show forgot password option
   * - 'auto' (default): Auto-detect if forget-password endpoint is available
   */
  enableForgotPassword?: boolean | 'auto'
  /**
   * Custom URL for password reset page. If provided, users will be redirected here
   * instead of showing the inline password reset form.
   * The reset token will be appended as ?token=xxx
   */
  resetPasswordUrl?: string
}

/**
 * Self-contained theme toggle for the login card.
 * Inline styles on purpose: this form renders inside the Payload admin
 * bundle (`/admin/login`) where Tailwind utilities don't exist, so it
 * can't rely on Tailwind classes or a ThemeProvider. Reads/writes the
 * same `payload-theme` key + `data-theme` attribute both Payload admin
 * and the site ThemeProvider use, so all three stay in sync.
 */
const loginThemeOrder = ['light', 'dark'] as const
type LoginThemePref = (typeof loginThemeOrder)[number]

function applyLoginTheme(pref: LoginThemePref) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem('payload-theme', pref)
  document.documentElement.setAttribute('data-theme', pref)
}

function LoginThemeToggle() {
  const [pref, setPref] = useState<LoginThemePref>('light')

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem('payload-theme')
      setPref(stored === 'dark' ? 'dark' : 'light')
    } catch {}
  }, [])

  const cycle = () => {
    const next = loginThemeOrder[(loginThemeOrder.indexOf(pref) + 1) % loginThemeOrder.length] ?? 'light'
    applyLoginTheme(next)
    setPref(next)
  }

  const Icon = pref === 'light' ? Sun : Moon

  return (
    <button
      type="button"
      onClick={cycle}
      title="Theme"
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
      <Icon size={18} />
    </button>
  )
}

/**
 * Global roles that belong in the Payload admin panel. Declared here rather
 * than read from config because this view is rendered without the plugin's
 * login options (see `isStaffSession`).
 */
const PLATFORM_STAFF_ROLES = ['super-admin', 'moderator']

export default function LoginForm({
  authClient: providedClient,
  title = 'Sign in to Payload',
  afterLoginPath = '/admin',
  requiredRole = 'admin',
  requireAllRoles = false,
  enableForgotPassword = 'auto',
  resetPasswordUrl,
  signUpUrl = '/admin/signup',
  enableSignUp = 'auto',
}: LoginViewProps) {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const getClient = () => providedClient ?? createPayloadAuthClient()
  const [accessDenied, setAccessDenied] = useState(false)
  const [checkingSession, setCheckingSession] = useState(true)

  /**
   * Whether the session belongs to platform staff, who belong in the panel.
   *
   * This decides which door a signed-in account comes back to: staff land on
   * `afterLoginPath` (the admin panel), tenant members on the organiser portal.
   * It used to be decided by "has a tenant membership", which sent super-admins
   * and moderators who also belonged to an organisation — and every buyer, back
   * when sign-up auto-joined the Default tenant — into the organiser portal
   * instead of the panel.
   *
   * `requiredRole` is honoured, but the platform roles are also checked
   * directly: Payload renders this view without the plugin's `login` options,
   * so `requiredRole` falls back to its default rather than the configured
   * `['super-admin', 'moderator']`.
   */
  const isStaffSession = (user: { role?: unknown } | null | undefined) => {
    const owned = (Array.isArray(user?.role) ? user.role : [user?.role]).filter(Boolean) as string[]
    if (owned.some((role) => PLATFORM_STAFF_ROLES.includes(role))) return true
    if (!requiredRole) return false
    const required = Array.isArray(requiredRole) ? requiredRole : [requiredRole]
    if (required.length === 0) return false
    return requireAllRoles
      ? required.every((role) => owned.includes(role))
      : required.some((role) => owned.includes(role))
  }

  useEffect(() => {
    async function checkSession() {
      try {
        const client = getClient()
        const result = await client.getSession()

        if (result.data?.user) {
          if (isStaffSession(result.data.user as { role?: unknown })) {
            router.push(afterLoginPath)
            return
          }
          // Not staff: organisers (tenant members) continue in the portal.
          const res = await fetch('/api/organiser/me', { credentials: 'include' }).catch(
            () => null,
          )
          if (res?.ok) {
            router.push('/organiser/dashboard')
            return
          }
          setAccessDenied(true)
        }
      } catch {
        // No session, show login form
      }
      setCheckingSession(false)
    }
    checkSession()
  }, [afterLoginPath, requiredRole, requireAllRoles, router])

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    try {
      const result = await signIn.email({ email, password })

      if ((result as any)?.error) {
        setError((result as any).error?.message || 'Failed to sign in')
        return
      }

      // Success. Staff go to the configured landing page (the admin panel),
      // organisers to the portal, everyone else to the panel's access-denied
      // notice — the panel is platform-only, so there is nowhere else to send
      // them from here.
      const session = await getClient()
        .getSession()
        .catch(() => null)
      if (isStaffSession(session?.data?.user as { role?: unknown } | undefined)) {
        window.location.href = afterLoginPath
        return
      }
      const meRes = await fetch('/api/organiser/me', { credentials: 'include' }).catch(() => null)
      window.location.href = meRes?.ok ? '/organiser/dashboard' : afterLoginPath
    } catch (err: any) {
      setError(err?.message || 'An unexpected error occurred')
    } finally {
      setLoading(false)
    }
  }

  async function handleSignOut() {
    const client = getClient()
    await client.signOut()
    setAccessDenied(false)
    router.refresh()
  }

  const handleSocial = async (provider: 'google' | 'apple') => {
    setError(null)
    setLoading(true)
    try {
      const base = typeof window !== 'undefined' ? window.location.origin : ''
      await signIn.social({ provider, callbackURL: `${base}${afterLoginPath}` })
    } catch (err: any) {
      setError(err?.message || `Failed to sign in with ${provider}`)
    } finally {
      setLoading(false)
    }
  }
  // Loading state while checking session
  if (checkingSession) {
    return (
      <div className="login-container">
        <div className="login-card login-card--center">
          <Loader2 className="login-spinner" />
          <span className="login-loading-text">Loading...</span>
        </div>
      </div>
    )
  }

  // Access denied state
  if (accessDenied) {
    return (
      <div className="login-container">
        <div className="login-card access-denied-card">
          <h2 className="access-denied-title">Access Denied</h2>
          <p className="access-denied-description">
            You don&apos;t have permission to access this page.
          </p>
          <p className="access-denied-description">
            Please contact an administrator if you believe this is an error.
          </p>
          <button onClick={handleSignOut} className="access-denied-button">
            Sign out and try again
          </button>
        </div>
      </div>
    )
  }
  return (
    <div className="login-container">
      <div className="login-card">
        <LoginThemeToggle />

        <div className="login-brand">
          <img src="/logo.png" alt="AfnoEvent" className="login-brand-logo" />
          <span className="login-brand-name">AfnoEvent</span>
        </div>

        <div className="login-header">
          <h2 className="login-title">{title}</h2>
          <p className="login-description">Welcome back! Enter your details to continue.</p>
        </div>

        <div className="login-content">
          {/* Social Login Buttons */}
          <div className="social-buttons">
            <button
              type="button"
              className="social-btn"
              onClick={() => handleSocial('google')}
              disabled={loading}
            >
              <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44c-.28 1.5-1.12 2.77-2.39 3.62v3.01h3.87c2.27-2.09 3.57-5.17 3.57-8.66z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3.01c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.94H1.3v3.11C3.27 21.29 7.32 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.29 14.29A7.2 7.2 0 0 1 4.91 12c0-.8.14-1.57.38-2.29V6.6H1.3A11.97 11.97 0 0 0 0 12c0 1.94.46 3.77 1.3 5.4l3.99-3.11z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0 7.32 0 3.27 2.71 1.3 6.6l3.99 3.11C6.23 6.88 8.88 4.77 12 4.77z"
                />
              </svg>
              <span className="text">Google</span>
            </button>

            <button
              type="button"
              className="social-btn"
              onClick={() => handleSocial('apple')}
              disabled={loading}
            >
              <Apple className="icon" />
              <span className="text">Apple</span>
            </button>
          </div>

          <div className="divider-container">
            <span className="divider-line" aria-hidden="true" />
            <span className="divider-text">or continue with email</span>
            <span className="divider-line" aria-hidden="true" />
          </div>

          {/* Email/Password Form */}
          <form onSubmit={handleLogin} className="login-form">
            <div className="form-group">
              <Label htmlFor="email">Email Address</Label>
              <Input
                id="email"
                type="email"
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                disabled={loading}
              />
            </div>

            <div className="form-group">
              <div className="password-header">
                <Label htmlFor="password">Password</Label>
                {(enableForgotPassword === true || enableForgotPassword === 'auto') && (
                  <Link href={resetPasswordUrl || '/admin/forgot'} className="forgot-password-link">
                    Forgot password?
                  </Link>
                )}
              </div>
              <PasswordInput
                id="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                disabled={loading}
              />
            </div>

            {error && <div className="error-message">{error}</div>}

            <button type="submit" disabled={loading} className="submit-button">
              {loading ? (
                <>
                  <Loader2 className="spinner" />
                  Signing in...
                </>
              ) : (
                'Sign In'
              )}
            </button>
          </form>

          {(enableSignUp === true || enableSignUp === 'auto') && (
            <div className="signup-container">
              Don&apos;t have an account?{' '}
              <Link href={signUpUrl} className="signup-link">
                Sign up
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
