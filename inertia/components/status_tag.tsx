import { statusMeta } from '@shared/status'

export default function StatusTag({ status }: { status: string | null | undefined }) {
  const meta = statusMeta(status)

  return (
    <span className={`status-tag status-tag--${meta.tone}`}>
      <span className="status-tag__dot" aria-hidden="true" />
      {meta.label}
    </span>
  )
}
