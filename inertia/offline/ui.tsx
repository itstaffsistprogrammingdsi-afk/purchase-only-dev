import { useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, CheckCircle2, ChevronLeft, Info, X } from 'lucide-react'
import { useDialogFocus } from './dialog_focus'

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
  hideTitle = false,
}: {
  title: string
  subtitle?: string
  onBack: () => void
  action?: ReactNode
  hideTitle?: boolean
}) {
  const backButton = (
    <button
      type="button"
      className="field-icon-button field-icon-button--back"
      onClick={onBack}
      aria-label="Kembali"
    >
      <ChevronLeft size={20} />
      <span>Kembali</span>
    </button>
  )

  if (hideTitle) {
    return (
      <div className="field-screen-head field-screen-head--sr">
        {backButton}
        <h2>{title}</h2>
      </div>
    )
  }

  return (
    <div className="field-screen-head">
      {backButton}
      <div className="field-screen-head__copy">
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

export type AlertModalTone = 'info' | 'success' | 'warning' | 'error'

export function AlertModal({
  title,
  message,
  tone = 'warning',
  children,
  className = '',
  primaryLabel = 'Mengerti',
  onPrimary,
  primaryClassName = '',
  secondaryLabel,
  onSecondary,
  secondaryClassName = '',
  onClose,
}: {
  title: string
  message?: string | null
  tone?: AlertModalTone
  children?: ReactNode
  className?: string
  primaryLabel?: string
  onPrimary?: () => void
  primaryClassName?: string
  secondaryLabel?: string
  onSecondary?: () => void
  secondaryClassName?: string
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const messageId = useId()
  useDialogFocus(dialogRef, onClose)
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'info' ? Info : AlertTriangle
  const handlePrimary = onPrimary ?? onClose

  return createPortal(
    <div
      className="field-alert-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        className={`field-alert-dialog field-alert-dialog--${tone} ${className}`.trim()}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={message ? messageId : undefined}
        tabIndex={-1}
      >
        <button
          type="button"
          className="field-alert-close"
          onClick={onClose}
          aria-label="Tutup peringatan"
        >
          <X size={18} />
        </button>
        <div className="field-alert-dialog__head">
          <span className="field-alert-dialog__icon" aria-hidden="true">
            <Icon size={20} />
          </span>
          <h2 id={titleId}>{title}</h2>
        </div>
        {message && (
          <p id={messageId} className="field-alert-dialog__message">
            {message}
          </p>
        )}
        {children}
        <div className="field-alert-dialog__actions">
          {secondaryLabel && onSecondary && (
            <button
              type="button"
              className={`field-button ${secondaryClassName}`.trim()}
              onClick={onSecondary}
            >
              {secondaryLabel}
            </button>
          )}
          <button
            type="button"
            className={`field-button field-button--primary ${primaryClassName}`.trim()}
            onClick={handlePrimary}
          >
            {primaryLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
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
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '-'
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

export function formatDate(value: string | null | undefined) {
  if (!value) return '-'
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
