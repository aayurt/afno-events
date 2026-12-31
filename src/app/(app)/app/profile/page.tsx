'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { authClient, signOut } from '@/lib/auth/client'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Calendar, Heart, LogOut, MapPin, Ticket, User, Loader2, CreditCard, CheckCircle, Clock, XCircle, ChevronLeft, ChevronRight, Languages, Bell, BellRing, Monitor, ImageIcon, Camera, UserCog, KeyRound, Trash2, ScanLine } from 'lucide-react'
import { ChangePasswordDialog, DeleteAccountDialog } from './account-dialogs'
import { CategoryNotificationsDialog } from './category-dialog'
import { useScopedI18n } from '@/locales/client'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import { ThemeSwitcher } from '@/components/ThemeSwitcher'
import { useTheme } from '@/providers/Theme'
import { getCardImageUrl } from '@/utilities/getCardImageUrl'
import { orderEventTitle } from '@/utilities/orderDisplay'

export default function ProfilePage() {
  const t = useScopedI18n('profile') as (
    key: string,
    params?: Record<string, string | number>,
  ) => string
  const gt = useScopedI18n('gallery')
  const router = useRouter()
  const [session, setSession] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [favorites, setFavorites] = useState<any[]>([])
  const [orders, setOrders] = useState<any[]>([])
  const [ordersPage, setOrdersPage] = useState(1)
  const [ordersTotalPages, setOrdersTotalPages] = useState(1)
  const [ordersTotalDocs, setOrdersTotalDocs] = useState(0)
  const [paidOrdersCount, setPaidOrdersCount] = useState(0)
  const [tab, setTab] = useState<'profile' | 'favorites' | 'orders' | 'images'>('profile')
  const [photos, setPhotos] = useState<any[]>([])
  const [previewPhoto, setPreviewPhoto] = useState<any>(null)
  const [avatarUploading, setAvatarUploading] = useState(false)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [langOpen, setLangOpen] = useState(false)
  const [themeOpen, setThemeOpen] = useState(false)
  const [pwOpen, setPwOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [catOpen, setCatOpen] = useState(false)
  const [userDoc, setUserDoc] = useState<any>(null)
  const { theme } = useTheme()
  const themeLabel = theme === 'dark' ? t('themeDark') : t('themeLight')

  useEffect(() => {
    document.title = `${t('profileTab')} | Afno Events`
  }, [t])

  const ORDERS_PER_PAGE = 10

  useEffect(() => {
    async function load() {
      const result = await authClient.getSession()
      const user = result.data?.user
      setSession(user)

      if (user) {
        try {
          const [favRes, ordRes, paidRes, photoRes, userRes] = await Promise.all([
            fetch(`/api/favorites?where[user][equals]=${user.id}&depth=2&limit=50`),
            fetch(`/api/orders?where[buyer][equals]=${user.id}&depth=2&limit=${ORDERS_PER_PAGE}&page=${ordersPage}&sort=-createdAt`),
            fetch(`/api/orders?where[buyer][equals]=${user.id}&where[status][equals]=paid&limit=1&depth=0`),
            fetch(`/api/event-photos?where[uploader][equals]=${user.id}&depth=2&limit=50&sort=-createdAt`),
            fetch(`/api/users/${user.id}?depth=1`),
          ])
          const favData = await favRes.json()
          const ordData = await ordRes.json()
          const paidData = await paidRes.json()
          const photoData = await photoRes.json()
          const userData = await userRes.json()
          setUserDoc(userData)
          setFavorites(favData.docs || [])
          setOrders(ordData.docs || [])
          setOrdersTotalPages(ordData.totalPages || 1)
          setOrdersTotalDocs(ordData.totalDocs || 0)
          setPaidOrdersCount(paidData.totalDocs || 0)
          setPhotos(photoData.docs || [])

          if (user.image && typeof user.image === 'string' && user.image.startsWith('http')) {
            setAvatarUrl(user.image)
          } else if (userData.image && typeof userData.image === 'object' && userData.image.url) {
            setAvatarUrl(userData.image.url)
          }
        } catch {}
      }

      setLoading(false)
    }
    load()
  }, [ordersPage])

function OrdersTab({ orders, ordersPage, ordersTotalPages, onPageChange, t }: { orders: any[], ordersPage: number, ordersTotalPages: number, onPageChange: (p: number) => void, t: any }) {
  const totalPaid = orders.filter(o => o.status === 'paid').reduce((s, o) => s + (o.totalAmount || 0), 0)
  const activeCount = orders.filter(o => o.status === 'paid' || o.status === 'pending').length
  const pendingCount = orders.filter(o => o.status === 'pending').length
  const cancelledCount = orders.filter(o => o.status === 'cancelled').length

  const statusStyles: Record<string, string> = {
    paid: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
    pending: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400',
    cancelled: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
  }

  if (orders.length === 0) {
    return (
      <Card>
        <CardContent className="text-center py-12 text-muted-foreground">
          <Ticket size={32} className="mx-auto mb-4 opacity-30" />
          <p>{t('noOrders')}</p>
          <Link href="/app/events" className="text-primary hover:underline mt-2 block text-sm">
            {t('browseEvents')}
          </Link>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: t('totalSpent'), value: `£${totalPaid.toFixed(2)}`, icon: CreditCard, color: 'text-primary' },
          { label: t('activeTickets'), value: activeCount.toString(), icon: CheckCircle, color: 'text-green-600' },
          { label: t('pendingOrders'), value: pendingCount.toString(), icon: Clock, color: 'text-yellow-600' },
          { label: t('cancelled'), value: cancelledCount.toString(), icon: XCircle, color: 'text-red-600' },
        ].map(({ label, value, icon: Icon, color }) => (
          <Card key={label}>
            <CardContent className="p-4 flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
                <Icon size={20} className={color} />
              </div>
              <div className="min-w-0">
                <p className="text-2xl font-bold">{value}</p>
                <p className="text-xs text-muted-foreground truncate">{label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="rounded-xl border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                <th className="text-left p-4 font-medium text-muted-foreground">{t('eventDetails')}</th>
                <th className="text-left p-4 font-medium text-muted-foreground hidden md:table-cell">{t('tickets')}</th>
                <th className="text-left p-4 font-medium text-muted-foreground hidden lg:table-cell">{t('orderId')}</th>
                <th className="text-left p-4 font-medium text-muted-foreground hidden md:table-cell">{t('date')}</th>
                <th className="text-left p-4 font-medium text-muted-foreground">{t('status')}</th>
                <th className="text-right p-4 font-medium text-muted-foreground">{t('amount')}</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order: any) => (
                <tr key={order.id} className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors">
                  <td className="p-4">
                    <Link href={`/app/orders/${order.id}/success`} className="block">
                      <p className="font-semibold truncate max-w-[200px]">
                        {orderEventTitle(order)}
                      </p>
                      {order.event && typeof order.event === 'object' && order.event.location?.location && (
                        <p className="text-xs text-muted-foreground truncate max-w-[200px]">
                          {order.event.location.location}
                        </p>
                      )}
                    </Link>
                  </td>
                  <td className="p-4 text-muted-foreground hidden md:table-cell">
                    {order.items?.map((i: any) => `${i.quantity}x ${i.ticketType}`).join(', ') || '-'}
                  </td>
                  <td className="p-4 text-muted-foreground font-mono text-xs hidden lg:table-cell">
                    #{order.id}
                  </td>
                  <td className="p-4 text-muted-foreground hidden md:table-cell">
                    {order.createdAt ? new Date(order.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '-'}
                  </td>
                  <td className="p-4">
                    <span className={`text-xs px-2 py-0.5 rounded-full capitalize ${statusStyles[order.status] || 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-400'}`}>
                      {order.status}
                    </span>
                  </td>
                  <td className="p-4 text-right font-bold text-primary">
                    £{order.totalAmount?.toFixed(2) || '0.00'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {ordersTotalPages > 1 && (
        <div className="flex items-center justify-center gap-4">
          <button
            onClick={() => onPageChange(ordersPage - 1)}
            disabled={ordersPage <= 1}
            className="w-9 h-9 rounded-lg border border-border flex items-center justify-center hover:bg-muted transition-colors disabled:opacity-30"
          >
            <ChevronLeft size={16} />
          </button>
          {Array.from({ length: ordersTotalPages }, (_, i) => i + 1).map(p => (
            <button
              key={p}
              onClick={() => onPageChange(p)}
              className={`w-9 h-9 rounded-lg text-sm font-medium transition-colors ${
                p === ordersPage
                  ? 'bg-primary text-primary-foreground'
                  : 'border border-border hover:bg-muted'
              }`}
            >
              {p}
            </button>
          ))}
          <button
            onClick={() => onPageChange(ordersPage + 1)}
            disabled={ordersPage >= ordersTotalPages}
            className="w-9 h-9 rounded-lg border border-border flex items-center justify-center hover:bg-muted transition-colors disabled:opacity-30"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      )}
    </div>
  )
}

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setAvatarUploading(true)
    try {
      const formData = new FormData()
      formData.append('file', file)
      const res = await fetch('/api/users/avatar', {
        method: 'POST',
        body: formData,
        credentials: 'include',
      })
      if (res.ok) {
        const data = await res.json()
        setAvatarUrl(data.url)
      }
    } catch {}
    setAvatarUploading(false)
  }

  const handleLogout = async () => {
    await signOut()
    router.push('/')
    router.refresh()
  }

  if (loading) {
    return (
      <div className="container py-12 space-y-8">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Skeleton className="w-20 h-20 rounded-full" />
            <div className="space-y-2">
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-4 w-56" />
            </div>
          </div>
          <Skeleton className="h-9 w-28 rounded-md" />
        </div>
        <div className="flex gap-4 border-b border-border pb-3">
          <Skeleton className="h-8 w-20 rounded-md" />
          <Skeleton className="h-8 w-28 rounded-md" />
          <Skeleton className="h-8 w-24 rounded-md" />
          <Skeleton className="h-8 w-28 rounded-md" />
        </div>
        <div className="space-y-6">
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-56 w-full rounded-xl" />
          <Skeleton className="h-48 w-full rounded-xl" />
        </div>
      </div>
    )
  }

  if (!session) {
    return (
      <div className="container py-20 flex justify-center">
        <Card className="w-full max-w-md text-center p-8 space-y-6">
          <User size={48} className="mx-auto text-muted-foreground" />
          <div className="space-y-2">
            <h1 className="text-2xl font-bold">{t('signInRequired')}</h1>
            <p className="text-muted-foreground">{t('signInDescription')}</p>
          </div>
          <div className="pt-2" />
          <Link href="/app/auth/login?redirect=/app/profile">
            <Button size="lg" className="w-full">{t('signIn')}</Button>
          </Link>
          <p className="text-sm text-muted-foreground">
            {t('dontHaveAccount')}{' '}
            <Link href="/app/auth/register" className="text-primary hover:underline">{t('signUp')}</Link>
          </p>
        </Card>
      </div>
    )
  }

  const totalSpent = orders.filter((o) => o.status === 'paid').reduce((sum, o) => sum + (o.totalAmount || 0), 0)
  const now = new Date()
  const pastOrders = orders.filter((o) => {
    const start = o.event && typeof o.event === 'object' && o.event.startDatetime ? new Date(o.event.startDatetime) : null
    return start ? start < now : false
  })

  const statusBadge = (status: string) => {
    const styles: Record<string, string> = {
      paid: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
      pending: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400',
      cancelled: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
    }
    return (
      <span className={`inline-flex text-xs px-2 py-0.5 rounded-full capitalize font-medium ${styles[status] || 'bg-muted text-muted-foreground'}`}>
        {status}
      </span>
    )
  }

  const memberSince = session.createdAt
    ? new Date(session.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : '-'

  const preferences = (() => {
    const langLabel = session.language === 'ne' ? t('nepali') : t('english')
    const notifValue = session.notifications?.push && session.notifications?.email
      ? t('notifPushEmail')
      : session.notifications?.push
      ? t('notifPush')
      : session.notifications?.email
      ? t('notifEmail')
      : t('notifOff')
    const savedCats = Array.isArray(userDoc?.subscribedCategories) ? userDoc.subscribedCategories : []
    const catValue = savedCats.length === 0
      ? t('categoryAll')
      : t('categoriesSelected', { count: savedCats.length })
    return [
      { key: 'language', label: t('language'), value: langLabel, icon: Languages, onManage: () => setLangOpen(true) },
      { key: 'theme', label: t('theme'), value: themeLabel, icon: Monitor, onManage: () => setThemeOpen(true) },
      { key: 'notifications', label: t('notifications'), value: notifValue, icon: Bell },
      { key: 'categories', label: t('categoryNotifications'), value: catValue, icon: BellRing, onManage: () => setCatOpen(true) },
    ]
  })()

  return (
    <div className="container py-6 sm:py-10 space-y-6 overflow-x-clip">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{t('profileTab')}</h1>
        <Button variant="outline" onClick={handleLogout} className="gap-2 rounded-lg shrink-0">
          <LogOut size={16} /> {t('signOut')}
        </Button>
      </div>

      {/* Profile summary banner */}
      <div className="rounded-2xl border border-alpine-500/20 bg-gradient-to-r from-alpine-50/80 via-background to-alpine-50/40 dark:from-slate-900 dark:via-background dark:to-slate-900 p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center gap-6">
          <div className="flex items-center gap-4 min-w-0 flex-1">
            <div className="relative shrink-0">
              <div className="w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center overflow-hidden">
                {avatarUrl ? (
                  <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
                ) : (
                  <User size={36} className="text-primary" />
                )}
              </div>
              <label className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center cursor-pointer hover:bg-primary/90 transition-colors shadow-md">
                {avatarUploading ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Camera size={14} />
                )}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleAvatarUpload}
                  disabled={avatarUploading}
                />
              </label>
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-xl sm:text-2xl font-bold truncate">{session.name || 'User'}</h2>
              <p className="text-sm text-muted-foreground truncate">{session.email}</p>
              <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">
                <Calendar size={13} /> Member since {memberSince}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 sm:gap-4 shrink-0">
            <div className="rounded-xl border border-border bg-background px-4 py-3">
              <CheckCircle size={18} className="text-primary mb-2" />
              <p className="text-2xl font-bold leading-none">{paidOrdersCount}</p>
              <p className="mt-1.5 text-xs text-muted-foreground leading-snug">{t('eventsAttended')}</p>
            </div>
            <div className="rounded-xl border border-border bg-background px-4 py-3">
              <Ticket size={18} className="text-primary mb-2" />
              <p className="text-2xl font-bold leading-none">{ordersTotalDocs}</p>
              <p className="mt-1.5 text-xs text-muted-foreground leading-snug">{t('tickets')}</p>
            </div>
            <div className="rounded-xl border border-border bg-background px-4 py-3">
              <CreditCard size={18} className="text-primary mb-2" />
              <p className="text-2xl font-bold leading-none">£{totalSpent.toFixed(2)}</p>
              <p className="mt-1.5 text-xs text-muted-foreground leading-snug">{t('totalSpent')}</p>
              <p className="text-[11px] text-muted-foreground/80 leading-snug">{t('favorites')}: {favorites.length}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {[
          { key: 'profile', label: t('profileTab'), icon: User },
          { key: 'favorites', label: `${t('favorites')} (${favorites.length})`, icon: Heart },
          { key: 'orders', label: `${t('orders')} (${ordersTotalDocs})`, icon: Ticket },
          { key: 'images', label: `${t('myPhotos')} (${photos.length})`, icon: ImageIcon },
        ].map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setTab(key as any)}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === key
                ? 'bg-primary text-primary-foreground'
                : 'border border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted/50'
            }`}
          >
            <Icon size={16} />
            {label}
          </button>
        ))}
      </div>

      {tab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Left column */}
          <div className="lg:col-span-2 space-y-6 min-w-0">
            <Card>
              <CardContent className="p-5 sm:p-6">
                <h3 className="text-lg font-bold tracking-tight mb-4">{t('registrationHistory')}</h3>
                {orders.length > 0 ? (
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border bg-muted/40">
                          <th className="text-left p-3 font-medium text-muted-foreground">{t('eventName')}</th>
                          <th className="text-left p-3 font-medium text-muted-foreground hidden sm:table-cell">{t('date')}</th>
                          <th className="text-left p-3 font-medium text-muted-foreground">{t('status')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {orders.slice(0, 5).map((order: any) => (
                          <tr key={order.id} className="border-b border-border last:border-0">
                            <td className="p-3">
                              <Link href={`/app/orders/${order.id}/success`} className="font-medium hover:text-primary transition-colors">
                                {orderEventTitle(order)}
                              </Link>
                            </td>
                            <td className="p-3 text-muted-foreground hidden sm:table-cell">
                              {order.createdAt ? new Date(order.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '-'}
                            </td>
                            <td className="p-3">{statusBadge(order.status)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No registrations yet.</p>
                )}

                <div className="mt-6">
                  <div className="flex items-center gap-3 mb-3">
                    <span className="h-px flex-1 bg-border" />
                    <span className="text-xs font-medium text-muted-foreground">Past Events</span>
                    <span className="h-px flex-1 bg-border" />
                  </div>
                  {pastOrders.length > 0 ? (
                    <ul className="divide-y divide-border rounded-lg border border-border">
                      {pastOrders.slice(0, 5).map((order: any) => (
                        <li key={order.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                          <span className="font-medium truncate">{orderEventTitle(order)}</span>
                          {statusBadge(order.status)}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="rounded-lg border border-border bg-muted/30 p-4 text-center text-sm text-muted-foreground">
                      No past events recorded yet.
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-5 sm:p-6">
                <h3 className="text-lg font-bold tracking-tight mb-4">{t('accountDetails')}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                  {[
                    { label: t('name'), value: session.name },
                    { label: t('email'), value: session.email },
                    { label: 'Phone', value: userDoc?.phone || session.phone || 'Not provided' },
                    { label: 'Membership', value: memberSince },
                  ].map(({ label, value }) => (
                    <div key={label} className="min-w-0">
                      <p className="text-xs text-muted-foreground">{label}</p>
                      <p className="text-sm font-medium break-all mt-0.5">{value || '-'}</p>
                    </div>
                  ))}
                </div>
                <Link href="/app/profile/edit" className="inline-block mt-5">
                  <Button variant="outline" size="sm" className="rounded-lg gap-2">
                    <UserCog size={14} /> {t('editProfile')}
                  </Button>
                </Link>
              </CardContent>
            </Card>

            {(userDoc?.role === 'super-admin' || (userDoc?.tenants?.length ?? 0) > 0) && (
              <Card>
                <CardContent className="p-5 sm:p-6">
                  <h3 className="text-lg font-bold tracking-tight">{t('adminTools')}</h3>
                  <p className="text-xs text-muted-foreground mb-4">For organizers/staff</p>
                  <div className="divide-y divide-border rounded-lg border border-border">
                    <Link
                      href="/app/admin/check-in"
                      className="flex items-center gap-3 px-4 py-3.5 hover:bg-muted/40 transition-colors"
                    >
                      <div className="w-9 h-9 rounded-lg bg-muted flex items-center justify-center shrink-0">
                        <ScanLine size={16} className="text-muted-foreground" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium">{t('ticketCheckIn')}</p>
                        <p className="text-xs text-muted-foreground">{t('ticketCheckInDesc')}</p>
                      </div>
                      <ChevronRight size={16} className="text-muted-foreground/50 shrink-0" />
                    </Link>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>

          {/* Right column */}
          <div className="space-y-6 min-w-0">
            <Card>
              <CardContent className="p-5 sm:p-6">
                <h3 className="text-lg font-bold tracking-tight mb-2">{t('preferences')}</h3>
                <div className="divide-y divide-border">
                  {preferences.map(({ key, label, value, icon: Icon, onManage }) => (
                    <div key={key} className="flex items-center justify-between gap-3 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <Icon size={18} className="text-muted-foreground shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium">{label}</p>
                          <p className="text-xs text-muted-foreground truncate">{value}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={onManage}
                        disabled={!onManage}
                        className="text-xs font-semibold text-foreground hover:text-primary transition-colors shrink-0 disabled:opacity-40 disabled:cursor-default"
                      >
                        {t('manage')}
                      </button>
                    </div>
                  ))}
                </div>
                <LanguageSwitcher open={langOpen} onOpenChange={setLangOpen} />
                <ThemeSwitcher open={themeOpen} onOpenChange={setThemeOpen} t={t} />
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-5 sm:p-6">
                <h3 className="text-lg font-bold tracking-tight mb-2">Account &amp; Security</h3>
                <div className="divide-y divide-border">
                  <Link
                    href="/app/profile/edit"
                    className="flex items-center gap-3 py-3 hover:text-primary transition-colors"
                  >
                    <UserCog size={18} className="text-muted-foreground shrink-0" />
                    <span className="flex-1 text-sm font-medium">{t('editProfileInfo')}</span>
                    <ChevronRight size={16} className="text-muted-foreground/50 shrink-0" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => setPwOpen(true)}
                    className="w-full flex items-center gap-3 py-3 text-left hover:text-primary transition-colors"
                  >
                    <KeyRound size={18} className="text-muted-foreground shrink-0" />
                    <span className="flex-1 text-sm font-medium">{t('changePassword')}</span>
                    <ChevronRight size={16} className="text-muted-foreground/50 shrink-0" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteOpen(true)}
                    className="w-full flex items-center gap-3 py-3 text-left text-red-600 hover:text-red-700 transition-colors"
                  >
                    <Trash2 size={18} className="shrink-0" />
                    <span className="flex-1 text-sm font-medium">{t('deleteAccount')}</span>
                    <ChevronRight size={16} className="text-red-600/50 shrink-0" />
                  </button>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {tab === 'favorites' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-semibold">{t('mySavedEvents')}</h2>
              <p className="text-sm text-muted-foreground">{t('favDescription')}</p>
            </div>
          </div>

          {favorites.length === 0 ? (
            <Card>
              <CardContent className="text-center py-12 text-muted-foreground">
                <Heart size={32} className="mx-auto mb-4 opacity-30" />
                <p>{t('noFavorites')}</p>
                <div className="mt-4">
                  <Link href="/app/events">
                    <Button variant="outline" className="gap-2">
                      {t('exploreEvents')} <ChevronRight size={16} />
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {favorites.map((fav: any) => {
                  const ev = fav.event
                  if (!ev || typeof ev === 'number') return null
                  return (
                    <Link key={fav.id} href={`/app/events/${ev.slug || ev.id}`}>
                      <Card className="hover:shadow-md transition-shadow">
                        <CardContent className="p-4 flex gap-4">
                          {getCardImageUrl(ev.coverImage) ? (
                            <img
                              src={getCardImageUrl(ev.coverImage)!}
                              alt=""
                              className="w-20 h-20 rounded-lg object-cover shrink-0"
                            />
                          ) : (
                            <div className="w-20 h-20 rounded-lg bg-muted flex items-center justify-center shrink-0">
                              <Calendar size={24} className="text-muted-foreground" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold truncate">{ev.title}</p>
                            {ev.startDatetime && (
                              <p className="text-sm text-muted-foreground">
                                {new Date(ev.startDatetime).toLocaleDateString()}
                              </p>
                            )}
                            {ev.location?.location && (
                              <p className="text-sm text-muted-foreground truncate flex items-center gap-1">
                                <MapPin size={12} /> {ev.location.location}
                              </p>
                            )}
                          </div>
                        </CardContent>
                      </Card>
                    </Link>
                  )
                })}
              </div>
              <div className="text-center py-6 border-t border-border">
                <p className="text-sm text-muted-foreground mb-3">{t('lookingForMore')}</p>
                <Link href="/app/events">
                  <Button variant="outline" className="gap-2">
                    {t('browseCatalog')} <ChevronRight size={16} />
                  </Button>
                </Link>
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'orders' && <OrdersTab orders={orders} ordersPage={ordersPage} ordersTotalPages={ordersTotalPages} onPageChange={setOrdersPage} t={t} />}

      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <button
            onClick={() => setPreviewPhoto(null)}
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-black/50 text-white flex items-center justify-center hover:bg-black/70 transition-colors z-10"
          >
            <XCircle size={24} />
          </button>
          <div
            className="relative max-w-4xl w-full max-h-[90vh] flex items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            {previewPhoto.image?.url ? (
              <img
                src={previewPhoto.image.url}
                alt=""
                className="max-w-full max-h-[90vh] object-contain rounded-xl"
              />
            ) : (
              <div className="bg-muted rounded-xl p-20 text-muted-foreground">
                <ImageIcon size={64} className="mx-auto" />
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'images' && (
        <div className="space-y-4">
          <div>
            <h2 className="text-xl font-semibold">{t('myPhotos')}</h2>
            <p className="text-sm text-muted-foreground">{t('photosDescription')}</p>
          </div>

          {photos.length === 0 ? (
            <Card>
              <CardContent className="text-center py-12 text-muted-foreground">
                <ImageIcon size={32} className="mx-auto mb-4 opacity-30" />
                <p>{t('noPhotos')}</p>
                <Link href="/app/events">
                  <Button variant="outline" size="sm" className="mt-4">
                    {t('browseEvents')}
                  </Button>
                </Link>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {photos.map((photo: any) => {
                const event = photo.event
                const image = photo.image
                const statusStyles: Record<string, string> = {
                  pending: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400',
                  approved: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
                  rejected: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
                }
                const statusLabels: Record<string, string> = {
                  pending: gt('pendingApproval'),
                  approved: gt('approved'),
                  rejected: gt('rejected'),
                }
                return (
                  <Card key={photo.id} className="overflow-hidden hover:shadow-md transition-shadow h-full">
                    <button
                      onClick={() => setPreviewPhoto(photo)}
                      className="w-full text-left group"
                    >
                      <div className="relative aspect-square bg-muted">
                        {image?.url ? (
                          <img
                            src={image.url}
                            alt=""
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                            <ImageIcon size={32} />
                          </div>
                        )}
                        <div className="absolute top-2 right-2">
                          <span className={`text-xs px-2 py-0.5 rounded-full capitalize font-medium ${statusStyles[photo.status] || ''}`}>
                            {statusLabels[photo.status] || photo.status}
                          </span>
                        </div>
                      </div>
                    </button>
                    <CardContent className="p-3">
                      <Link
                        href={`/app/events/${event?.id || ''}/gallery`}
                        className="text-sm font-medium truncate block hover:text-primary transition-colors"
                      >
                        {event?.title || `Event #${typeof event === 'number' ? event : ''}`}
                      </Link>
                      <p className="text-xs text-muted-foreground mt-1">
                        {photo.createdAt ? new Date(photo.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''}
                      </p>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}
        </div>
      )}

      <ChangePasswordDialog open={pwOpen} onClose={() => setPwOpen(false)} />
      <DeleteAccountDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        userId={Number(session?.id)}
      />
      <CategoryNotificationsDialog
        open={catOpen}
        onClose={() => setCatOpen(false)}
        userId={Number(session?.id)}
      />
    </div>
  )
}
