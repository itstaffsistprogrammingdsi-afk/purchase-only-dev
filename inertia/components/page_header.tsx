import { type ReactNode } from 'react'

export default function PageHeader({
  title,
  description,
  actions,
  aside,
}: {
  title: string
  description?: ReactNode
  actions?: ReactNode
  aside?: ReactNode
}) {
  return (
    <header className="page-header">
      <div className="page-header__main">
        <div>
          <h1 className="page-header__title">{title}</h1>
          {description && <p className="page-header__description">{description}</p>}
        </div>
        {actions && <div className="page-header__actions">{actions}</div>}
      </div>
      {aside && <div className="page-header__aside">{aside}</div>}
    </header>
  )
}
