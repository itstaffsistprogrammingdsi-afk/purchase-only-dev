import { type ReactNode } from 'react'
import { Head } from '@inertiajs/react'
import PageHeader from '~/components/page_header'

/**
 * The frame for an app page: document title, page heading, optional description
 * and actions, then the page body.
 */
export default function Page({
  title,
  hideTitle = false,
  description,
  actions,
  children,
  wide = false,
}: {
  title: string
  hideTitle?: boolean
  description?: ReactNode
  actions?: ReactNode
  children?: ReactNode
  wide?: boolean
}) {
  const hasHeader = !hideTitle || description || actions

  return (
    <div className={`page${wide ? ' page--wide' : ''}`}>
      <Head title={title} />
      {hasHeader && (
        <PageHeader title={hideTitle ? '' : title} description={description} actions={actions} />
      )}
      {children}
    </div>
  )
}
