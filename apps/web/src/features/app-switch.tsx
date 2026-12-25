import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Coffee,
  ExternalLink,
  Info,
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
      <header className="app-switch-hero">
        <svg
          className="app-switch-hero-watermark"
          viewBox="0 0 260 220"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M235 12C185 38 148 82 128 142M248 76C204 86 168 112 142 152M210 24C198 50 180 68 158 78M172 48C178 24 196 10 218 6M152 88C136 68 134 42 144 22M146 118C122 110 100 116 84 134M166 124C160 150 174 174 196 184M202 108C214 130 232 144 256 148M188 76C208 62 232 60 254 68"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M208 26C190 22 175 31 171 49C189 53 204 44 208 26ZM145 25C130 39 131 61 146 76C161 62 160 40 145 25ZM198 76C192 94 202 111 220 117C226 99 216 82 198 76ZM127 113C108 111 92 124 89 143C108 145 124 132 127 113ZM168 128C152 142 153 165 168 180C184 166 183 143 168 128Z"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
        </svg>

        <div className="app-switch-hero-inner">
          <div className="app-switch-topbar">
            <div className="app-switch-brand">
              <span className="app-switch-brand-icon" aria-hidden="true">
                {data.settings?.logoUrl ? (
                  <img src={data.settings.logoUrl} alt="" className="store-logo" decoding="async" />
                ) : (
                  <Coffee size={21} strokeWidth={1.9} />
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
              <button type="button" className="app-switch-logout-btn" onClick={onLogout}>
                <LogOut size={16} aria-hidden="true" />
                <span>Đăng xuất</span>
              </button>
            </div>
          </div>

          <div className="app-switch-intro">
            <p className="app-switch-eyebrow">
              <Store size={14} aria-hidden="true" />
              <span>Trang chủ ứng dụng</span>
            </p>
            <h1>Chọn không gian làm việc</h1>
            <p className="app-switch-subtitle">
              Chào {data.me.name}, chọn phân hệ bạn muốn sử dụng ngay bây giờ.
            </p>
          </div>
        </div>
      </header>

      <main className="app-switch-main">
        <section className="app-switch-grid" aria-label="Danh sách phân hệ">
          <button
            type="button"
            className="app-switch-card is-manager"
            onClick={onSelectManager}
          >
            <svg
              className="app-switch-card-watermark"
              viewBox="0 0 120 120"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M110 14C80 28 58 54 44 92M102 38C82 40 66 50 56 66M86 24C74 18 62 20 54 30M72 44C58 38 44 44 38 56M88 54C96 66 94 82 84 92"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <path
                d="M90 22C74 20 62 30 60 44C74 46 88 36 90 22ZM68 48C54 46 42 54 40 68C54 70 66 62 68 48ZM88 56C76 66 76 80 86 92C98 82 98 68 88 56Z"
                stroke="currentColor"
                strokeWidth="1.3"
                strokeLinejoin="round"
              />
            </svg>

            <span className="app-switch-card-icon" aria-hidden="true">
              <LayoutGrid size={22} strokeWidth={1.85} />
            </span>

            <div className="app-switch-card-body">
              <strong>Quản lý tài nguyên</strong>
              <p>Nhân sự, lịch ca, chấm công, checklist, kho nguyên liệu và báo cáo vận hành.</p>
            </div>

            <div className="app-switch-chips" aria-hidden="true">
              <span className="app-switch-chip">Nhân sự</span>
              <span className="app-switch-chip">Lịch ca</span>
              <span className="app-switch-chip">Kho nguyên liệu</span>
              <span className="app-switch-chip">Vận hành</span>
            </div>

            <span className="app-switch-card-cta">
              <span>Mở phân hệ</span>
              <ArrowRight size={17} aria-hidden="true" />
            </span>
          </button>

          <button
            type="button"
            className="app-switch-card is-pos"
            onClick={isOwner ? onSelectPosAdmin : undefined}
            disabled={!isOwner}
            aria-disabled={!isOwner}
          >
            <svg
              className="app-switch-card-watermark"
              viewBox="0 0 120 120"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M28 44H92L86 100H34L28 44Z"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinejoin="round"
              />
              <path
                d="M44 44V34C44 25.1634 51.1634 18 60 18C68.8366 18 76 25.1634 76 34V44"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              <path
                d="M46 62C46 69.732 52.268 76 60 76C67.732 76 74 69.732 74 62"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </svg>

            <span className="app-switch-card-icon is-pos" aria-hidden="true">
              <ShoppingBag size={22} strokeWidth={1.85} />
            </span>

            <div className="app-switch-card-body">
              <strong>Quản lý bán hàng</strong>
              <p>Đơn hàng, thực đơn, khuyến mãi, voucher, báo cáo doanh thu và quản trị POS.</p>
            </div>

            <div className="app-switch-chips is-pos" aria-hidden="true">
              <span className="app-switch-chip">Đơn hàng</span>
              <span className="app-switch-chip">Thực đơn</span>
              <span className="app-switch-chip">Voucher</span>
              <span className="app-switch-chip">POS</span>
            </div>

            {isOwner ? (
              <span className="app-switch-card-cta is-pos">
                <span>Mở quản trị POS</span>
                <ArrowRight size={17} aria-hidden="true" />
              </span>
            ) : (
              <span className="app-switch-card-cta is-disabled">
                <span>Chỉ dành cho Chủ quán</span>
              </span>
            )}
          </button>
        </section>

        <div className="app-switch-footer-note">
          <Info size={16} aria-hidden="true" />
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
              <div className="pos-embed-card-actions">
                <button type="button" className="app-switch-link-btn is-ghost" onClick={handleBack}>
                  <ArrowLeft size={15} aria-hidden="true" />
                  <span>Quay lại</span>
                </button>
              </div>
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
