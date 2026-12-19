import type { ReactNode } from 'react'
import { ChevronLeft } from 'lucide-react'

export function Field({
  label,
  labelExtra,
  hint,
  error,
  required,
  children,
  wide,
  as = 'label',
}: {
  label: string
  labelExtra?: ReactNode
  hint?: string
  error?: string
  required?: boolean
  children: ReactNode
  wide?: boolean
  as?: 'label' | 'div'
}) {
  const Tag = as
  return (
    <Tag className={`field-form__field${wide ? ' field-form__field--wide' : ''}`}>
      <span className="field-form__label">
        {label}
        {labelExtra}
        {required && <span aria-hidden="true"> *</span>}
      </span>
      {children}
      {error ? (
        <span className="field-form__error">{error}</span>
      ) : hint ? (
        <span className="field-form__hint">{hint}</span>
      ) : null}
    </Tag>
  )
}

export function ScreenHeader({
  title,
  subtitle,
  onBack,
  action,
}: {
  title: string
  subtitle?: string
  onBack: () => void
  action?: ReactNode
}) {
  return (
    <div className="field-screen-head">
      <button
        type="button"
        className="field-icon-button field-icon-button--back"
        onClick={onBack}
        aria-label="Kembali"
      >
        <ChevronLeft size={20} />
        <span>Kembali</span>
      </button>
      <div className="field-screen-head__copy">
        <span className="field-eyebrow">Pembelian offline</span>
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function Section({
  title,
  hint,
  children,
}: {
  title: string
  hint?: string
  children: ReactNode
}) {
  return (
    <section className="field-form__section">
      <div className="field-form__section-head">
        <h3>{title}</h3>
        {hint && <p>{hint}</p>}
      </div>
      <div className="field-form__grid">{children}</div>
    </section>
  )
}

export function InlineNotice({
  tone = 'info',
  children,
}: {
  tone?: 'info' | 'warning' | 'error' | 'success'
  children: ReactNode
}) {
  return <div className={`field-inline-notice field-inline-notice--${tone}`}>{children}</div>
}

export function formatDateTime(value: string | number | null | undefined) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

export function formatDate(value: string | null | undefined) {
  if (!value) return '—'
  const date = new Date(`${value.slice(0, 10)}T00:00:00`)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(date)
}

export function formatMoney(value: number | null | undefined, currency: string) {
  const amount = Number(value ?? 0)
  try {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: currency || 'IDR',
      maximumFractionDigits: 2,
    }).format(amount)
  } catch {
    return `${currency || 'IDR'} ${amount.toLocaleString('id-ID')}`
  }
}
