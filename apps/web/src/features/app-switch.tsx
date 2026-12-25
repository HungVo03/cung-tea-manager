import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Coffee,
  ExternalLink,
  LayoutGrid,
  LogOut,
  RefreshCw,
  ShoppingBag,
  Store,
} from 'lucide-react'
import type { Workspace } from '../../../../packages/contracts/src/index'
import { roleLabels } from '../lib/client'
import {
  buildEmbeddedPosAdminUrl,
  canSendTokenToPosAdmin,
  isTrustedChildEvent,
  makeParentErrorMessage,
  makeParentLogoutMessage,
  makeParentTokenMessage,
  resolvePosAdminOrigin,
  shouldAttemptBridgeRefresh,
  type RefreshGuardState,
} from '../lib/app-switch'
import './app-switch.css'

const IFRAME_LOAD_TIMEOUT_MS = 12_000

function readConfiguredPosAdminOrigin(): string | undefined {
  return (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_POS_ADMIN_ORIGIN
}

export function AppSelectorPage({
  data,
  onSelectManager,
  onSelectPosAdmin,
  onLogout,
  toastView,
}: {
  data: Workspace
  onSelectManager: () => void
  onSelectPosAdmin: () => void
  onLogout: () => void
  toastView?: React.ReactNode
}) {
  const isOwner = data.me.role === 'OWNER'
  const roleName =
    data.roles.find((r) => r.code === data.me.role)?.name ?? roleLabels[data.me.role] ?? data.me.role

  return (
    <div className="app-switch-shell">
      <header className="app-switch-topbar">
        <div className="app-switch-brand">
          <span className="brand-icon" aria-hidden="true">
            {data.settings?.logoUrl ? (
              <img src={data.settings.logoUrl} alt="" className="store-logo" decoding="async" />
            ) : (
              <Coffee size={20} strokeWidth={1.75} />
            )}
          </span>
          <div className="app-switch-brand-text">
            <strong>{data.settings?.name ?? 'Cưng Tea'}</strong>
            <small>
              {data.me.name} · {roleName}
            </small>
          </div>
        </div>
        <div className="app-switch-actions">
          <button type="button" className="app-switch-link-btn is-ghost" onClick={onLogout}>
            <LogOut size={16} aria-hidden="true" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </header>

      <main className="app-switch-main">
        <div className="app-switch-intro">
          <p className="app-switch-eyebrow">
            <Store size={14} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 5 }} />
            Trang chủ ứng dụng
          </p>
          <h1>Chọn không gian làm việc</h1>
          <p>Chào {data.me.name}, chọn phân hệ bạn muốn sử dụng ngay bây giờ.</p>
        </div>

        <section className="app-switch-grid" aria-label="Danh sách phân hệ">
          <button type="button" className="app-switch-card" onClick={onSelectManager}>
            <span className="app-switch-card-icon" aria-hidden="true">
              <LayoutGrid size={24} strokeWidth={1.75} />
            </span>
            <div className="app-switch-card-body">
              <strong>Quản lý tài nguyên</strong>
              <span>Nhân sự, lịch ca, chấm công, checklist, kho nguyên liệu và báo cáo vận hành.</span>
            </div>
            <div className="app-switch-card-foot">
              <span>Mở phân hệ</span>
              <ArrowRight size={16} aria-hidden="true" />
            </div>
          </button>

          <button
            type="button"
            className="app-switch-card"
            onClick={isOwner ? onSelectPosAdmin : undefined}
            disabled={!isOwner}
            aria-disabled={!isOwner}
          >
            <span className="app-switch-card-icon is-pos" aria-hidden="true">
              <ShoppingBag size={24} strokeWidth={1.75} />
            </span>
            <div className="app-switch-card-body">
              <strong>Quản lý bán hàng</strong>
              <span>Đơn hàng, thực đơn, khuyến mãi, voucher, báo cáo doanh thu và quản trị POS.</span>
            </div>
            <div className="app-switch-card-foot">
              {isOwner ? (
                <>
                  <span>Mở quản trị POS</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </>
              ) : (
                <span className="app-switch-badge">Chỉ dành cho Chủ quán</span>
              )}
            </div>
          </button>
        </section>

        <div className="app-switch-footer-note">
          <span>Bạn có thể quay lại trang chọn này bất cứ lúc nào từ cả hai phân hệ.</span>
        </div>
      </main>
      {toastView}
    </div>
  )
}

