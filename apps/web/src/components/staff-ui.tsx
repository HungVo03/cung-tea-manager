// Lucian UX/UI Prompt #462 and #470 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Button, Dialog, Field } from './ui'
import './lucian-462.css'
import './lucian-470.css'

export function SwipeClockInButton({ busy, onConfirm }: { busy: boolean; onConfirm: () => void }) {
  const drag = useRef<{ id: number; start: number; travel: number }>(null)
  const [offset, setOffset] = useState(0)
  const [progress, setProgress] = useState(0)
  const reset = () => {
    drag.current = null
    setOffset(0)
    setProgress(0)
  }
  return (
    <div
      className={`ux u462 staff-swipe ${drag.current ? 'is-run' : 'is-back'}`}
      style={{ '--u462-x': `${offset}px`, '--u462-p': progress } as CSSProperties}
    >
      <div className="u462-tr">
        <i className="u462-fill" />
        <span className="u462-lb u462-sh" aria-hidden="true">
          {busy ? 'Đang chấm công…' : 'Trượt để chấm công vào'}
        </span>
        <button
          type="button"
          className="u462-th"
          aria-label="Trượt để chấm công vào"
          disabled={busy}
          onPointerDown={(e) => {
            if (e.button !== 0 || !e.isPrimary) return
            const width = e.currentTarget.parentElement?.clientWidth ?? 0
            drag.current = { id: e.pointerId, start: e.clientX, travel: Math.max(1, width - 60) }
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={(e) => {
            const current = drag.current
            if (!current || current.id !== e.pointerId) return
            const x = Math.min(current.travel, Math.max(0, e.clientX - current.start))
            setOffset(x)
            setProgress(x / current.travel)
          }}
          onPointerUp={(e) => {
            const current = drag.current
            if (!current || current.id !== e.pointerId) return
            reset()
            const x = e.clientX - current.start
            if (x > 20 && x >= current.travel * 0.9) onConfirm()
          }}
          onPointerCancel={reset}
          onLostPointerCapture={reset}
          onClick={(e) => {
            if (e.detail === 0) onConfirm()
          }}
        >
          <svg className="u462-ar" viewBox="0 0 24 24" aria-hidden="true">
            <path d="m9 6 6 6-6 6" />
            <path d="m4 7 5 5-5 5" transform="translate(-1 0)" />
          </svg>
        </button>
      </div>
    </div>
  )
}

export function ShiftElapsed({ since, serverNow }: { since: string; serverNow: string }) {
  const [elapsed, setElapsed] = useState(() => Math.max(0, Date.parse(serverNow) - Date.parse(since)))
  useEffect(() => {
    const serverStart = Math.max(0, Date.parse(serverNow) - Date.parse(since))
    const now = performance.now()
    const tick = () => setElapsed(serverStart + performance.now() - now)
    tick()
    const id = window.setInterval(tick, 1000)
    return () => window.clearInterval(id)
  }, [since, serverNow])
  const seconds = Math.floor(elapsed / 1000)
  const display = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((value) => String(value).padStart(2, '0'))
    .join(':')
  return (
    <span className="staff-elapsed" role="timer" aria-label="Thời gian trong ca">
      {display}
    </span>
  )
}

export const undoDuration = 4000

export function UndoToast({ name, onUndo }: { name: string; onUndo: () => void }) {
  return (
    <aside className="ux u470 staff-undo-toast">
      <span role="status">Đã lưu nháp · {name}</span>
      <button type="button" className="u470-undo is-on" onClick={onUndo}>
        <span className="u470-rg" aria-hidden="true">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle className="bg" cx="12" cy="12" r="10" />
            <circle className="fg" cx="12" cy="12" r="10" />
          </svg>
        </span>
        <span>Hoàn tác</span>
        <svg className="u470-ar" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M4.5 3.5 2 6l2.5 2.5" />
          <path d="M2.5 6h7a4 4 0 0 1 0 8H7" />
        </svg>
      </button>
      <i className="staff-undo-countdown" aria-hidden="true" />
    </aside>
  )
}

export function ComplaintSheet({
  title = 'Yêu cầu bổ sung/khiếu nại',
  onClose,
  children,
}: {
  title?: string
  onClose: () => void
  children: ReactNode
}) {
  return (
    <Dialog title={title} onClose={onClose} className="staff-complaint">
      {children}
    </Dialog>
  )
}

export function ComplaintReason({ initial = '' }: { initial?: string }) {
  const [reason, setReason] = useState(initial)
  return (
    <>
      <div className="chip-row">
        {['Quên chấm công', 'Lỗi mạng/GPS', 'Tăng ca đột xuất'].map((preset) => (
          <Button
            key={preset}
            variant="secondary"
            aria-pressed={reason === preset}
            onClick={() => setReason(preset)}
          >
            {preset}
          </Button>
        ))}
      </div>
      <Field label="Lý do và ghi chú">
        <textarea
          name="reason"
          required
          maxLength={150}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </Field>
    </>
  )
}

export function ConfirmDialog({
  title,
  description,
  busy,
  onConfirm,
  onClose,
}: {
  title: string
  description: string
  busy: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <Dialog
      title={title}
      className="staff-confirm-dialog"
      onClose={() => {
        if (!busy) onClose()
      }}
    >
      <p>{description}</p>
      <div className="form-actions">
        <Button variant="secondary" disabled={busy} onClick={onClose}>
          Hủy
        </Button>
        <Button variant="danger" disabled={busy} onClick={onConfirm}>
          {busy ? 'Đang đăng xuất…' : 'Xác nhận'}
        </Button>
      </div>
    </Dialog>
  )
}
