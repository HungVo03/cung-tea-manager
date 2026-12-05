import { useEffect, useRef, type ButtonHTMLAttributes, type FormEvent, type ReactNode } from 'react'
import { Slot } from '@radix-ui/react-slot'
import { Inbox, X } from 'lucide-react'
import { clsx } from 'clsx'
import { statusLabels } from '../lib/client'
export function Button({
  className,
  variant = 'primary',
  asChild = false,
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  asChild?: boolean
}) {
  const Component = asChild ? Slot : 'button'
  return <Component className={clsx('btn', `btn-${variant}`, className)} type={type} {...props} />
}
export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={clsx('panel', className)}>{children}</section>
}
export function Badge({ status, children }: { status?: string; children?: ReactNode }) {
  return (
    <span
      className={clsx(
        'badge',
        status &&
          (['OUT', 'BAD', 'REJECTED', 'ISSUE', 'REWORK', 'CANCELLED', 'OVERDUE', 'BACKLOG'].includes(status)
            ? 'bad'
            : ['LOW', 'WAITING', 'PENDING', 'REVIEW', 'ESTIMATED'].includes(status)
              ? 'warn'
              : 'good'),
      )}
    >
      {children ?? statusLabels[status ?? ''] ?? status}
    </span>
  )
}
export function Empty({ children = 'Chưa có dữ liệu.' }: { children?: ReactNode }) {
  return (
    <div className="empty">
      <Inbox size={24} />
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
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog ref={ref} className="dialog" onCancel={onClose}>
      <div className="dialog-heading">
        <h2>{title}</h2>
        <button type="button" className="icon-button" aria-label="Đóng" onClick={onClose}>
          <X size={19} />
        </button>
      </div>
      {children}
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
  return (
    <fieldset className="tabs" aria-label="Chọn nội dung">
      {tabs.map((tab) => (
        <button type="button" key={tab} aria-pressed={current === tab} onClick={() => onChange(tab)}>
          {tab}
        </button>
      ))}
    </fieldset>
  )
}
export function Meter({ value }: { value: number }) {
  return <progress className="meter" value={value} max={100} aria-label="Tiến độ" />
}
