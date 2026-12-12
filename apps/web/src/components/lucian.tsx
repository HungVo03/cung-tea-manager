// Lucian UX/UI Prompt #074, #408, #416, #433, #435, #014, #403, #439, #072 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/
import {
  useEffect,
  useLayoutEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { Bell, CalendarDays, Check, LogOut, Settings2, UserRound, Volume2, VolumeX, X } from 'lucide-react'
import { clsx } from 'clsx'
import { useBrandSoundSetting } from './brand-sound-card'

export function SegmentedTabs({
  tabs,
  current,
  onChange,
  compact = false,
  useTabRole = false,
  ariaLabel = 'Chọn nội dung',
}: {
  tabs: string[]
  current: string
  onChange: (value: string) => void
  compact?: boolean
  useTabRole?: boolean
  ariaLabel?: string
}) {
  const tlRef = useRef<HTMLDivElement & HTMLFieldSetElement>(null)
  const thRef = useRef<HTMLSpanElement>(null)
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([])
  const prevIndex = useRef<number>(Math.max(0, tabs.indexOf(current)))

  const curIndex = Math.max(0, tabs.indexOf(current))

  useEffect(() => {
    const tl = tlRef.current
    const th = thRef.current
    const btn = btnRefs.current[curIndex]
    if (!tl || !th || !btn) return

    const updateThumb = (animate: boolean, dir: number) => {
      const total = tl.clientWidth
      const left = btn.offsetLeft
      const right = total - left - btn.offsetWidth
      if (!animate) th.style.transition = 'none'
      th.style.setProperty('--tl', dir > 0 ? '.62s' : '.38s')
      th.style.setProperty('--tr', dir > 0 ? '.38s' : '.62s')
      th.style.setProperty('--l', `${left}px`)
      th.style.setProperty('--r', `${right}px`)
      if (!animate) {
        void th.offsetWidth
        th.style.transition = ''
      }
    }

    const dir = curIndex >= prevIndex.current ? 1 : -1
    const animate = prevIndex.current !== curIndex
    updateThumb(animate, dir)
    prevIndex.current = curIndex

    const targetLeft = Math.max(0, btn.offsetLeft - (tl.clientWidth - btn.offsetWidth) / 2)
    tl.scrollTo?.({ left: targetLeft, behavior: animate ? 'smooth' : 'auto' })

    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => updateThumb(false, 1)) : undefined
    observer?.observe(tl)
    return () => observer?.disconnect()
  }, [curIndex, tabs])

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const n = tabs.length
    if (!n) return
    const to =
      e.key === 'ArrowRight'
        ? curIndex + 1
        : e.key === 'ArrowLeft'
          ? curIndex - 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? n - 1
              : null
    if (to === null) return
    e.preventDefault()
    const nextIdx = (to + n) % n
    onChange(tabs[nextIdx])
    btnRefs.current[nextIdx]?.focus({ preventScroll: true })
  }

  const tabButtons = (
    <>
      <span ref={thRef} className="u416-th" aria-hidden="true" />
      {tabs.map((tab, i) => {
        const active = current === tab
        return useTabRole ? (
          <button
            key={tab}
            ref={(el) => {
              btnRefs.current[i] = el
            }}
            type="button"
            className="u416-tab"
            role="tab"
            aria-selected={active}
            onKeyDown={handleKeyDown}
            onClick={() => onChange(tab)}
          >
            {tab}
          </button>
        ) : (
          <button
            key={tab}
            ref={(el) => {
              btnRefs.current[i] = el
            }}
            type="button"
            className="u416-tab"
            aria-pressed={active}
            onKeyDown={handleKeyDown}
            onClick={() => onChange(tab)}
          >
            {tab}
          </button>
        )
      })}
    </>
  )

  return (
    <div className={clsx('ux u416', compact && 'u416-compact')}>
      {useTabRole ? (
        <div ref={tlRef} className="u416-tl" role="tablist" aria-label={ariaLabel}>
          {tabButtons}
        </div>
      ) : (
        <fieldset ref={tlRef} className="u416-tl" style={{ border: 0, margin: 0 }} aria-label={ariaLabel}>
          {tabButtons}
        </fieldset>
      )}
    </div>
  )
}

