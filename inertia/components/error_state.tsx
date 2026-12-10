import { type ReactNode } from 'react'
import { AlertCircle } from 'lucide-react'

export default function ErrorState({
  title = 'Data gagal dimuat',
  description,
  action,
}: {
  title?: string
  description?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="error-state" role="alert">
      <div className="error-state__icon" aria-hidden="true">
        <AlertCircle size={20} strokeWidth={1.7} />
      </div>
      <div>
        <h2 className="error-state__title">{title}</h2>
        {description && <p className="error-state__description">{description}</p>}
        {action && <div className="error-state__action">{action}</div>}
      </div>
    </div>
  )
}
