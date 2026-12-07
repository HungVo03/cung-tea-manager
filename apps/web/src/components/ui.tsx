import { useEffect, useId, useRef, type ButtonHTMLAttributes, type FormEvent, type ReactNode } from 'react'
import { Slot } from '@radix-ui/react-slot'
import { Inbox, X } from 'lucide-react'
import { clsx } from 'clsx'
import { statusLabels } from '../lib/client'
import { SegmentedTabs } from './lucian'
export function Button({
  className,
  variant = 'primary',
  size = 'md',
  block = false,
  asChild = false,
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'sm' | 'md' | 'lg'
  block?: boolean
  asChild?: boolean
}) {
  const Component = asChild ? Slot : 'button'
  return (
    <Component
      className={clsx(
        'btn',
        `btn-${variant}`,
        size !== 'md' && `btn-${size}`,
        block && 'btn-block',
        className,
      )}
      type={type}
      {...props}
    />
  )
}
export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={clsx('panel', className)}>{children}</section>
}
export function Badge({ status, children }: { status?: string; children?: ReactNode }) {
  const tone = status
    ? ['OUT', 'BAD', 'REJECTED', 'ISSUE', 'REWORK', 'CANCELLED', 'OVERDUE', 'BACKLOG'].includes(status)
      ? 'bad'
      : ['LOW', 'WAITING', 'PENDING', 'REVIEW', 'ESTIMATED'].includes(status)
        ? 'warn'
        : 'good'
    : undefined
  return (
    <span className={clsx('badge', tone)}>
      {tone && <i className="badge-dot" aria-hidden="true" />}
      {children ?? statusLabels[status ?? ''] ?? status}
    </span>
  )
}
export function Empty({ children = 'Chưa có dữ liệu.' }: { children?: ReactNode }) {
  return (
    <div className="empty">
      <Inbox size={24} strokeWidth={1.5} />
      <span>{children}</span>
    </div>
  )
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: Field wraps its associated input, textarea or select via children.
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  )
}
export const values = (event: FormEvent<HTMLFormElement>) =>
  Object.fromEntries(new FormData(event.currentTarget))
export function Dialog({
  title,
  onClose,
  children,
  className,
}: {
  title: string
  className?: string
  onClose: () => void
  children: ReactNode
}) {
  const titleId = useId()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    const trigger = document.activeElement
    dialog?.showModal()
    return () => {
      dialog?.close()
      queueMicrotask(() => {
        if (!dialog?.open && trigger instanceof HTMLElement && trigger.isConnected) trigger.focus()
      })
    }
  }, [])
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Native dialog handles Escape via onCancel; backdrop click closes sheet.
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={clsx('dialog', className)}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      <div className="dialog-heading">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="icon-button dialog-close" aria-label="Đóng" onClick={onClose}>
          <X size={18} strokeWidth={1.75} />
        </button>
      </div>
      <div className="dialog-body">{children}</div>
    </dialog>
  )
}
export function SectionTitle({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <header className="section-title">
      <div>
        <h2>{title}</h2>
        {sub && <p>{sub}</p>}
      </div>
      {action}
    </header>
  )
}
export function Tabs({
  tabs,
  current,
  onChange,
}: {
  tabs: string[]
  current: string
  onChange: (value: string) => void
}) {
  return <SegmentedTabs tabs={tabs} current={current} onChange={onChange} />
}
export function Meter({ value }: { value: number }) {
  return <progress className="meter" value={value} max={100} aria-label="Tiến độ" />
}