export function SwitchControl({
  label,
  name,
  value,
  defaultChecked,
  checked,
  disabled,
  onChange,
}: {
  label: ReactNode
  name?: string
  value?: string
  defaultChecked?: boolean
  checked?: boolean
  disabled?: boolean
  onChange?: (checked: boolean) => void
}) {
  const [press, setPress] = useState(false)
  const [internalChecked, setInternalChecked] = useState(checked ?? defaultChecked ?? false)
  const isChecked = checked ?? internalChecked
  return (
    <label
      className={clsx('ux u433-row u433-sw-row', press && 'is-press')}
      onPointerDown={(e) => {
        if (e.button === 0 && !disabled) setPress(true)
      }}
      onPointerUp={() => setPress(false)}
      onPointerLeave={() => setPress(false)}
      onPointerCancel={() => setPress(false)}
    >
      <span>{label}</span>
      <input
        className="u433-in u433-in-hit"
        type="checkbox"
        role="switch"
        aria-checked={isChecked}
        name={name}
        value={value}
        defaultChecked={defaultChecked}
        checked={checked}
        disabled={disabled}
        onChange={(e) => {
          setInternalChecked(e.target.checked)
          onChange?.(e.target.checked)
        }}
        onKeyDown={(e) => {
          if (e.key === ' ' && !disabled) setPress(true)
        }}
        onKeyUp={() => setPress(false)}
      />
      <span className="u433-sw" aria-hidden="true" />
    </label>
  )
}

export function LucianToast({
  toast,
  onDismiss,
}: {
  toast?: { title?: string; message: string; error: boolean; id: number }
  onDismiss: () => void
}) {
  const cardRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ active: boolean; x0: number; dx: number; last: Array<[number, number]> }>({
    active: false,
    x0: 0,
    dx: 0,
    last: [],
  })

  useEffect(() => {
    if (!toast) return
    const el = cardRef.current
    if (el) {
      el.style.setProperty('--x', '0px')
      el.style.opacity = ''
      el.classList.remove('is-drag')
    }
  }, [toast])

  if (!toast) return null

  return (
    <div className="ux u435-viewport">
      <div
        ref={cardRef}
        key={toast.id}
        className={clsx('u435-t', toast.error && 'is-error')}
        role={toast.error ? 'alert' : 'status'}
        onPointerDown={(e) => {
          if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return
          dragRef.current = {
            active: true,
            x0: e.clientX,
            dx: 0,
            last: [[e.clientX, e.timeStamp]],
          }
          cardRef.current?.classList.add('is-drag')
          try {
            cardRef.current?.setPointerCapture(e.pointerId)
          } catch {
            /* ignore unsupported pointer capture */
          }
        }}
        onPointerMove={(e) => {
          const d = dragRef.current
          const el = cardRef.current
          if (!d.active || !el) return
          d.dx = e.clientX - d.x0
          d.last.push([e.clientX, e.timeStamp])
          if (d.last.length > 5) d.last.shift()
          el.style.setProperty('--x', `${d.dx.toFixed(1)}px`)
          el.style.opacity = String(Math.max(0.35, 1 - Math.abs(d.dx) / 280))
        }}
        onPointerUp={() => {
          const d = dragRef.current
          const el = cardRef.current
          if (!d.active || !el) return
          d.active = false
          const a = d.last[0]
          const b = d.last[d.last.length - 1]
          const v = b && a && b[1] > a[1] ? (b[0] - a[0]) / (b[1] - a[1]) : 0
          el.style.opacity = ''
          if (Math.abs(d.dx) > 80 || Math.abs(v) > 0.6) {
            onDismiss()
            return
          }
          el.classList.remove('is-drag')
          el.style.setProperty('--x', '0px')
          d.dx = 0
        }}
        onPointerCancel={() => {
          dragRef.current.active = false
          if (cardRef.current) {
            cardRef.current.classList.remove('is-drag')
            cardRef.current.style.setProperty('--x', '0px')
            cardRef.current.style.opacity = ''
          }
        }}
      >
        <span className="u435-ic" aria-hidden="true">
          {toast.error ? (
            <X size={13} />
          ) : (
            <span className="ok">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m6 12.5 4 4 8-9" />
              </svg>
            </span>
          )}
        </span>
        <span className="u435-tx">
          <b>{toast.title ?? (toast.error ? 'Thao tác chưa thành công' : 'Thông báo')}</b>
          <span>{toast.message}</span>
        </span>
        <button type="button" className="u435-x" aria-label="Đóng thông báo" onClick={onDismiss}>
          <X size={15} />
        </button>
        <span className="u435-pb" aria-hidden="true">
          <i style={{ animationDuration: '4500ms' }} />
        </span>
      </div>
    </div>
  )
}

