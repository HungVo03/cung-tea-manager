// Lucian UX/UI Prompt #416, #433, #435, #014 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { clsx } from 'clsx'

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
  toast?: { message: string; error: boolean; id: number }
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
          <b>{toast.message}</b>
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
