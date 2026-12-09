import { useState, type ReactNode } from 'react'
import { ArrowRight, CheckCircle2, Coffee, LogOut } from 'lucide-react'
import { LucianSignInForm, SegmentedTabs } from '../components/lucian'
import { Button, Field, values } from '../components/ui'
import { api, sendPasswordReset } from '../lib/client'

export type DemoAccount = {
  name: string
  token: string
  email: string
  personName: string
  scope: string
}

export type PendingBoxState = {
  checked: boolean
  pendingId: string | null
  committed: boolean
  busy: boolean
  error?: string
}

type Config = { mode: 'demo' | 'production'; identity?: { apiKey: string } }

export function LoginPage({
  config,
  configError,
  infoError,
  infoErrorMessage,
  showPendingRecovery,
  pendingBox,
  onCheckPending,
  onClearPending,
  onRetryWorkspace,
  onRetryConfig,
  onLogin,
  onLogout,
  flash,
  accounts,
  toastView,
}: {
  config?: Config
  configError: boolean
  infoError: boolean
  infoErrorMessage?: string
  showPendingRecovery: boolean
  pendingBox: PendingBoxState
  onCheckPending: () => void
  onClearPending: () => void
  onRetryWorkspace: () => void
  onRetryConfig: () => void
  onLogin: (token: string, refreshToken?: string) => void
  onLogout: () => void
  flash: (message: string, error?: boolean) => void
  accounts: readonly DemoAccount[]
  toastView: ReactNode
}) {
  const [demoTab, setDemoTab] = useState<'Chọn vai trò' | 'Email mẫu'>('Chọn vai trò')
  const [selectedEmail, setSelectedEmail] = useState(accounts[0]?.email ?? 'owner@cungtea.example')
  const [signing, setSigning] = useState(false)
  const [loginError, setLoginError] = useState('')
  const [resetMode, setResetMode] = useState(false)
  const [registerMode, setRegisterMode] = useState(false)
  const [heroSrc, setHeroSrc] = useState('/login-hero.webp')

  const heading = showPendingRecovery
    ? 'Tạm dừng để đối soát'
    : resetMode
      ? 'Đặt lại mật khẩu'
      : registerMode
        ? 'Đăng ký tài khoản'
        : 'Đăng nhập'

  const bannerError =
    loginError || (infoError ? infoErrorMessage : '') || (configError ? 'Không thể kết nối máy chủ.' : '')

  return (
    <main className="login-shell">
      <div className="login-frame">
        <aside className="login-hero">
          <img
            src={heroSrc}
            alt="Quầy pha chế Cưng Tea với trà sữa trân châu đường đen và matcha latte"
            className="login-hero-img"
            onError={() => {
              if (heroSrc !== '/tea-banner.webp') setHeroSrc('/tea-banner.webp')
            }}
          />
          <div className="login-hero-scrim" aria-hidden="true" />
          <div className="login-hero-content">
            <div className="login-hero-brand">
              <span className="brand-icon">
                <Coffee size={20} strokeWidth={1.75} />
              </span>
              <div>
                <strong>Cưng Tea</strong>
                <small>Quản lý cửa hàng</small>
              </div>
            </div>
            <div className="login-hero-copy">
              <p className="login-eyebrow">
                <span className="live-dot" aria-hidden="true" />
                Vận hành theo ca · v2.0
              </p>
              <h2>Vận hành quán trà sữa gọn nhẹ mỗi ca làm</h2>
              <p>Chấm công, checklist vệ sinh, báo cáo nguyên liệu và tiền lương trên một bảng điều phối.</p>
            </div>
          </div>
        </aside>

        <section className="login-card">
          <header className="login-card-head">
            <h1>{heading}</h1>
            <p className="muted">
              {showPendingRecovery
                ? 'Kiểm tra trạng thái ghi Google Sheets trước khi tiếp tục.'
                : resetMode
                  ? 'Nhập email tài khoản để nhận liên kết đặt lại mật khẩu.'
                  : config?.mode === 'demo'
                    ? 'Chọn vai trò mẫu hoặc đăng nhập bằng email thử nghiệm.'
                    : 'Đăng nhập bằng tài khoản cửa hàng của bạn.'}
            </p>
          </header>

          {bannerError &&
          !showPendingRecovery &&
          (infoError || configError || (config?.mode !== 'demo' && !config?.identity)) ? (
            <div className="stack" role="alert">
              <p className="error-copy">{bannerError}</p>
              {(infoError || configError) && (
                <div className="actions">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={configError ? onRetryConfig : onRetryWorkspace}
                  >
                    Thử lại
                  </Button>
                </div>
              )}
            </div>
          ) : null}

          {showPendingRecovery ? (
            <div className="stack">
              {bannerError && (
                <p className="error-copy" role="alert">
                  {bannerError}
                </p>
              )}
              <div className="actions">
                <Button onClick={onRetryWorkspace} disabled={pendingBox.busy}>
                  Thử tải lại
                </Button>
                <Button variant="secondary" onClick={onCheckPending} disabled={pendingBox.busy}>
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
                    <Button variant="danger" onClick={onClearPending} disabled={pendingBox.busy}>
                      Giải phóng khóa đối soát
                    </Button>
                  </div>
                ))}
              {pendingBox.error && (
                <p className="error-copy" role="alert">
                  {pendingBox.error}
                </p>
              )}
              <Button variant="ghost" onClick={onLogout}>
                <LogOut size={16} /> Đăng xuất
              </Button>
            </div>
          ) : config?.mode === 'demo' ? (
            <div className="login-demo-box">
              <SegmentedTabs
                tabs={['Chọn vai trò', 'Email mẫu']}
                current={demoTab}
                ariaLabel="Phương thức đăng nhập demo"
                onChange={(next) => {
                  setDemoTab(next as 'Chọn vai trò' | 'Email mẫu')
                  setLoginError('')
                }}
              />
              {demoTab === 'Chọn vai trò' ? (
                <div className="role-card-list">
                  {accounts.map((a) => (
                    <button
                      type="button"
                      key={a.token}
                      className="role-card"
                      aria-label={a.name}
                      onClick={() => {
                        setLoginError('')
                        onLogin(a.token)
                      }}
                    >
                      <div className="role-card-main">
                        <div className="role-card-title">
                          <strong>{a.name}</strong>
                          <span className="role-card-person">{a.personName}</span>
                        </div>
                        <small className="role-card-scope">{a.scope}</small>
                        <small className="role-card-email">{a.email}</small>
                      </div>
                      <ArrowRight size={17} className="role-card-arrow" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              ) : (
                <div className="login-email-demo">
                  <div className="chip-row">
                    {accounts.map((a) => (
                      <button
                        type="button"
                        key={a.token}
                        className={`filter-chip ${selectedEmail === a.email ? 'active' : ''}`}
                        onClick={() => {
                          setSelectedEmail(a.email)
                          setLoginError('')
                        }}
                      >
                        {a.name}
                      </button>
                    ))}
                  </div>
                  <LucianSignInForm
                    busy={signing}
                    error={loginError}
                    emailDefault={selectedEmail}
                    onSubmit={(email) => {
                      const match = accounts.find((a) => a.email.toLowerCase() === email.toLowerCase())
                      if (!match) {
                        setLoginError('Email không thuộc tài khoản mẫu demo.')
                        return
                      }
                      setLoginError('')
                      onLogin(match.token)
                    }}
                    footer={
                      <p className="login-footnote">
                        <CheckCircle2 size={14} aria-hidden="true" /> Chế độ demo: nhập bất kỳ mật khẩu để vào
                        đúng vai trò.
                      </p>
                    }
                  />
                </div>
              )}
            </div>
          ) : config?.identity ? (
            resetMode ? (
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault()
                  const v = values(e)
                  setSigning(true)
                  setLoginError('')
                  void sendPasswordReset(config.identity?.apiKey ?? '', String(v.email))
                    .then(() => {
                      flash('Đã gửi liên kết đặt lại mật khẩu nếu email tồn tại.')
                      setResetMode(false)
                    })
                    .catch((err) => setLoginError((err as Error).message))
                    .finally(() => setSigning(false))
                }}
              >
                {(loginError || (infoError && infoErrorMessage)) && (
                  <p className="error-copy" role="alert">
                    {loginError || infoErrorMessage}
                  </p>
                )}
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
            ) : registerMode ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (signing) return
                  const body = values(e)
                  setSigning(true)
                  setLoginError('')
                  void api('account-registration', undefined, { method: 'POST', body })
                    .then(() => {
                      flash('Đã gửi đăng ký. Bạn có thể đăng nhập sau khi quản lý duyệt.')
                      setRegisterMode(false)
                    })
                    .catch((err: Error) => setLoginError(err.message))
                    .finally(() => setSigning(false))
                }}
              >
                {loginError && (
                  <p className="error-copy" role="alert">
                    {loginError}
                  </p>
                )}
                <Field label="Họ và tên">
                  <input name="name" autoComplete="name" maxLength={150} required />
                </Field>
                <Field label="Email">
                  <input type="email" name="email" autoComplete="email" maxLength={254} required />
                </Field>
                <Field label="Mật khẩu">
                  <input
                    type="password"
                    name="password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={128}
                    required
                  />
                </Field>
                <p className="dialog-hint">Quản lý sẽ duyệt tài khoản trước khi bạn đăng nhập.</p>
                <div className="actions">
                  <Button type="submit" disabled={signing}>
                    {signing ? 'Đang gửi…' : 'Gửi đăng ký'}
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={signing}
                    onClick={() => {
                      setRegisterMode(false)
                      setLoginError('')
                    }}
                  >
                    Quay lại đăng nhập
                  </Button>
                </div>
              </form>
            ) : (
              <LucianSignInForm
                busy={signing}
                error={loginError || (infoError ? infoErrorMessage : '')}
                onSubmit={(email, password) => {
                  setSigning(true)
                  setLoginError('')
                  void api<{ idToken: string; refreshToken: string }>('account-login', undefined, {
                    method: 'POST',
                    body: { email, password },
                  })
                    .then((r) => {
                      if (r.idToken) onLogin(r.idToken, r.refreshToken)
                    })
                    .catch((err) => setLoginError((err as Error).message))
                    .finally(() => setSigning(false))
                }}
                footer={
                  <div className="login-form-footer">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setResetMode(true)
                        setLoginError('')
                      }}
                    >
                      Quên mật khẩu?
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setRegisterMode(true)
                        setLoginError('')
                      }}
                    >
                      Tự đăng ký
                    </Button>
                  </div>
                }
              />
            )
          ) : (
            <Button onClick={onRetryConfig}>Thử lại</Button>
          )}
        </section>
      </div>
      {toastView}
    </main>
  )
}
