import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  Bell,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Clock3,
  Coffee,
  Ellipsis,
  History as HistoryIcon,
  House,
  LayoutDashboard,
  Leaf,
  PackageOpen,
  Store,
  UserRound,
  Users,
  Wallet,
} from 'lucide-react'
import '@fontsource/be-vietnam-pro/vietnamese-400.css'
import '@fontsource/be-vietnam-pro/vietnamese-500.css'
import '@fontsource/be-vietnam-pro/vietnamese-600.css'
import '@fontsource/be-vietnam-pro/vietnamese-700.css'
import '@fontsource/be-vietnam-pro/latin-400.css'
import '@fontsource/be-vietnam-pro/latin-500.css'
import '@fontsource/be-vietnam-pro/latin-600.css'
import '@fontsource/be-vietnam-pro/latin-700.css'
import { checklistApplies, type Workspace } from '../../../packages/contracts/src/index'
import { Empty } from './components/ui'
import {
  ApiError,
  api,
  date,
  initials,
  isStaff,
  randomId,
  roleLabels,
  refreshFirebaseToken,
  setSessionExpiredHandler,
  setUnauthorizedHandler,
  time,
} from './lib/client'
import { resolveAuthorizedRoute, resolveNotificationRoute, visibleNavIds } from './lib/navigation'
import { isAppSwitchRoute } from './lib/app-switch'
import { AppSelectorPage, PosAdminEmbedPage } from './features/app-switch'
import { defaultRoute } from './lib/navigation'
import { playBrandSound } from './lib/brand-sound'
import { operationMessage } from './lib/operation-message'
import type { PushConfig } from './lib/push'
import { notificationCategory } from './lib/notifications'
import type { Save } from './features/operations'
import { LoginPage, type DemoAccount, type PendingBoxState } from './features/login'
import {
  AccountMenu,
  InlineAlertBanner,
  LucianSkeletonGrid,
  LucianToast,
  NotificationBellButton,
  NotificationCenter,
} from './components/lucian'
import { undoDuration } from './components/staff-ui'
import { ReviewQueueContext, UndoReview, useSwipeReview, type ReviewQueue } from './features/review-swipe'
import './components/lucian-tokens.css'
import './components/lucian-072.css'
import './components/lucian-074.css'
import './components/lucian-403.css'
import './components/lucian-408.css'
import './components/lucian-416.css'
import './components/lucian-433.css'
import './components/lucian-435.css'
import './components/lucian-439.css'
import './components/lucian-014.css'
import './style.css'
import './admin-mobile.css'
const DashboardPage = lazy(() => import('./features/dashboard').then((x) => ({ default: x.DashboardPage })))
const Employees = lazy(() => import('./features/operations').then((x) => ({ default: x.Employees })))
const Shifts = lazy(() => import('./features/operations').then((x) => ({ default: x.Shifts })))
const Today = lazy(() => import('./features/operations').then((x) => ({ default: x.Today })))
const History = lazy(() => import('./features/operations').then((x) => ({ default: x.History })))
const Generate = lazy(() => import('./features/operations').then((x) => ({ default: x.Generate })))
const Work = lazy(() => import('./features/admin').then((x) => ({ default: x.Work })))
const More = lazy(() => import('./features/admin').then((x) => ({ default: x.More })))
const ReportsV25 = lazy(() => import('./features/reports-v25').then((x) => ({ default: x.ReportsV25 })))
const WastePage = lazy(() => import('./features/waste-v25').then((x) => ({ default: x.WastePage })))
const StockPage = lazy(() => import('./features/stock-page').then((x) => ({ default: x.StockPage })))
const ProductionPage = lazy(() =>
  import('./features/production-page').then((x) => ({ default: x.ProductionPage })),
)
const Profile = lazy(() => import('./features/profile').then((x) => ({ default: x.Profile })))
const adminNav = [
  { id: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
  { id: 'employees', label: 'Nhân viên', icon: Users },
  { id: 'shifts', label: 'Ca làm', icon: CalendarDays },
  { id: 'work', label: 'Công việc', icon: ClipboardList },
  { id: 'stock', label: 'Kho', icon: PackageOpen },
  { id: 'more', label: 'Thêm', icon: Ellipsis },
]
const staffNav = [
  { id: 'today', label: 'Hôm nay', icon: House },
  { id: 'shifts', label: 'Ca làm', icon: CalendarDays },
  { id: 'history', label: 'Lịch sử', icon: HistoryIcon },
  { id: 'profile', label: 'Cá nhân', icon: UserRound },
]
const accounts: DemoAccount[] = [
  {
    name: 'Chủ quán',
    token: 'demo-owner',
    email: 'owner@cungtea.example',
    personName: 'Linh Nguyễn',
    scope: '5 mục · Toàn quyền hệ thống',
  },
  {
    name: 'Quản lý',
    token: 'demo-manager',
    email: 'manager@cungtea.example',
    personName: 'Hà Trần',
    scope: '5 mục · Vận hành & duyệt ca',
  },
  {
    name: 'Nhân viên',
    token: 'demo-employee-1',
    email: 'employee-1@cungtea.example',
    personName: 'An Nguyễn',
    scope: '4 mục · Chấm công & ca làm',
  },
]
type Config = { mode: 'demo' | 'production'; identity?: { apiKey: string; push?: PushConfig } }
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 20000, refetchOnWindowFocus: true } },
})
function Loading() {
  return <LucianSkeletonGrid count={3} />
}
const notificationIcons = {
  stock: PackageOpen,
  checklist: ClipboardList,
  shift: CalendarDays,
  attendance: Clock3,
  payroll: Wallet,
  other: Bell,
} as const

