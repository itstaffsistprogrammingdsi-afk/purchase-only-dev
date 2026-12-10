import Logo from '~/components/logo'
import { type ReactNode } from 'react'
import {
  House,
  LogOut,
  PackagePlus,
  ShoppingCart,
  Boxes,
  ShoppingBasket,
  Database,
} from 'lucide-react'
import { Form, Link } from '@adonisjs/inertia/react'
import { usePage } from '@inertiajs/react'
import FlashToasts from '~/components/flash_toasts'
import ThemeToggle from '~/components/theme_toggle'
import { visibleNavigation } from '~/lib/navigation'

const icons: Record<string, ReactNode> = {
  '/dashboard': <House size={14} />,
  '/purchase-requests': <ShoppingCart size={14} />,
  '/master-data-requests': <PackagePlus size={14} />,
  '/master-data': <Database size={14} />,
  '/purchase-batches': <Boxes size={14} />,
  '/supplier-purchases': <ShoppingBasket size={14} />,
}

export default function AppLayout({ children }: { children: ReactNode }) {
  const page = usePage()
  const user = (page.props as unknown as { user?: { role?: string } }).user
  const currentPath = page.url.split('?')[0]
  const items = visibleNavigation(user?.role)

  return (
    <>
      <header className="header header--bar">
        <div className="header__inner">
          <Logo size={28} />
          <div className="header__right">
            <ThemeToggle />
            <Form route="session.destroy">
              <button type="submit" className="btn btn--secondary btn--sm">
                <LogOut size={15} /> Log out
              </button>
            </Form>
          </div>
        </div>
      </header>

      <nav className="subnav">
        <div className="subnav__inner">
          {items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`subnav__item${currentPath === item.href ? ' is-active' : ''}`}
            >
              {icons[item.href]}
              {item.label}
            </Link>
          ))}
        </div>
      </nav>

      <div className="app-main">{children}</div>
      <FlashToasts />
    </>
  )
}
