import type { Metadata } from 'next'
import Link from 'next/link'
import LoginForm from '@/components/auth/login-form'
import { getScopedI18n } from '@/locales/server'

type Props = {
  searchParams: Promise<{ redirect?: string }>
}

export default async function LoginPage({ searchParams }: Props) {
  const t = await getScopedI18n('auth')
  const { redirect } = await searchParams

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
            {t('welcomeBack')}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 font-sans">{t('signInToAccount')}</p>
        </div>

        <LoginForm
          title="Sign in to your account"
          afterLoginPath={redirect || '/app/events'}
          requiredRole={null}
          enableSignUp
          signUpUrl="/app/auth/register"
          enableForgotPassword
          resetPasswordUrl="/app/auth/forgot-password"
        />
      </div>
    </div>
  )
}

export async function generateMetadata(): Promise<Metadata> {
  return { title: 'Sign In | Afno Events' }
}
