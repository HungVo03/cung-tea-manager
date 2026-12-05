import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowRight,
  Bell,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Coffee,
  Ellipsis,
  LayoutDashboard,
  LogOut,
  Store,
  UserRound,
  Users,
} from 'lucide-react'
import '@fontsource/be-vietnam-pro/vietnamese-400.css'
import '@fontsource/be-vietnam-pro/vietnamese-500.css'
import '@fontsource/be-vietnam-pro/vietnamese-600.css'
import '@fontsource/be-vietnam-pro/vietnamese-700.css'
import '@fontsource/be-vietnam-pro/latin-400.css'
import '@fontsource/be-vietnam-pro/latin-500.css'
import '@fontsource/be-vietnam-pro/latin-600.css'
import '@fontsource/be-vietnam-pro/latin-700.css'
import type { Workspace } from '../../../packages/contracts/src/index'
import { Button, Dialog, Empty, Field, values } from './components/ui'
import {
  ApiError,
  api,
  can,
  date,
  firebaseAuth,
  initials,
  randomId,
  refreshFirebaseToken,
  roleLabels,
  sendPasswordReset,
  setUnauthorizedHandler,
  time,
} from './lib/client'
import type { PushConfig } from './lib/push'
import type { Save } from './features/operations'
import { LucianToast } from './components/lucian'
import './components/lucian-tokens.css'
import './components/lucian-416.css'
import './components/lucian-433.css'
import './components/lucian-435.css'
import './components/lucian-014.css'
import './style.css'
const DashboardPage = lazy(() => import('./features/dashboard').then((x) => ({ default: x.DashboardPage })))
const Employees = lazy(() => import('./features/operations').then((x) => ({ default: x.Employees })))
const Shifts = lazy(() => import('./features/operations').then((x) => ({ default: x.Shifts })))
const Today = lazy(() => import('./features/operations').then((x) => ({ default: x.Today })))
const History = lazy(() => import('./features/operations').then((x) => ({ default: x.History })))
const Generate = lazy(() => import('./features/operations').then((x) => ({ default: x.Generate })))
const Work = lazy(() => import('./features/admin').then((x) => ({ default: x.Work })))
const More = lazy(() => import('./features/admin').then((x) => ({ default: x.More })))
const Profile = lazy(() => import('./features/admin').then((x) => ({ default: x.Profile })))
const adminNav = [
  { id: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
  { id: 'employees', label: 'Nhân viên', icon: Users },
  { id: 'shifts', label: 'Ca làm', icon: CalendarDays },
  { id: 'work', label: 'Công việc', icon: ClipboardList },
  { id: 'more', label: 'Thêm', icon: Ellipsis },
]
const staffNav = [
  { id: 'today', label: 'Hôm nay', icon: LayoutDashboard },
  { id: 'shifts', label: 'Ca làm', icon: CalendarDays },
  { id: 'history', label: 'Lịch sử', icon: ClipboardList },
  { id: 'profile', label: 'Cá nhân', icon: UserRound },
]
const accounts = [
  { name: 'Chủ quán', token: 'demo-owner' },
  { name: 'Quản lý', token: 'demo-manager' },
  { name: 'Nhân viên', token: 'demo-employee-1' },
]
type Config = { mode: 'demo' | 'production'; identity?: { apiKey: string; push?: PushConfig } }
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 20000, refetchOnWindowFocus: true } },
})
function Loading() {
  return (
    <div className="skeleton-layout" role="status" aria-busy="true" aria-label="Đang tải dữ liệu">
      <div />
      <div />
      <div />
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
  const [toast, setToast] = useState<{ message: string; error: boolean; id: number }>()
  const [signing, setSigning] = useState(false)
  const [loginError, setLoginError] = useState('')
  const [resetMode, setResetMode] = useState(false)
  const [online, setOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true))
  const [pendingBox, setPendingBox] = useState<{
    checked: boolean
    pendingId: string | null
    committed: boolean
    busy: boolean
    error?: string
  }>({ checked: false, pendingId: null, committed: false, busy: false })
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
  useEffect(() => {
    setUnauthorizedHandler(() => refreshSessionRef.current())
    return () => setUnauthorizedHandler(null)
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
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  })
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
    if (!toast) return
    const id = window.setTimeout(() => setToast(undefined), 4500)
    return () => clearTimeout(id)
  }, [toast])
  const flash = (message: string, error = false) => setToast({ message, error, id: Date.now() })
  const go = (target: string) => {
    location.hash = target
    setPage(target)
    window.scrollTo(0, 0)
  }
  const login = (token: string, refreshToken?: string) => {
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
    go(token === 'demo-employee-1' ? 'today' : 'overview')
    setLoginError('')
    setResetMode(false)
    setPendingBox({ checked: false, pendingId: null, committed: false, busy: false })
  }
  const logout = () => {
    sessionStorage.setItem('cung-tea-session', '')
    sessionStorage.removeItem('cung-tea-refresh')
    localStorage.removeItem('cung-tea-session')
    localStorage.removeItem('cung-tea-refresh')
    setSession('')
    setPopup(undefined)
    setResetMode(false)
    setPendingBox({ checked: false, pendingId: null, committed: false, busy: false })
    qc.removeQueries({ queryKey: ['workspace'] })
    go('')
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
      flash(
        path === 'demo-reset'
          ? 'Đã khôi phục dữ liệu mẫu.'
          : method === 'DELETE'
            ? 'Đã xóa thành công.'
            : 'Đã lưu thay đổi.',
      )
      return true
    } catch (error) {
      flash((error as Error).message, true)
      return false
    }
  }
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
      <main className="login">
        <div className="login-panel panel">
          <div className="brand">
            <span className="brand-icon">
              <Coffee size={22} />
            </span>
            <div>
              <strong>Cưng Tea</strong>
              <small>Quản lý cửa hàng</small>
            </div>
          </div>
          <h1>
            {showPendingRecovery ? 'Tạm dừng để đối soát' : resetMode ? 'Đặt lại mật khẩu' : 'Đăng nhập'}
          </h1>
          {(config.isError || info.isError || loginError) && (
            <p className="error-copy" role="alert">
              {loginError || info.error?.message || 'Không thể kết nối máy chủ.'}
            </p>
          )}
          {showPendingRecovery ? (
            <div className="stack">
              <div className="actions">
                <Button onClick={() => void info.refetch()} disabled={pendingBox.busy}>
                  Thử tải lại
                </Button>
                <Button variant="secondary" onClick={() => void checkPending()} disabled={pendingBox.busy}>
                  Kiểm tra khóa đối soát
                </Button>
              </div>
              {pendingBox.checked &&
                (!pendingBox.pendingId ? (
                  <p className="muted">Không có khóa đối soát đang chờ.</p>
                ) : pendingBox.committed ? (
                  <p className="muted">
                    Giao dịch {pendingBox.pendingId} đã ghi lên Google Sheets. Hãy bấm Thử tải lại.
                  </p>
                ) : (
                  <div className="stack">
                    <p className="muted">
                      Khóa đang chờ: <strong>{pendingBox.pendingId}</strong>. Kiểm tra Google Sheets và sao
                      lưu dữ liệu trước khi giải phóng.
                    </p>
                    <Button variant="danger" onClick={() => void clearPending()} disabled={pendingBox.busy}>
                      Giải phóng khóa đối soát
                    </Button>
                  </div>
                ))}
              {pendingBox.error && (
                <p className="error-copy" role="alert">
                  {pendingBox.error}
                </p>
              )}
              <Button variant="ghost" onClick={logout}>
                <LogOut size={16} /> Đăng xuất
              </Button>
            </div>
          ) : config.data?.mode === 'demo' ? (
            <>
              <p className="muted">Chọn tài khoản mẫu để trải nghiệm cửa hàng.</p>
              <div className="login-options">
                {accounts.map((a) => (
                  <Button
                    key={a.token}
                    variant="secondary"
                    onClick={() => {
                      login(a.token)
                      void info.refetch()
                    }}
                  >
                    {a.name}
                    <ArrowRight size={17} />
                  </Button>
                ))}
              </div>
            </>
          ) : config.data?.identity ? (
            resetMode ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const v = values(e)
                  setSigning(true)
                  setLoginError('')
                  void sendPasswordReset(config.data?.identity?.apiKey ?? '', String(v.email))
                    .then(() => {
                      flash('Đã gửi liên kết đặt lại mật khẩu nếu email tồn tại.')
                      setResetMode(false)
                    })
                    .catch((err) => setLoginError((err as Error).message))
                    .finally(() => setSigning(false))
                }}
              >
                <Field label="Email">
                  <input type="email" name="email" required autoComplete="username" />
                </Field>
                <div className="actions">
                  <Button type="submit" disabled={signing}>
                    {signing ? 'Đang gửi…' : 'Gửi email đặt lại mật khẩu'}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setResetMode(false)
                      setLoginError('')
                    }}
                  >
                    Quay lại đăng nhập
                  </Button>
                </div>
              </form>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const v = values(e)
                  setSigning(true)
                  void firebaseAuth(config.data?.identity?.apiKey ?? '', 'signInWithPassword', {
                    email: v.email,
                    password: v.password,
                    returnSecureToken: true,
                  })
                    .then((r) => {
                      if (r.idToken) login(r.idToken, r.refreshToken)
                    })
                    .catch((err) => setLoginError((err as Error).message))
                    .finally(() => setSigning(false))
                }}
              >
                <Field label="Email">
                  <input type="email" name="email" required autoComplete="username" />
                </Field>
                <Field label="Mật khẩu">
                  <input type="password" name="password" required autoComplete="current-password" />
                </Field>
                <div className="actions">
                  <Button type="submit" disabled={signing}>
                    {signing ? 'Đang đăng nhập…' : 'Đăng nhập'}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setResetMode(true)
                      setLoginError('')
                    }}
                  >
                    Quên mật khẩu?
                  </Button>
                </div>
              </form>
            )
          ) : (
            <Button onClick={() => void config.refetch()}>Thử lại</Button>
          )}
        </div>
        {toastView}
      </main>
    )
  }
  const data = info.data
  const staff =
    data?.me.role === 'EMPLOYEE' ||
    (data?.me.role !== 'OWNER' &&
      data?.me.role !== 'MANAGER' &&
      !data?.permissions.some((p) => !p.key.includes('.') && p.enabled))
  const visibleAdminNav = data
    ? adminNav.filter((item) => {
        if (item.id === 'overview') return can(data, 'reports')
        if (item.id === 'employees') return can(data, 'employees')
        if (item.id === 'work') return can(data, 'work')
        return true
      })
    : adminNav
  const nav = staff ? staffNav : visibleAdminNav
  const current = nav.find((x) => x.id === page.split('/')[0]) ?? nav[0]
  const description: Record<string, string> = {
    overview: 'Tình hình vận hành cửa hàng',
    employees: 'Quản lý đội ngũ và tài khoản',
    shifts: 'Lịch làm, đăng ký ca và giờ công',
    work: 'Checklist vệ sinh và tình trạng nguyên liệu',
    more: 'Báo cáo và cấu hình cửa hàng',
    today: 'Ca làm và công việc trong ngày',
    history: 'Theo dõi lịch sử công việc của bạn',
    profile: 'Hồ sơ và cài đặt tài khoản',
  }
  const props = data ? { data, save, token: active, flash } : undefined
  const unread = data?.notifications.filter((x) => !x.read).length ?? 0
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
              (c) => c.active && c.id === item.checklistId && c.templateId === activeTodayShift.templateId,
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
      }
  return (
    <div className="shell">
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
              <img src={data.settings.logoUrl} alt="" className="store-logo" />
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
                <Icon size={18} strokeWidth={1.75} />
                <span>{label}</span>
                {count > 0 ? (
                  <span className="side-nav-badge">{count > 99 ? '99+' : count}</span>
                ) : (
                  current.id === id && <ChevronRight size={15} className="nav-chevron" />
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
          <button type="button" className="sidebar-profile" onClick={() => setPopup('account')}>
            <span className="avatar">{initials(data?.me.name ?? 'Cưng Tea')}</span>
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
          <div className="offline-banner" role="status">
            Đang mất kết nối mạng — dữ liệu chưa đồng bộ.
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
            <span className="brand-icon">
              <Coffee size={18} />
            </span>
            <strong>Cưng Tea</strong>
          </a>
          <div className="header-actions">
            {data?.mode === 'demo' && (
              <button type="button" className="demo-pill" onClick={() => setPopup('account')}>
                <i /> Demo <ChevronDown size={13} />
              </button>
            )}
            <button
              type="button"
              className="icon-button notify-button"
              aria-label={`Thông báo${unread ? ` (${unread} chưa đọc)` : ''}`}
              onClick={() => setPopup('bell')}
            >
              <Bell size={18} strokeWidth={1.75} />
              {unread > 0 && <span className="notify-badge">{unread > 9 ? '9+' : unread}</span>}
            </button>
            <button
              type="button"
              className="avatar header-avatar"
              aria-label="Tài khoản và vai trò"
              onClick={() => setPopup('account')}
            >
              {initials(data?.me.name ?? 'Cưng Tea')}
            </button>
          </div>
        </header>
        <main className="main" id="main">
          <div className="page-heading">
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
          {!props ? (
            <Loading />
          ) : (
            <Suspense fallback={<Loading />}>
              <div className="view-stage" key={current.id}>
                {current.id === 'overview' && (
                  <DashboardPage
                    data={props.data}
                    token={active}
                    go={go}
                    generate={() => setPopup('generate')}
                  />
                )}
                {current.id === 'employees' && <Employees {...props} />}
                {current.id === 'shifts' && (
                  <Shifts
                    key={active + page}
                    {...props}
                    initialTab={
                      page.endsWith('/payroll')
                        ? staff
                          ? 'Thu nhập'
                          : 'Tiền lương'
                        : page.endsWith('/requests')
                          ? 'Yêu cầu điều chỉnh'
                          : page.endsWith('/mine')
                            ? staff
                              ? 'Lịch của tôi'
                              : 'Ca của tôi'
                            : undefined
                    }
                  />
                )}
                {current.id === 'work' && (
                  <Work
                    key={page}
                    {...props}
                    initialTab={page.endsWith('/stock') ? 'Báo cáo nguyên liệu' : undefined}
                  />
                )}
                {current.id === 'more' && (
                  <More {...props} identity={config.data?.identity} onLogout={logout} />
                )}
                {current.id === 'today' && <Today {...props} />}
                {current.id === 'history' && <History {...props} />}
                {current.id === 'profile' && (
                  <Profile
                    data={props.data}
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
        style={{ gridTemplateColumns: `repeat(${nav.length},1fr)` }}
      >
        {nav.map(({ id, label, icon: Icon }) => {
          const count = navBadges[id] ?? 0
          return (
            <a href={`#${id}`} aria-current={current.id === id ? 'page' : undefined} key={id}>
              <Icon size={20} strokeWidth={1.75} />
              {count > 0 && <span className="nav-badge">{count > 99 ? '99+' : count}</span>}
              <span>{label}</span>
            </a>
          )
        })}
      </nav>
      {popup === 'account' && data && (
        <Dialog title="Tài khoản" onClose={() => setPopup(undefined)}>
          <div className="profile-head">
            <span className="avatar">{initials(data.me.name)}</span>
            <div>
              <strong>{data.me.name}</strong>
              <small>
                {data.roles.find((r) => r.code === data.me.role)?.name ??
                  roleLabels[data.me.role] ??
                  data.me.role}
              </small>
            </div>
          </div>
          {data.mode === 'demo' && (
            <div className="login-options">
              <h3>Đổi vai trò demo</h3>
              {accounts.map((a) => (
                <Button
                  variant={active === a.token ? 'primary' : 'secondary'}
                  key={a.token}
                  onClick={() => login(a.token)}
                >
                  {a.name}
                  {active === a.token ? <Check size={17} /> : <ArrowRight size={17} />}
                </Button>
              ))}
            </div>
          )}
          <Button variant="ghost" onClick={logout}>
            <LogOut size={16} /> Đăng xuất
          </Button>
        </Dialog>
      )}
      {popup === 'bell' && data && (
        <Dialog title="Thông báo" onClose={() => setPopup(undefined)}>
          {unread > 0 && (
            <Button variant="secondary" onClick={() => void save('notifications/all', {}, 'PATCH')}>
              Đánh dấu tất cả đã đọc
            </Button>
          )}
          <div className="list notification-list">
            {data.notifications.length ? (
              data.notifications.map((n) => (
                <button
                  type="button"
                  className={`notification ${!n.read ? 'unread' : ''}`}
                  key={n.id}
                  onClick={() => {
                    if (!n.read) void save(`notifications/${n.id}`, {}, 'PATCH')
                    go(
                      staff && n.page === 'work'
                        ? 'today'
                        : !staff && n.page === 'today'
                          ? 'shifts/mine'
                          : n.page,
                    )
                    setPopup(undefined)
                  }}
                >
                  <strong>{n.title}</strong>
                  <span>{n.body}</span>
                  <small>
                    {date(n.createdAt)} · {time(n.createdAt)}
                  </small>
                </button>
              ))
            ) : (
              <Empty>Chưa có thông báo.</Empty>
            )}
          </div>
        </Dialog>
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
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  })