export function ProgressRing({ done, total }: { done: number; total: number }) {
  const ratio = total > 0 ? Math.min(1, Math.max(0, done / total)) : 0
  const allDone = total > 0 && done >= total
  return (
    <div
      className={clsx('ux u014-ring', allDone && 'is-all')}
      style={{ '--p': ratio.toFixed(3) } as CSSProperties}
      role="img"
      aria-label={`Tiến độ ${done}/${total}`}
    >
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <circle className="bg" cx="24" cy="24" r="20" />
        <circle className="fg" cx="24" cy="24" r="20" />
      </svg>
      <span className="u014-num">
        {done}/{total}
      </span>
      <span className="u014-done" aria-hidden="true">
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3.5 8.4l3 3 6-6.4" />
        </svg>
      </span>
    </div>
  )
}

export function LucianSignInForm({
  onSubmit,
  busy,
  error,
  emailDefault = '',
  submitLabel = 'Đăng nhập',
  footer,
}: {
  onSubmit: (email: string, password: string) => void
  busy: boolean
  error?: string
  emailDefault?: string
  submitLabel?: string
  footer?: ReactNode
}) {
  const uid = useId()
  const emailWrapRef = useRef<HTMLDivElement>(null)
  const passwordWrapRef = useRef<HTMLDivElement>(null)
  const [email, setEmail] = useState(emailDefault)
  const [password, setPassword] = useState('')
  const [focused, setFocused] = useState<'email' | 'password' | null>(null)
  const [showPassword, setShowPassword] = useState(false)
  const [localError, setLocalError] = useState<{ field: 'email' | 'password'; text: string }>()
  const [shakeCount, setShakeCount] = useState(0)

  useEffect(() => {
    setEmail(emailDefault)
    setLocalError(undefined)
  }, [emailDefault])

  useEffect(() => {
    if (error) setShakeCount((c) => c + 1)
  }, [error])

  const activeError = localError?.text || error || ''
  const emailHasErr = localError?.field === 'email' || (Boolean(error) && !localError)
  const passwordHasErr = localError?.field === 'password' || Boolean(error)

  useEffect(() => {
    if (shakeCount === 0) return
    const targets = [
      emailHasErr ? emailWrapRef.current : null,
      passwordHasErr ? passwordWrapRef.current : null,
    ]
    for (const el of targets) {
      if (!el) continue
      el.classList.remove('is-shake')
      void el.offsetWidth
      el.classList.add('is-shake')
    }
  }, [shakeCount, emailHasErr, passwordHasErr])

  return (
    <div className="ux u403">
      <form
        className="u403-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          if (busy) return
          const trimmed = email.trim()
          if (!trimmed || !/\S+@\S+\.\S+/.test(trimmed)) {
            setLocalError({ field: 'email', text: 'Kiểm tra lại địa chỉ email.' })
            setShakeCount((c) => c + 1)
            return
          }
          if (!password) {
            setLocalError({ field: 'password', text: 'Hãy nhập mật khẩu.' })
            setShakeCount((c) => c + 1)
            return
          }
          setLocalError(undefined)
          onSubmit(trimmed, password)
        }}
      >
        <div
          ref={emailWrapRef}
          className={clsx(
            'u403-f',
            focused === 'email' && 'is-f',
            (focused === 'email' || email.length > 0) && 'is-up',
            emailHasErr && 'is-err',
          )}
        >
          <input
            id={`${uid}-email`}
            className="u403-in"
            type="email"
            name="email"
            autoComplete="username"
            spellCheck={false}
            value={email}
            aria-invalid={emailHasErr || undefined}
            onFocus={() => setFocused('email')}
            onBlur={() => setFocused((cur) => (cur === 'email' ? null : cur))}
            onChange={(e) => {
              setEmail(e.target.value)
              if (localError) setLocalError(undefined)
            }}
          />
          <label htmlFor={`${uid}-email`}>Email</label>
        </div>
        <div
          ref={passwordWrapRef}
          className={clsx(
            'u403-f u403-pw',
            focused === 'password' && 'is-f',
            (focused === 'password' || password.length > 0) && 'is-up',
            passwordHasErr && 'is-err',
          )}
        >
          <input
            id={`${uid}-password`}
            className="u403-in"
            type={showPassword ? 'text' : 'password'}
            name="password"
            autoComplete="current-password"
            value={password}
            aria-invalid={passwordHasErr || undefined}
            onFocus={() => setFocused('password')}
            onBlur={() => setFocused((cur) => (cur === 'password' ? null : cur))}
            onChange={(e) => {
              setPassword(e.target.value)
              if (localError) setLocalError(undefined)
            }}
          />
          <label htmlFor={`${uid}-password`}>Mật khẩu</label>
          <button
            type="button"
            className="u403-eye"
            aria-label={showPassword ? 'Ẩn ký tự' : 'Hiện ký tự'}
            aria-pressed={showPassword}
            onClick={() => setShowPassword((v) => !v)}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <g className="lid">
                <path d="M2 10s3-5.2 8-5.2S18 10 18 10s-3 5.2-8 5.2S2 10 2 10z" />
                <circle cx="10" cy="10" r="2.4" />
              </g>
              <g className="lash">
                <path d="M3 10.4c2 2.4 4.4 3.4 7 3.4s5-1 7-3.4M6 13l-1 1.6M10 14v1.8M14 13l1 1.6" />
              </g>
            </svg>
          </button>
        </div>
        <p className={clsx('u403-msg', activeError && 'is-on')} role={activeError ? 'alert' : undefined}>
          {activeError}
        </p>
        <button type="submit" className={clsx('u403-go', busy && 'is-busy')} disabled={busy} aria-busy={busy}>
          <span>{submitLabel}</span>
          <i aria-hidden="true" />
          <svg viewBox="0 0 22 22" aria-hidden="true">
            <path d="M5.5 11.5l4 4L17 7.5" />
          </svg>
        </button>
        {footer}
      </form>
      <p className="u403-live" aria-live="polite">
        {busy ? 'Đang đăng nhập…' : ''}
      </p>
    </div>
  )
}