export function PosAdminEmbedPage({
  data,
  token,
  onBack,
  onLogout,
  onRefreshSession,
  toastView,
}: {
  data: Workspace
  token: string
  onBack: () => void
  onLogout: () => void
  onRefreshSession: () => Promise<string | null>
  toastView?: React.ReactNode
}) {
  const posAdminOrigin = useMemo(
    () => resolvePosAdminOrigin(readConfiguredPosAdminOrigin()),
    [],
  )
  const iframeSrc = useMemo(() => buildEmbeddedPosAdminUrl(posAdminOrigin), [posAdminOrigin])
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [readyTick, setReadyTick] = useState(0)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [errorMessage, setErrorMessage] = useState('')
  const refreshGuardRef = useRef<RefreshGuardState>({ used: false, inFlight: false })
  const lastSentTokenRef = useRef<string | null>(null)
  const tokenRef = useRef(token)
  tokenRef.current = token
  const roleRef = useRef(data.me.role)
  roleRef.current = data.me.role
  const onBackRef = useRef(onBack)
  onBackRef.current = onBack
  const onRefreshRef = useRef(onRefreshSession)
  onRefreshRef.current = onRefreshSession

  const postToChild = useCallback(
    (message: ReturnType<typeof makeParentTokenMessage> | ReturnType<typeof makeParentErrorMessage> | ReturnType<typeof makeParentLogoutMessage>) => {
      const targetWindow = iframeRef.current?.contentWindow
      if (!targetWindow) return
      try {
        targetWindow.postMessage(message, posAdminOrigin)
      } catch {
        /* Frame may have detached during navigation/logout. */
      }
    },
    [posAdminOrigin],
  )

  const handleBack = useCallback(() => {
    lastSentTokenRef.current = null
    postToChild(makeParentLogoutMessage())
    onBackRef.current()
  }, [postToChild])

  const handleLogout = useCallback(() => {
    lastSentTokenRef.current = null
    postToChild(makeParentLogoutMessage())
    onLogout()
  }, [onLogout, postToChild])

  const handleRetry = useCallback(() => {
    refreshGuardRef.current = { used: false, inFlight: false }
    lastSentTokenRef.current = null
    setReadyTick(0)
    setErrorMessage('')
    setStatus('loading')
    setReloadKey((k) => k + 1)
  }, [])

  // Single place that sends token to child (once per token or explicit POS_READY handshake).
  useEffect(() => {
    if (readyTick === 0) return
    if (!canSendTokenToPosAdmin(data.me.role, token)) {
      lastSentTokenRef.current = null
      postToChild(makeParentErrorMessage('not_owner', 'Chỉ tài khoản Chủ quán mới truy cập được Quản lý bán hàng.'))
      setStatus('error')
      setErrorMessage('Chỉ tài khoản Chủ quán mới truy cập được Quản lý bán hàng.')
      return
    }
    if (lastSentTokenRef.current === token) return
    lastSentTokenRef.current = token
    postToChild(makeParentTokenMessage(token))
    setStatus('ready')
    setErrorMessage('')
  }, [data.me.role, postToChild, readyTick, token])

  // Notify child on unmount
  useEffect(() => {
    return () => {
      lastSentTokenRef.current = null
      postToChild(makeParentLogoutMessage())
    }
  }, [postToChild])

  // Strict message listener (exact origin + exact iframe.contentWindow)
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!isTrustedChildEvent(event, posAdminOrigin, iframeRef.current?.contentWindow)) return
      const msg = event.data

      if (msg.type === 'POS_READY') {
        lastSentTokenRef.current = null
        setReadyTick((t) => t + 1)
        return
      }

      if (msg.type === 'POS_NAVIGATE_HOME') {
        handleBack()
        return
      }

      if (msg.type === 'POS_AUTH_REQUIRED') {
        if (msg.reason === 'forbidden' || roleRef.current !== 'OWNER') {
          lastSentTokenRef.current = null
          postToChild(makeParentErrorMessage('not_owner', 'Tài khoản không có quyền truy cập Quản lý bán hàng.'))
          setStatus('error')
          setErrorMessage('Tài khoản không có quyền truy cập Quản lý bán hàng.')
          return
        }

        // Ignore duplicate auth-required messages while a refresh is already in flight.
        if (refreshGuardRef.current.inFlight) return

        const currentToken = tokenRef.current
        if (!shouldAttemptBridgeRefresh(refreshGuardRef.current, currentToken, msg.reason)) {
          lastSentTokenRef.current = null
          postToChild(makeParentErrorMessage('refresh_failed', 'Phiên đăng nhập đã hết hạn. Vui lòng thử lại hoặc đăng nhập lại.'))
          setStatus('error')
          setErrorMessage('Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Vui lòng thử lại hoặc đăng nhập lại.')
          return
        }

        refreshGuardRef.current = { used: true, inFlight: true }
        void onRefreshRef.current()
          .then((nextToken) => {
            refreshGuardRef.current = { used: true, inFlight: false }
            if (nextToken && nextToken !== currentToken && canSendTokenToPosAdmin(roleRef.current, nextToken)) {
              // Token state update triggers the single send effect above (no duplicate postMessage).
              setStatus('ready')
              setErrorMessage('')
              return
            }
            lastSentTokenRef.current = null
            postToChild(makeParentErrorMessage('refresh_failed', 'Không thể làm mới phiên đăng nhập. Vui lòng đăng nhập lại.'))
            setStatus('error')
            setErrorMessage('Không thể làm mới phiên đăng nhập. Vui lòng đăng nhập lại.')
          })
          .catch(() => {
            refreshGuardRef.current = { used: true, inFlight: false }
            lastSentTokenRef.current = null
            postToChild(makeParentErrorMessage('refresh_failed', 'Không thể làm mới phiên đăng nhập. Vui lòng đăng nhập lại.'))
            setStatus('error')
            setErrorMessage('Không thể làm mới phiên đăng nhập. Vui lòng đăng nhập lại.')
          })
      }
    }

    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [handleBack, posAdminOrigin, postToChild])

  // Handshake timeout when iframe fails to signal POS_READY
  useEffect(() => {
    if (status !== 'loading') return
    const timer = window.setTimeout(() => {
      setStatus('error')
      setErrorMessage('Không thể kết nối tới Quản lý bán hàng. Vui lòng kiểm tra mạng và thử lại.')
    }, IFRAME_LOAD_TIMEOUT_MS)
    return () => window.clearTimeout(timer)
  }, [status, reloadKey])

  return (
    <div className="pos-embed-shell">
      <header className="pos-embed-bar">
        <div className="pos-embed-bar-left">
          <button type="button" className="app-switch-link-btn" onClick={handleBack}>
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Quay lại</span>
          </button>
          <span className="pos-embed-title">Quản lý bán hàng</span>
        </div>
        <div className="app-switch-actions">
          <button
            type="button"
            className="app-switch-link-btn is-ghost"
            onClick={handleRetry}
            aria-label="Tải lại Quản lý bán hàng"
            title="Tải lại"
          >
            <RefreshCw size={15} aria-hidden="true" />
          </button>
          <button type="button" className="app-switch-link-btn is-ghost" onClick={handleLogout}>
            <LogOut size={15} aria-hidden="true" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </header>

      <div className="pos-embed-stage">
        {canSendTokenToPosAdmin(data.me.role, token) && (
          <iframe
            key={reloadKey}
            ref={iframeRef}
            className="pos-embed-frame"
            src={iframeSrc}
            title="Cưng Tea POS — Quản lý bán hàng"
            allow="clipboard-write"
            onError={() => {
              setStatus('error')
              setErrorMessage('Không tải được trang Quản lý bán hàng. Vui lòng thử lại.')
            }}
          />
        )}

        {status === 'loading' && (
          <div className="pos-embed-overlay" role="status" aria-live="polite">
            <div className="pos-embed-card">
              <div className="pos-embed-spinner" aria-hidden="true" />
              <h2>Đang mở Quản lý bán hàng…</h2>
              <p>Đang xác thực phiên Chủ quán an toàn.</p>
            </div>
          </div>
        )}

        {status === 'error' && (
          <div className="pos-embed-overlay" role="alert">
            <div className="pos-embed-card">
              <h2>Không thể mở Quản lý bán hàng</h2>
              <p>{errorMessage || 'Đã xảy ra lỗi khi kết nối.'}</p>
              <div className="pos-embed-card-actions">
                <button type="button" className="app-switch-link-btn" onClick={handleRetry}>
                  <RefreshCw size={15} aria-hidden="true" />
                  <span>Thử lại</span>
                </button>
                <a
                  className="app-switch-link-btn is-ghost"
                  href={posAdminOrigin}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink size={15} aria-hidden="true" />
                  <span>Mở POS Admin riêng</span>
                </a>
                <button type="button" className="app-switch-link-btn is-ghost" onClick={handleBack}>
                  <ArrowLeft size={15} aria-hidden="true" />
                  <span>Về trang chọn</span>
                </button>
                <button type="button" className="app-switch-link-btn is-ghost" onClick={handleLogout}>
                  <LogOut size={15} aria-hidden="true" />
                  <span>Đăng xuất</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      {toastView}
    </div>
  )
}