function NotificationItems({
  data,
  save,
  open,
  filter = 'all',
}: {
  data: Workspace
  save: Save
  open: (notification: Workspace['notifications'][number]) => void
  filter?: 'all' | 'unread' | 'shift' | 'stock'
}) {
  const swipe = useSwipeReview()
  const items = data.notifications.filter(
    (n) => filter === 'all' || (filter === 'unread' ? !n.read : notificationCategory(n).key === filter),
  )
  return (
    <div className="u074-list list notification-list" aria-live="polite">
      {items.length ? (
        items.map((n) => {
          const id = `notification-${n.id}`
          const pending = swipe.queue?.contains(id)
          const unreadItem = !n.read && !pending
          const cat = notificationCategory(n)
          const CatIcon = notificationIcons[cat.key as keyof typeof notificationIcons] ?? Bell
          return (
            <div className="u074-it admin-notification-row" key={n.id}>
              <button
                type="button"
                className={`u074-row notification notification-${cat.key} ${unreadItem ? 'unread' : ''}`}
                {...swipe.bind(
                  id,
                  !isStaff(data) && !n.read ? () => save(`notifications/${n.id}`, {}, 'PATCH') : undefined,
                )}
                onClick={() => {
                  if (!swipe.consumeClick()) open(n)
                }}
              >
                <span className="u074-av" aria-hidden="true">
                  <CatIcon size={17} strokeWidth={1.75} />
                </span>
                <span className="u074-tx">
                  <span className="notification-meta">
                    <span className="notification-category">{cat.label}</span>
                    {unreadItem && <span className="notification-new">Chưa đọc</span>}
                  </span>
                  <strong>{n.title}</strong>
                  <span>{n.body}</span>
                  <small>
                    <span>
                      <Clock3 size={14} aria-hidden="true" /> {date(n.createdAt)} · {time(n.createdAt)}
                    </span>
                    <span className="notification-action">
                      {cat.key === 'shift'
                        ? 'Xem lịch & đăng ký'
                        : cat.key === 'stock'
                          ? 'Xem kho'
                          : 'Xem chi tiết'}{' '}
                      <span aria-hidden="true">→</span>
                    </span>
                  </small>
                </span>
                {(cat.key === 'shift' || cat.key === 'stock') && (
                  <span className="notification-decoration" aria-hidden="true">
                    {cat.key === 'shift' ? <Coffee size={55} /> : <Leaf size={55} />}
                  </span>
                )}
                <span className="u074-dot" aria-hidden="true" />
              </button>
              <UndoReview id={id} label="Đánh dấu đã đọc" />
            </div>
          )
        })
      ) : (
        <Empty>{filter === 'unread' ? 'Không có thông báo chưa đọc.' : 'Không có thông báo phù hợp.'}</Empty>
      )}
    </div>
  )
}