export function NotificationBellButton({
  unread,
  open,
  onToggle,
  buttonRef,
}: {
  unread: number
  open: boolean
  onToggle: () => void
  buttonRef?: RefObject<HTMLButtonElement | null>
}) {
  const [ringing, setRinging] = useState(false)
  const [badgePop, setBadgePop] = useState(false)
  const prevUnread = useRef(unread)
  const ringTimer = useRef<number | undefined>(undefined)
  const popTimer = useRef<number | undefined>(undefined)

  const triggerRing = () => {
    window.clearTimeout(ringTimer.current)
    setRinging(false)
    window.requestAnimationFrame(() => {
      setRinging(true)
      ringTimer.current = window.setTimeout(() => setRinging(false), 920)
    })
  }

  useEffect(() => {
    if (unread > prevUnread.current) {
      triggerRing()
      window.clearTimeout(popTimer.current)
      setBadgePop(false)
      window.requestAnimationFrame(() => {
        setBadgePop(true)
        popTimer.current = window.setTimeout(() => setBadgePop(false), 480)
      })
    }
    prevUnread.current = unread
  }, [unread])

  useEffect(
    () => () => {
      window.clearTimeout(ringTimer.current)
      window.clearTimeout(popTimer.current)
    },
    [],
  )

  return (
    <button
      ref={buttonRef}
      type="button"
      className={clsx('ux icon-button notify-button u074-bell', ringing && 'ring')}
      aria-label={`Thông báo${unread ? ` (${unread} chưa đọc)` : ''}`}
      aria-expanded={open}
      aria-controls="notification-panel"
      onClick={() => {
        triggerRing()
        onToggle()
      }}
      onAnimationEnd={(e) => {
        if (e.animationName === 'u074-ring') setRinging(false)
      }}
    >
      <Bell size={18} strokeWidth={1.75} aria-hidden="true" />
      <span
        className={clsx('notify-badge u074-badge', unread === 0 && 'zero', badgePop && 'is-pop')}
        aria-hidden="true"
      >
        {unread > 9 ? '9+' : unread}
      </span>
    </button>
  )
}

