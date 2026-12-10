import { type ReactNode } from 'react'
import { Link } from '@adonisjs/inertia/react'
import { ArrowUpRight } from 'lucide-react'

export default function StatCard({
  label,
  value,
  hint,
  icon,
  href,
  tone = 'neutral',
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  icon?: ReactNode
  href?: string
  tone?: 'neutral' | 'accent' | 'warning' | 'success'
}) {
  const body = (
    <>
      <div className="stat-card__top">
        <span className="stat-card__label">{label}</span>
        {icon && <span className="stat-card__icon">{icon}</span>}
      </div>
      <div className="stat-card__value">{value}</div>
      {hint && <div className="stat-card__hint">{hint}</div>}
      {href && (
        <span className="stat-card__link">
          Buka <ArrowUpRight size={14} />
        </span>
      )}
    </>
  )

  const className = `stat-card stat-card--${tone}${href ? ' stat-card--link' : ''}`
  if (href) {
    return (
      <Link href={href} className={className}>
        {body}
      </Link>
    )
  }

  return <div className={className}>{body}</div>
}
