import { type ReactNode } from 'react'

export default function FormSection({
  title,
  description,
  children,
  columns = 2,
}: {
  title: string
  description?: ReactNode
  children: ReactNode
  columns?: 1 | 2
}) {
  return (
    <section className="form-section">
      <header className="form-section__header">
        <h3 className="form-section__title">{title}</h3>
        {description && <p className="form-section__description">{description}</p>}
      </header>
      <div className={`form-section__body form-section__body--${columns}`}>{children}</div>
    </section>
  )
}