export function NotificationCenter({
  open,
  unread,
  showSettings,
  onOpenSettings,
  onClose,
  onMarkAllRead,
  bellRef,
  children,
}: {
  open: boolean
  unread: number
  showSettings: boolean
  onOpenSettings: () => void
  onClose: () => void
  onMarkAllRead: () => void
  bellRef?: RefObject<HTMLButtonElement | null>
  children: (filter: 'all' | 'unread' | 'shift' | 'stock') => ReactNode
}) {
  const [mounted, setMounted] = useState(open)
  const [closing, setClosing] = useState(false)
  const [filter, setFilter] = useState<'all' | 'unread' | 'shift' | 'stock'>('all')
  const { enabled: soundEnabled, toggle: toggleSound } = useBrandSoundSetting()
  const closeTimer = useRef<number | undefined>(undefined)
  const panelRef = useRef<HTMLElement>(null)

  useLayoutEffect(() => {
    if (!open || !mounted || !panelRef.current || !bellRef?.current) return
    const panel = panelRef.current
    const bell = bellRef.current.getBoundingClientRect()
    panel.style.setProperty('--bell-x', `${bell.left + bell.width / 2 - panel.offsetLeft}px`)
    panel.style.setProperty('--bell-y', `${bell.top + bell.height / 2 - panel.offsetTop}px`)
  }, [open, mounted, bellRef])

  useEffect(() => {
    window.clearTimeout(closeTimer.current)
    if (open) {
      setMounted(true)
      setClosing(false)
      return
    }
    if (!mounted) return
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      setMounted(false)
      setClosing(false)
      return
    }
    setClosing(true)
    closeTimer.current = window.setTimeout(() => {
      setMounted(false)
      setClosing(false)
    }, 300)
  }, [open, mounted])

  useEffect(() => () => window.clearTimeout(closeTimer.current), [])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
        bellRef?.current?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose, bellRef])

  if (!mounted) return null

  return (
    <div className="ux u074-overlay notification-overlay">
      <button
        type="button"
        className="u074-backdrop notification-backdrop"
        aria-label="Đóng bảng thông báo"
        onClick={onClose}
      />
      <section
        ref={panelRef}
        id="notification-panel"
        className={clsx('u074-pan notification-panel', closing && 'is-closed')}
        role="dialog"
        aria-label="Thông báo"
      >
        <div className="u074-handle" aria-hidden="true" />
        <div className="u074-head notification-header">
          <div>
            <h2>Thông báo</h2>
            <p>{unread ? `${unread} mới` : 'Đã đọc hết'}</p>
          </div>
          <div className="u074-head-actions">
            <button
              type="button"
              className="icon-button"
              aria-label={soundEnabled ? 'Tắt âm thanh thông báo' : 'Bật âm thanh thông báo'}
              aria-pressed={soundEnabled}
              title={soundEnabled ? 'Tắt âm thanh thông báo' : 'Bật âm thanh thông báo'}
              onClick={() => toggleSound(!soundEnabled)}
            >
              {soundEnabled ? (
                <Volume2 size={18} strokeWidth={1.75} />
              ) : (
                <VolumeX size={18} strokeWidth={1.75} />
              )}
            </button>
            {showSettings && (
              <button
                type="button"
                className="icon-button"
                aria-label="Cài đặt thông báo"
                onClick={onOpenSettings}
              >
                <Settings2 size={18} strokeWidth={1.75} />
              </button>
            )}
            <button
              type="button"
              className="icon-button notification-close"
              aria-label="Đóng thông báo"
              onClick={onClose}
            >
              <X size={18} strokeWidth={1.75} />
            </button>
          </div>
        </div>
        <div className="u074-ph" role="tablist" aria-label="Lọc thông báo">
          <button
            type="button"
            role="tab"
            className="u074-tab"
            aria-selected={filter === 'all'}
            onClick={() => setFilter('all')}
          >
            Tất cả
          </button>
          <button
            type="button"
            role="tab"
            className="u074-tab"
            aria-selected={filter === 'unread'}
            onClick={() => setFilter('unread')}
          >
            Chưa đọc{unread > 0 ? ` (${unread})` : ''}
          </button>
          <button
            type="button"
            role="tab"
            className="u074-tab"
            aria-selected={filter === 'shift'}
            onClick={() => setFilter('shift')}
          >
            Ca làm
          </button>
          <button
            type="button"
            role="tab"
            className="u074-tab"
            aria-selected={filter === 'stock'}
            onClick={() => setFilter('stock')}
          >
            Nguyên liệu
          </button>
          <button type="button" className="u074-all" disabled={unread === 0} onClick={onMarkAllRead}>
            Đánh dấu tất cả đã đọc
          </button>
        </div>
        {children(filter)}
        <button type="button" className="notification-show-all" onClick={() => setFilter('all')}>
          Xem tất cả thông báo <span aria-hidden="true">›</span>
        </button>
      </section>
    </div>
  )
}