function App() {
  const qc = useQueryClient()
  const config = useQuery({ queryKey: ['config'], queryFn: () => api<Config>('config') })
  const [session, setSession] = useState<string | null>(
    () => sessionStorage.getItem('cung-tea-session') ?? localStorage.getItem('cung-tea-session'),
  )
  const [page, setPage] = useState(() => location.hash.slice(1))
  const [popup, setPopup] = useState<'bell' | 'account' | 'generate'>()
  const bellRef = useRef<HTMLButtonElement>(null)
  const [toast, setToast] = useState<{ title?: string; message: string; error: boolean; id: number }>()
  const [online, setOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true))
  const [pendingBox, setPendingBox] = useState<PendingBoxState>({
    checked: false,
    pendingId: null,
    committed: false,
    busy: false,
  })
  const active = session ?? ''
  const refreshPending = useRef<Promise<string | null> | null>(null)
  const refreshSession = () => {
    if (refreshPending.current) return refreshPending.current
    const apiKey = config.data?.mode === 'production' ? config.data.identity?.apiKey : undefined
    const refreshToken =
      localStorage.getItem('cung-tea-refresh') ?? sessionStorage.getItem('cung-tea-refresh')
    if (!apiKey || !refreshToken) return Promise.resolve(null)
    refreshPending.current = refreshFirebaseToken(apiKey, refreshToken)
      .then((next) => {
        if (!localStorage.getItem('cung-tea-refresh') && !sessionStorage.getItem('cung-tea-refresh'))
          return null
        localStorage.setItem('cung-tea-session', next.idToken)
        localStorage.setItem('cung-tea-refresh', next.refreshToken)
        sessionStorage.setItem('cung-tea-session', next.idToken)
        sessionStorage.removeItem('cung-tea-refresh')
        setSession(next.idToken)
        return next.idToken
      })
      .catch(() => {
        logout()
        return null
      })
      .finally(() => {
        refreshPending.current = null
      })
    return refreshPending.current
  }
  const refreshSessionRef = useRef(refreshSession)
  refreshSessionRef.current = refreshSession
  const sessionExpiredRef = useRef<(message?: string) => void>(() => undefined)
  sessionExpiredRef.current = (message?: string) => {
    logout()
    if (message) flash(message, true)
  }
  useEffect(() => {
    setUnauthorizedHandler(() => refreshSessionRef.current())
    setSessionExpiredHandler((message) => sessionExpiredRef.current(message))
    return () => {
      setUnauthorizedHandler(null)
      setSessionExpiredHandler(null)
    }
  }, [])
  useEffect(() => {
    const syncLogout = (event: StorageEvent) => {
      if ((event.key === 'cung-tea-refresh' && event.newValue === null) || event.key === null) {
        sessionStorage.setItem('cung-tea-session', '')
        sessionStorage.removeItem('cung-tea-refresh')
        setSession('')
        qc.removeQueries({ queryKey: ['workspace'] })
      }
    }
    window.addEventListener('storage', syncLogout)
    return () => window.removeEventListener('storage', syncLogout)
  }, [qc])
  const info = useQuery({
    queryKey: ['workspace', active],
    queryFn: () => api<Workspace>('workspace', active, undefined, refreshSession),
    enabled: !!active && !!config.data,
    retry: (count, error) =>
      !(error instanceof ApiError && (error.status === 401 || error.status === 403)) && count < 1,
    refetchInterval: page === 'stock' ? 5_000 : 30_000,
    refetchIntervalInBackground: false,
  })
  useEffect(() => {
    if (!active || !info.isError) return
    if (info.error instanceof ApiError && info.error.status === 401) {
      logout()
      flash(info.error.message, true)
    }
  }, [active, info.isError, info.error])
  useEffect(() => {
    const onOnline = () => setOnline(true)
    const onOffline = () => setOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])
  useEffect(() => {
    const change = () => setPage(location.hash.slice(1))
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  useEffect(() => {
    if (!info.data) return
    if (isAppSwitchRoute(page)) {
      if (page === 'pos-admin' && info.data.me.role !== 'OWNER') {
        window.history.replaceState(null, '', '#home')
        setPage('home')
      }
      return
    }
    const next = resolveAuthorizedRoute(info.data, page)
    if (next !== page) {
      window.history.replaceState(null, '', `#${next}`)
      setPage(next)
    }
  }, [info.data, page])
  useEffect(() => {
    if (!toast) return
    const id = window.setTimeout(() => setToast(undefined), 4500)
    return () => clearTimeout(id)
  }, [toast])
  useEffect(() => {
    if (!active) return
    const route = location.hash.slice(1).split('/')[0]
    if (route === 'today' || route === 'shifts' || route === 'history' || route === 'employees') {
      void import('./features/operations')
    } else if (!route || route === 'overview') {
      void import('./features/dashboard')
    }
  }, [active])
  const reviewTimers = useRef(new Map<string, number>())
  const [pendingReviews, setPendingReviews] = useState<Set<string>>(() => new Set())
  const clearPendingReview = (id: string) => {
    window.clearTimeout(reviewTimers.current.get(id))
    reviewTimers.current.delete(id)
    setPendingReviews((previous) => {
      const next = new Set(previous)
      next.delete(id)
      return next
    })
  }
  useEffect(
    () => () => {
      for (const timer of reviewTimers.current.values()) window.clearTimeout(timer)
      reviewTimers.current.clear()
      setPendingReviews((previous) => (previous.size ? new Set() : previous))
    },
    [session],
  )
  const reviewQueue: ReviewQueue = {
    contains: (id) => pendingReviews.has(id),
    undo: clearPendingReview,
    enqueue: (id, action) => {
      if (reviewTimers.current.has(id)) return
      setPendingReviews((previous) => new Set(previous).add(id))
      reviewTimers.current.set(
        id,
        window.setTimeout(async () => {
          try {
            await action()
          } finally {
            clearPendingReview(id)
          }
        }, undoDuration),
      )
    },
  }
  const flash = (message: string, error = false) => setToast({ message, error, id: Date.now() })
  const go = (target: string) => {
    location.hash = target
    setPage(target)
    window.scrollTo(0, 0)
  }
  const login = (token: string, refreshToken?: string, resetRoute = false) => {
    sessionStorage.setItem('cung-tea-session', token)
    if (refreshToken) {
      localStorage.setItem('cung-tea-session', token)
      localStorage.setItem('cung-tea-refresh', refreshToken)
      sessionStorage.removeItem('cung-tea-refresh')
    } else {
      localStorage.removeItem('cung-tea-session')
      localStorage.removeItem('cung-tea-refresh')
      sessionStorage.removeItem('cung-tea-refresh')
    }
    setSession(token)
    setPopup(undefined)
    if (resetRoute) {
      window.history.replaceState(null, '', `${location.pathname}${location.search}`)
      setPage('')
      window.scrollTo(0, 0)
    } else if (page === 'login') go('')
    setPendingBox({ checked: false, pendingId: null, committed: false, busy: false })
  }
  const logout = () => {
    const pushDeviceId = localStorage.getItem('cung-tea-push-device')
    if (pushDeviceId && active) {
      localStorage.removeItem('cung-tea-push-device')
      void api(`devices/${pushDeviceId}`, active, { method: 'PATCH', body: { active: false } }).catch(
        () => undefined,
      )
    }
    sessionStorage.setItem('cung-tea-session', '')
    sessionStorage.removeItem('cung-tea-refresh')
    localStorage.removeItem('cung-tea-session')
    localStorage.removeItem('cung-tea-refresh')
    setSession('')
    setPopup(undefined)
    setPendingBox({ checked: false, pendingId: null, committed: false, busy: false })
    qc.removeQueries({ queryKey: ['workspace'] })
    window.history.replaceState(null, '', `${location.pathname}${location.search}`)
    setPage('')
    window.scrollTo(0, 0)
  }
  const save: Save = async (path, body, method = 'POST') => {
    try {
      const key = randomId()
      try {
        await api(path, active, { method, body, key }, refreshSession)
      } catch (error) {
        if (!(error instanceof TypeError)) throw error
        await api(path, active, { method, body, key }, refreshSession)
      }
      await qc.invalidateQueries({
        predicate: (q) => ['workspace', 'dashboard', 'report', 'devices'].includes(String(q.queryKey[0])),
      })
      const result = operationMessage(path, method, body, info.data?.shifts)
      setToast({ ...result, error: false, id: Date.now() })
      return true
    } catch (error) {
      flash((error as Error).message, true)
      return false
    }
  }
  const unread = info.data?.notifications.filter((x) => !x.read).length ?? 0
  const prevUnreadRef = useRef<{ session: string; count: number } | null>(null)
  useEffect(() => {
    if (!info.data || !active) {
      prevUnreadRef.current = null
      return
    }
    const prev = prevUnreadRef.current
    if (prev && prev.session === active && unread > prev.count) {
      void playBrandSound()
    }
    prevUnreadRef.current = { session: active, count: unread }
  }, [active, info.data, unread])
  if (config.isPending)
    return (
      <div className="login">
        <Loading />
      </div>
    )
  const toastView = <LucianToast toast={toast} onDismiss={() => setToast(undefined)} />
  if (config.isError || !active || info.isError) {
    const showPendingRecovery =
      config.data?.mode === 'production' &&
      !!active &&
      info.isError &&
      info.error instanceof ApiError &&
      info.error.status === 503
    const checkPending = async () => {
      setPendingBox((prev) => ({ ...prev, busy: true, error: undefined }))
      try {
        const res = await api<{ pendingId: string | null; committed: boolean }>(
          'pending',
          active,
          undefined,
          refreshSession,
        )
        setPendingBox({
          checked: true,
          pendingId: res.pendingId,
          committed: res.committed,
          busy: false,
        })
      } catch (error) {
        setPendingBox((prev) => ({ ...prev, busy: false, error: (error as Error).message }))
      }
    }
    const clearPending = async () => {
      if (!pendingBox.pendingId) return
      setPendingBox((prev) => ({ ...prev, busy: true, error: undefined }))
      try {
        await api<{ cleared: true; id: string }>(
          'pending',
          active,
          { method: 'POST', body: { id: pendingBox.pendingId, confirm: true } },
          refreshSession,
        )
        setPendingBox({ checked: false, pendingId: null, committed: false, busy: false })
        flash('Đã giải phóng khóa đối soát.')
        void info.refetch()
      } catch (error) {
        setPendingBox((prev) => ({ ...prev, busy: false, error: (error as Error).message }))
      }
    }
    return (
      <LoginPage
        config={config.data}
        configError={config.isError}
        infoError={info.isError}
        infoErrorMessage={info.error?.message}
        showPendingRecovery={showPendingRecovery}
        pendingBox={pendingBox}
        onCheckPending={() => void checkPending()}
        onClearPending={() => void clearPending()}
        onRetryWorkspace={() => void info.refetch()}
        onRetryConfig={() => void config.refetch()}
        onLogin={(token, refreshToken) => {
          login(token, refreshToken)
          void info.refetch()
        }}
        onLogout={logout}
        flash={flash}
        accounts={accounts}
        toastView={toastView}
      />
    )
  }
  const data = info.data
  const routeKey = page.replace(/^#/, '').trim()
  if (data && (routeKey === '' || routeKey === 'home' || routeKey === 'login')) {
    return (
      <AppSelectorPage
        data={data}
        onSelectManager={() => go(defaultRoute(data))}
        onSelectPosAdmin={() => go('pos-admin')}
        onLogout={logout}
        toastView={toastView}
      />
    )
  }
  if (data && routeKey === 'pos-admin') {
    if (data.me.role !== 'OWNER') {
      return (
        <AppSelectorPage
          data={data}
          onSelectManager={() => go(defaultRoute(data))}
          onSelectPosAdmin={() => go('pos-admin')}
          onLogout={logout}
          toastView={toastView}
        />
      )
    }
    return (
      <PosAdminEmbedPage
        data={data}
        token={active}
        onBack={() => go('home')}
        onLogout={logout}
        onRefreshSession={refreshSession}
        toastView={toastView}
      />
    )
  }
  const meEmployee = data?.employees.find((e) => e.id === data.me.id)
  const staff = data ? isStaff(data) : false
  const authorizedPage = data ? resolveAuthorizedRoute(data, page) : page
  const navIds = data ? visibleNavIds(data) : undefined
  const navPool = staff ? staffNav : adminNav
  const nav = navIds ? navPool.filter((item) => navIds.includes(item.id as (typeof navIds)[number])) : navPool
  const mobileNav = staff ? nav : nav.filter((item) => item.id !== 'employees')
  const current = nav.find((x) => x.id === authorizedPage.split('/')[0]) ?? nav[0]
  const description: Record<string, string> = {
    overview: 'Tình hình vận hành cửa hàng',
    employees: 'Quản lý đội ngũ và tài khoản',
    shifts: 'Lịch làm, đăng ký ca và giờ công',
    work: 'Theo dõi việc theo ca và quản lý mẫu checklist',
    stock: 'Kiểm kê, nguyên liệu và thành phẩm',
    more: 'Báo cáo và cấu hình cửa hàng',
    today: 'Ca làm và công việc trong ngày',
    history: 'Theo dõi lịch sử công việc của bạn',
    profile: 'Hồ sơ và cài đặt tài khoản',
  }
  const props = data ? { data, save, token: active, flash } : undefined
  const pendingShiftsCount = data
    ? data.requests.filter((r) => r.status === 'PENDING').length +
      data.registrations.filter((r) => r.cancelStatus === 'PENDING').length
    : 0
  const activeTodayShift = data?.shifts.find(
    (s) =>
      s.mine === 'CONFIRMED' &&
      (s.date === data.today || data.attendance.some((a) => a.shiftId === s.id && !a.outAt)),
  )
  const pendingTodayTasks =
    data && activeTodayShift
      ? data.items.filter(
          (item) =>
            item.active &&
            data.checklists.some(
              (c) => c.id === item.checklistId && checklistApplies(c, activeTodayShift, data.me.id),
            ) &&
            !data.results.some(
              (r) => r.shiftId === activeTodayShift.id && r.itemId === item.id && r.status === 'DONE',
            ),
        ).length
      : 0
  const navBadges: Record<string, number> = staff
    ? { today: pendingTodayTasks }
    : {
        shifts: pendingShiftsCount,
        work: data?.dashboard?.overdueTasks ?? 0,
        stock: new Set(
          data?.stock
            .filter((line) => line.reconcileStatus === 'PENDING_REVIEW')
            .map((line) => line.reportId),
        ).size,
      }
  return (
    <div
      className={staff ? 'shell staff-shell' : 'shell admin-shell'}
      data-admin-page={staff ? undefined : current.id}
      data-staff-page={staff ? current.id : undefined}
    >
      <a href="#main" className="skip-link">
        Đến nội dung chính
      </a>
      <aside className="sidebar">
        <a href={staff ? '#today' : '#overview'} className="brand">
          <span className="brand-icon">
            <Coffee size={20} strokeWidth={1.75} />
          </span>
          <span>
            <strong>Cưng Tea</strong>
            <small>Quản lý cửa hàng</small>
          </span>
        </a>
        <div className="store-switch">
          <span className="store-icon">
            {data?.settings?.logoUrl ? (
              <img src={data.settings.logoUrl} alt="" className="store-logo" decoding="async" />
            ) : (
              <Store size={18} strokeWidth={1.75} />
            )}
          </span>
          <span>
            <strong>{data?.settings?.name ?? 'Cưng Tea'}</strong>
            <small>{data?.settings?.contactPhone || 'Chi nhánh chính'}</small>
          </span>
        </div>
        <div className="nav-label">Không gian làm việc</div>
        <button type="button" className="sidebar-switch-btn" onClick={() => go('home')}>
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Về trang chọn</span>
        </button>
        <nav aria-label="Điều hướng chính" className="nav">
          {nav.map(({ id, label, icon: Icon }) => {
            const count = navBadges[id] ?? 0
            return (
              <a
                className={current.id === id ? 'active' : ''}
                aria-current={current.id === id ? 'page' : undefined}
                href={`#${id}`}
                key={id}
              >
                <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
                <span>{label}</span>
                {count > 0 ? (
                  <span className="side-nav-badge">{count > 99 ? '99+' : count}</span>
                ) : (
                  current.id === id && <ChevronRight size={15} className="nav-chevron" aria-hidden="true" />
                )}
              </a>
            )
          })}
        </nav>
        <div className="side-bottom">
          {data?.mode === 'demo' && (
            <div className="demo-side">
              <span />
              <span>Môi trường demo</span>
              <small>v2.0</small>
            </div>
          )}
          <button
            type="button"
            className="sidebar-profile"
            onClick={() => setPopup(popup === 'account' ? undefined : 'account')}
          >
            <span className="avatar">
              {meEmployee?.avatarUrl ? (
                <img src={meEmployee.avatarUrl} alt="" decoding="async" />
              ) : (
                initials(data?.me.name ?? 'Cưng Tea')
              )}
            </span>
            <span>
              <strong>{data?.me.name ?? 'Cưng Tea'}</strong>
              <small>
                {data
                  ? (data.roles.find((r) => r.code === data.me.role)?.name ??
                    roleLabels[data.me.role] ??
                    data.me.role)
                  : ''}
              </small>
            </span>
            <ChevronDown size={15} />
          </button>
        </div>
      </aside>
      <div className="main-area">
        {!online && (
          <div className="offline-banner">
            <InlineAlertBanner
              tone="warn"
              title="Đang mất kết nối mạng"
              description="Dữ liệu chưa đồng bộ — sẽ tự đồng bộ khi có mạng trở lại."
            />
          </div>
        )}
        <header className="topbar">
          <div className="breadcrumb">
            <Store size={16} />
            <span>{data?.settings?.name ?? 'Cưng Tea'}</span>
            <ChevronRight size={14} />
            <strong>{current.label}</strong>
          </div>
          <a className="brand mobile-brand" href={staff ? '#today' : '#overview'}>
            <span className="brand-icon">{staff ? <Coffee size={18} /> : <Leaf size={18} />}</span>
            <strong>{data?.settings?.name ?? 'Cưng Tea'}</strong>
          </a>
          {staff && current.id === 'today' && (
            <div className="staff-today-identity">
              <span className="avatar">
                {meEmployee?.avatarUrl ? (
                  <img src={meEmployee.avatarUrl} alt="" decoding="async" />
                ) : (
                  initials(data?.me.name ?? 'Cưng Tea')
                )}
              </span>
              <div>
                <h1 aria-label="Hôm nay">Chào {data?.me.name ?? 'bạn'},</h1>
                <span>
                  {data ? date(data.today, { weekday: 'long', day: '2-digit', month: '2-digit' }) : 'Hôm nay'}
                </span>
              </div>
              <small>{data?.settings?.name ?? 'Cưng Tea'}</small>
            </div>
          )}
          {!staff && data && (
            <div className="admin-mobile-identity">
              <span>
                {date(data.today, { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })}
              </span>
              <h1 aria-label={current.label}>
                {current.id === 'overview' ? `Chào ${data.me.name},` : current.label}
              </h1>
            </div>
          )}
          <div className="header-actions">
            <button
              type="button"
              className="topbar-switch-btn"
              onClick={() => go('home')}
              aria-label="Về trang chọn phân hệ"
              title="Về trang chọn"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Chọn mục</span>
            </button>
            {data?.mode === 'demo' && (
              <button
                type="button"
                className="demo-pill"
                onClick={() => setPopup(popup === 'account' ? undefined : 'account')}
              >
                <i /> Demo <ChevronDown size={13} />
              </button>
            )}
            <NotificationBellButton
              buttonRef={bellRef}
              unread={unread}
              open={popup === 'bell'}
              onToggle={() => setPopup(popup === 'bell' ? undefined : 'bell')}
            />
            {data && (
              <AccountMenu
                open={popup === 'account'}
                onOpenChange={(next) => setPopup(next ? 'account' : undefined)}
                name={data.me.name}
                roleLabel={
                  data.roles.find((r) => r.code === data.me.role)?.name ??
                  roleLabels[data.me.role] ??
                  data.me.role
                }
                initialsText={initials(data.me.name)}
                avatarUrl={meEmployee?.avatarUrl}
                showMyShifts={!staff && data.me.role !== 'OWNER'}
                demoAccounts={data.mode === 'demo' ? accounts : undefined}
                activeToken={active}
                onSelectDemoAccount={(nextToken) => login(nextToken, undefined, true)}
                onOpenProfile={() => go(staff ? 'profile' : 'more/account')}
                onOpenMyShifts={() => go('shifts/mine')}
                onLogout={logout}
              />
            )}
          </div>
        </header>
        <main className="main" id="main" tabIndex={-1}>
          {!staff && (
            <div className={`page-heading ${current.id === 'today' ? 'today-page-heading' : ''}`}>
              <div>
                <h1>{current.label}</h1>
                <p>{description[current.id]}</p>
              </div>
              {data && (
                <div className="date-chip">
                  <CalendarDays size={16} />{' '}
                  {date(data.today, { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })}
                </div>
              )}
            </div>
          )}
          {!props ? (
            <Loading />
          ) : (
            <Suspense fallback={<Loading />}>
              <div className="view-stage" key={`${active}:${authorizedPage}`}>
                <ReviewQueueContext.Provider value={reviewQueue}>
                  {current.id === 'overview' && (
                    <DashboardPage {...props} go={go} generate={() => setPopup('generate')} />
                  )}
                  {current.id === 'employees' && (
                    <Employees
                      key={authorizedPage}
                      {...props}
                      identity={config.data?.identity}
                      workingOnly={authorizedPage.endsWith('/working')}
                    />
                  )}
                  {current.id === 'shifts' && (
                    <Shifts
                      key={active + authorizedPage}
                      {...props}
                      initialTab={
                        authorizedPage.endsWith('/payroll')
                          ? staff
                            ? 'Thu nhập'
                            : 'Tiền lương'
                          : authorizedPage.endsWith('/requests')
                            ? 'Yêu cầu'
                            : authorizedPage.endsWith('/attendance')
                              ? 'Chấm công'
                              : authorizedPage.endsWith('/register')
                                ? staff
                                  ? 'Đăng ký ca'
                                  : undefined
                                : authorizedPage.endsWith('/mine')
                                  ? staff
                                    ? 'Lịch làm'
                                    : 'Ca của tôi'
                                  : undefined
                      }
                    />
                  )}
                </ReviewQueueContext.Provider>
                {current.id === 'work' && (
                  <Work
                    key={authorizedPage}
                    {...props}
                    initialTab={authorizedPage.endsWith('/stock') ? 'Báo cáo nguyên liệu' : undefined}
                  />
                )}
                {['stock/waste', 'history/waste'].includes(authorizedPage) && (
                  <WastePage {...props} go={go} />
                )}
                {current.id === 'stock' && authorizedPage !== 'stock/waste' && (
                  <StockPage {...props} go={go} route={authorizedPage} />
                )}
                {authorizedPage === 'more/production' && <ProductionPage {...props} go={go} />}
                {authorizedPage === 'more/reports-v25' && <ReportsV25 {...props} go={go} />}
                {current.id === 'more' &&
                  !['more/production', 'more/reports-v25'].includes(authorizedPage) && (
                    <More
                      key={active + authorizedPage}
                      {...props}
                      identity={config.data?.identity}
                      onLogout={logout}
                      go={go}
                      initialTab={
                        authorizedPage.endsWith('/account')
                          ? 'Tài khoản'
                          : authorizedPage.endsWith('/reports')
                            ? 'Báo cáo'
                            : authorizedPage.endsWith('/notifications')
                              ? 'Gửi thông báo'
                              : authorizedPage.endsWith('/settings')
                                ? 'Cấu hình'
                                : authorizedPage.endsWith('/data')
                                  ? 'Dữ liệu'
                                  : authorizedPage.endsWith('/security')
                                    ? 'Bảo mật'
                                    : undefined
                      }
                    />
                  )}
                {current.id === 'today' && <Today {...props} />}
                {current.id === 'history' && authorizedPage !== 'history/waste' && <History {...props} />}
                {current.id === 'profile' && (
                  <Profile
                    data={props.data}
                    save={save}
                    token={active}
                    identity={config.data?.identity}
                    flash={flash}
                    onLogout={logout}
                  />
                )}
              </div>
              {popup === 'generate' && (
                <Generate data={props.data} save={save} close={() => setPopup(undefined)} />
              )}
            </Suspense>
          )}
        </main>
      </div>
      <nav
        className="bottom-nav"
        aria-label="Điều hướng trên điện thoại"
        style={{ gridTemplateColumns: `repeat(${mobileNav.length},1fr)` }}
      >
        {mobileNav.map(({ id, label, icon: Icon }) => {
          const count = navBadges[id] ?? 0
          return (
            <a href={`#${id}`} aria-current={current.id === id ? 'page' : undefined} key={id}>
              <span className="nav-icon" aria-hidden="true">
                <Icon size={20} strokeWidth={1.75} />
              </span>
              {count > 0 && <span className="nav-badge">{count > 99 ? '99+' : count}</span>}
              <span>
                {!staff && id === 'shifts' ? 'Lịch & ca' : !staff && id === 'work' ? 'Checklist' : label}
              </span>
            </a>
          )
        })}
      </nav>
      {data && (
        <NotificationCenter
          open={popup === 'bell'}
          unread={unread}
          showSettings={!staff && Boolean(data.settings)}
          bellRef={bellRef}
          onOpenSettings={() => {
            go('more/notifications')
            setPopup(undefined)
          }}
          onClose={() => setPopup(undefined)}
          onMarkAllRead={() => void save('notifications/all', {}, 'PATCH')}
        >
          {(filter) => (
            <ReviewQueueContext.Provider value={reviewQueue}>
              <NotificationItems
                data={data}
                save={save}
                filter={filter}
                open={(notification) => {
                  if (!notification.read && !reviewQueue.contains(`notification-${notification.id}`))
                    void save(`notifications/${notification.id}`, {}, 'PATCH')
                  go(resolveNotificationRoute(data, notification))
                  setPopup(undefined)
                }}
              />
            </ReviewQueueContext.Provider>
          )}
        </NotificationCenter>
      )}
      {toastView}
    </div>
  )
}
const root = document.getElementById('root')
if (root)
  createRoot(root).render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>,
  )
const splash = document.querySelector('.app-splash')
if (splash) {
  window.setTimeout(() => {
    splash.classList.add('is-leaving')
    window.setTimeout(() => {
      splash.remove()
      root?.removeAttribute('inert')
    }, 200)
  }, 900)
}
if (import.meta.env.PROD) {
  window.addEventListener('vite:preloadError', (event) => {
    const last = Number(sessionStorage.getItem('cung-tea-chunk-reload') ?? '0')
    if (Date.now() - last > 15_000) {
      sessionStorage.setItem('cung-tea-chunk-reload', String(Date.now()))
      event.preventDefault()
      window.location.reload()
    }
  })
}
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  })
