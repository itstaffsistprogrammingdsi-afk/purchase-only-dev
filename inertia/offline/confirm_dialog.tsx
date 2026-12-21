import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export type ConfirmOptions = {
  title: string
  description?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  onConfirm: () => void | Promise<void>
}

type ConfirmState = ConfirmOptions & { busy: boolean }

function ConfirmDialog({
  title,
  description,
  confirmLabel = 'Lanjutkan',
  cancelLabel = 'Batal',
  danger = false,
  busy,
  onConfirm,
  onCancel,
}: ConfirmOptions & { busy: boolean; onConfirm: () => void; onCancel: () => void }) {
  const titleId = useId()
  const descriptionId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const busyRef = useRef(busy)

  useEffect(() => {
    busyRef.current = busy
  }, [busy])

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    cancelRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        if (!busyRef.current) onCancel()
        return
      }
      if (event.key !== 'Tab') return
      const root = dialogRef.current
      if (!root) return
      const focusable = [...root.querySelectorAll<HTMLElement>('button:not(:disabled)')]
      if (focusable.length === 0) {
        event.preventDefault()
        root.focus()
        return
      }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      previous?.focus()
    }
  }, [onCancel])

  return createPortal(
    <div
      className="field-confirm-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel()
      }}
    >
      <div
        ref={dialogRef}
        className="field-confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
      >
        <h3 id={titleId}>{title}</h3>
        {description && <p id={descriptionId}>{description}</p>}
        <div className="field-confirm-actions">
          <button
            ref={cancelRef}
            type="button"
            className="field-button"
            onClick={onCancel}
            disabled={busy}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`field-button${danger ? ' field-button--danger' : ' field-button--primary'}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Memproses…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

export function useConfirmDialog() {
  const [state, setState] = useState<ConfirmState | null>(null)

  const confirm = useCallback((options: ConfirmOptions) => {
    setState({ ...options, busy: false })
  }, [])

  const close = useCallback(() => {
    setState((current) => (current?.busy ? current : null))
  }, [])

  const dialog = state ? (
    <ConfirmDialog
      {...state}
      onCancel={close}
      onConfirm={() => {
        if (state.busy) return
        setState((current) => (current ? { ...current, busy: true } : current))
        Promise.resolve()
          .then(() => state.onConfirm())
          .catch(() => undefined)
          .finally(() => setState(null))
      }}
    />
  ) : null

  return { confirm, dialog }
}