export function AccountMenu({
  open,
  onOpenChange,
  name,
  roleLabel,
  initialsText,
  avatarUrl,
  showMyShifts,
  demoAccounts,
  activeToken,
  onSelectDemoAccount,
  onOpenProfile,
  onOpenMyShifts,
  onLogout,
}: {
  open: boolean
  onOpenChange: (next: boolean) => void
  name: string
  roleLabel: string
  initialsText: string
  avatarUrl?: string
  showMyShifts: boolean
  demoAccounts?: { name: string; token: string }[]
  activeToken: string
  onSelectDemoAccount: (token: string) => void
  onOpenProfile: () => void
  onOpenMyShifts: () => void
  onLogout: () => void
}) {
  const [mounted, setMounted] = useState(open)
  const [closing, setClosing] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const closeTimer = useRef<number | undefined>(undefined)

  useEffect(() => {
    window.clearTimeout(closeTimer.current)
    if (open) {
      setMounted(true)
      setClosing(false)
      return
    }
    if (!mounted) return
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      setMounted(false)
      setClosing(false)
      return
    }
    setClosing(true)
    closeTimer.current = window.setTimeout(() => {
      setMounted(false)
      setClosing(false)
    }, 220)
  }, [open, mounted])

  useEffect(() => () => window.clearTimeout(closeTimer.current), [])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null
      if (!target || wrapRef.current?.contains(target)) return
      if ((target as Element).closest?.('.demo-pill, .sidebar-profile')) return
      onOpenChange(false)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [open, onOpenChange])

  const focusItem = (index: number) => {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('.u408-it') ?? [])
    if (!items.length) return
    items[(index + items.length) % items.length]?.focus({ preventScroll: true })
  }

  const handleMenuKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('.u408-it') ?? [])
    const idx = items.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      focusItem(idx + 1)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      focusItem(idx - 1)
    } else if (e.key === 'Home') {
      e.preventDefault()
      focusItem(0)
    } else if (e.key === 'End') {
      e.preventDefault()
      focusItem(items.length - 1)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onOpenChange(false)
      triggerRef.current?.focus({ preventScroll: true })
    } else if (e.key === 'Tab') {
      onOpenChange(false)
    }
  }

  let step = 0
  const nextDelay = () => ({ '--i': step++ }) as CSSProperties

  return (
    <div ref={wrapRef} className={clsx('ux u408', open && !closing && 'is-open')}>
      <div className="u408-w">
        <button
          ref={triggerRef}
          type="button"
          className="u408-av"
          aria-label="Tài khoản và vai trò"
          aria-expanded={open}
          aria-controls="account-menu-panel"
          onClick={() => onOpenChange(!open)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              if (!open) onOpenChange(true)
              window.requestAnimationFrame(() => focusItem(e.key === 'ArrowDown' ? 0 : -1))
            } else if (e.key === 'Escape' && open) {
              e.stopPropagation()
              onOpenChange(false)
            }
          }}
        >
          {avatarUrl ? <img src={avatarUrl} alt="" decoding="async" /> : initialsText}
        </button>
        <span className="u408-dot" aria-hidden="true" />
        {mounted && (
          <div
            ref={menuRef}
            id="account-menu-panel"
            className="u408-m"
            role="dialog"
            aria-label="Tài khoản"
            onKeyDown={handleMenuKeyDown}
          >
            <div className="u408-hd" style={nextDelay()}>
              <b>{name}</b>
              <span>{roleLabel}</span>
            </div>
            <button
              type="button"
              className="u408-it"
              style={nextDelay()}
              onClick={() => {
                onOpenChange(false)
                onOpenProfile()
              }}
            >
              <UserRound size={17} strokeWidth={1.75} aria-hidden="true" />
              <span>Trang cá nhân</span>
            </button>
            {showMyShifts && (
              <button
                type="button"
                className="u408-it"
                style={nextDelay()}
                onClick={() => {
                  onOpenChange(false)
                  onOpenMyShifts()
                }}
              >
                <CalendarDays size={17} strokeWidth={1.75} aria-hidden="true" />
                <span>Ca của tôi</span>
              </button>
            )}
            {demoAccounts && demoAccounts.length > 0 && (
              <>
                <hr className="u408-hr" style={nextDelay()} />
                <div className="u408-sec" style={nextDelay()}>
                  Đổi vai trò demo
                </div>
                {demoAccounts.map((acc) => {
                  const active = activeToken === acc.token
                  return (
                    <button
                      key={acc.token}
                      type="button"
                      className="u408-it"
                      aria-current={active ? 'true' : undefined}
                      style={nextDelay()}
                      onClick={() => {
                        onOpenChange(false)
                        onSelectDemoAccount(acc.token)
                      }}
                    >
                      <span>{acc.name}</span>
                      {active && <Check size={15} className="u408-end" aria-hidden="true" />}
                    </button>
                  )
                })}
              </>
            )}
            <hr className="u408-hr" style={nextDelay()} />
            <button
              type="button"
              className="u408-it is-out"
              style={nextDelay()}
              onClick={() => {
                onOpenChange(false)
                onLogout()
              }}
            >
              <LogOut size={17} strokeWidth={1.75} aria-hidden="true" />
              <span>Đăng xuất</span>
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

export function LucianSkeletonGrid({ count = 3 }: { count?: number }) {
  return (
    <div className="skeleton-layout" role="status" aria-busy="true" aria-label="Đang tải dữ liệu">
      {Array.from({ length: count }, (_, idx) => (
        <div key={idx} className="ux u439 u439-fluid is-loading">
          <article className="u439-c" aria-busy="true">
            <div className="u439-sk" aria-hidden="true">
              <i className="u439-im" style={{ '--d': '0s' } as CSSProperties} />
              <div className="u439-tx" style={{ '--d': '.12s' } as CSSProperties}>
                <i className="a" />
                <i className="b" />
                <i className="c" />
              </div>
              <div
                className="u439-mt"
                style={{ '--d': '.22s', padding: '0 6px 4px', marginTop: 0 } as CSSProperties}
              >
                <i />
                <i />
              </div>
            </div>
          </article>
        </div>
      ))}
    </div>
  )
}

export function InlineAlertBanner({
  tone = 'warn',
  title,
  description,
  details,
  dismissible = false,
}: {
  tone?: 'danger' | 'warn' | 'accent' | 'good'
  title: string
  description?: string
  details?: string
  dismissible?: boolean
}) {
  const [gone, setGone] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const colorVar =
    tone === 'danger'
      ? 'var(--ux-danger)'
      : tone === 'good'
        ? 'var(--ux-mint)'
        : tone === 'accent'
          ? 'var(--ux-accent)'
          : 'var(--ux-warn)'

  return (
    <div className="ux u072">
      <ul className="u072-list">
        <li className={clsx('u072-it', gone && 'gone')} inert={gone}>
          <div>
            <div
              className="u072-a"
              role={tone === 'danger' ? 'alert' : 'status'}
              style={{ '--c': colorVar } as CSSProperties}
            >
              <span className="u072-ic" aria-hidden="true">
                {tone === 'good' ? (
                  <Check size={15} strokeWidth={2.4} />
                ) : (
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M8 4.5v4M8 11.2h.01" />
                  </svg>
                )}
              </span>
              <div className="u072-tx">
                <b>{title}</b>
                {description && <p>{description}</p>}
                {details && (
                  <>
                    <button
                      type="button"
                      className="u072-more"
                      aria-expanded={expanded}
                      onClick={() => setExpanded((prev) => !prev)}
                    >
                      {expanded ? 'Ẩn chi tiết' : 'Chi tiết'}
                      <svg viewBox="0 0 12 12" aria-hidden="true">
                        <path d="M3 4.5l3 3 3-3" />
                      </svg>
                    </button>
                    <div className={clsx('u072-log', expanded && 'on')}>
                      <div>
                        <code>{details}</code>
                      </div>
                    </div>
                  </>
                )}
              </div>
              {dismissible && (
                <button
                  type="button"
                  className="u072-x"
                  aria-label="Ẩn thông báo"
                  onClick={() => setGone(true)}
                >
                  <X size={13} strokeWidth={2.2} />
                </button>
              )}
            </div>
          </div>
        </li>
      </ul>
    </div>
  )
}
