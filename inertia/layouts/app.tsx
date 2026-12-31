import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Avatar, Breadcrumb, Button, Drawer, Dropdown, Menu, Tooltip, type MenuProps } from 'antd'
import {
  Boxes,
  ChevronLeft,
  ChevronRight,
  Database,
  House,
  LogOut,
  Menu as MenuIcon,
  ShoppingBasket,
  ShoppingCart,
  ScrollText,
  Tags,
  Scale,
  Route,
} from 'lucide-react'
import { Form, Link } from '@adonisjs/inertia/react'
import { router, usePage } from '@inertiajs/react'
import FlashToasts from '~/components/flash_toasts'
import ThemeToggle from '~/components/theme_toggle'
import Logo from '~/components/logo'
import { roleLabels, visibleNavigation, type AppRole } from '~/lib/navigation'

const icons: Record<string, ReactNode> = {
  '/dashboard': <House size={18} strokeWidth={1.7} />,
  '/purchase-requests': <ShoppingCart size={18} strokeWidth={1.7} />,
  '/supplier-purchases': <ShoppingBasket size={18} strokeWidth={1.7} />,
  '/purchase-tracking': <Route size={18} strokeWidth={1.7} />,
  '/purchase-batches': <Boxes size={18} strokeWidth={1.7} />,
  '/marking-codes': <Tags size={18} strokeWidth={1.7} />,
  '/master-data': <Database size={18} strokeWidth={1.7} />,
  '/reconciliation': <Scale size={18} strokeWidth={1.7} />,
  '/audit-events': <ScrollText size={18} strokeWidth={1.7} />,
}

function useCollapsed() {
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === 'undefined') return false
    return window.localStorage.getItem('purchase.sidebar') === 'collapsed'
  })

  useEffect(() => {
    window.localStorage.setItem('purchase.sidebar', collapsed ? 'collapsed' : 'open')
  }, [collapsed])

  return [collapsed, setCollapsed] as const
}

export default function AppLayout({ children }: { children: ReactNode }) {
  const page = usePage()
  const user = page.props.user
  const keycloakEnabled = Boolean((page.props as { keycloakEnabled?: boolean }).keycloakEnabled)
  const currentPath = page.url.split('?')[0]
  const items = visibleNavigation(user?.role)
  const [collapsed, setCollapsed] = useCollapsed()
  const [drawerOpen, setDrawerOpen] = useState(false)

  const menuItems = useMemo<MenuProps['items']>(() => {
    const groups = ['Operasional', 'Data', 'Kontrol'] as const

    return groups
      .map((group) => {
        const groupItems = items
          .filter((item) => item.group === group)
          .map((item) => ({
            key: item.href,
            icon: icons[item.href],
            label: item.label,
          }))

        if (groupItems.length === 0) return null
        return { type: 'group' as const, label: group, children: groupItems }
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item))
  }, [items])

  const current = items.find(
    (item) => currentPath === item.href || currentPath.startsWith(`${item.href}/`)
  )
  const displayName = user?.fullName || user?.username || 'Pengguna'
  const role = user?.role ? roleLabels[user.role as AppRole] : undefined
  const initials = displayName
    .split(' ')
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join('')
    .toUpperCase()

  const navigate: MenuProps['onClick'] = ({ key }) => {
    setDrawerOpen(false)
    router.visit(key)
  }

  const userMenu: MenuProps = {
    items: [
      {
        key: 'identity',
        disabled: true,
        label: (
          <div className="user-menu__identity">
            <strong>{displayName}</strong>
            <span>{role ?? user?.username}</span>
          </div>
        ),
      },
      { type: 'divider' },
      {
        key: 'logout',
        label: keycloakEnabled ? (
          <a href="/auth/keycloak/logout" className="user-menu__logout">
            <LogOut size={16} /> Keluar
          </a>
        ) : (
          <Form route="session.destroy">
            <button type="submit" className="user-menu__logout">
              <LogOut size={16} /> Keluar
            </button>
          </Form>
        ),
      },
    ],
  }

  const navMenu = (
    <Menu
      mode="inline"
      inlineCollapsed={collapsed}
      selectedKeys={[currentPath]}
      items={menuItems}
      onClick={navigate}
      className="app-menu"
    />
  )

  return (
    <>
      <a className="skip-link" href="#main-content">
        Lewati ke konten
      </a>

      <div className={`app-shell${collapsed ? ' app-shell--collapsed' : ''}`}>
        <aside className="app-sidebar" aria-label="Navigasi utama">
          <div className="app-sidebar__brand">
            <Logo size={26} href="/dashboard" />
            {!collapsed && (
              <div className="app-sidebar__wordmark">
                <strong>DSI Purchase</strong>
              </div>
            )}
          </div>

          <div className="app-sidebar__nav">{navMenu}</div>

          <div className="app-sidebar__footer">
            {!collapsed && (
              <div className="app-sidebar__user">
                <Avatar size={34} className="app-avatar">
                  {initials}
                </Avatar>
                <div>
                  <strong>{displayName}</strong>
                  <span>{role ?? user?.username}</span>
                </div>
              </div>
            )}
            <Tooltip title={collapsed ? 'Buka sidebar' : 'Ciutkan sidebar'} placement="right">
              <Button
                type="text"
                className="app-sidebar__collapse"
                icon={collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
                onClick={() => setCollapsed(!collapsed)}
                aria-label={collapsed ? 'Buka sidebar' : 'Ciutkan sidebar'}
              />
            </Tooltip>
          </div>
        </aside>

        <div className="app-shell__body">
          <header className="app-header">
            <div className="app-header__left">
              <Button
                className="app-header__menu"
                type="text"
                icon={<MenuIcon size={20} />}
                aria-label="Buka menu navigasi"
                onClick={() => setDrawerOpen(true)}
              />
              <div className="app-breadcrumb">
                <Breadcrumb
                  items={
                    current?.href === '/dashboard'
                      ? [{ title: current?.label ?? 'Beranda' }]
                      : [
                          {
                            title: (
                              <Link href="/dashboard" className="app-breadcrumb__home">
                                Beranda
                              </Link>
                            ),
                          },
                          { title: current?.label ?? 'Halaman' },
                        ]
                  }
                />
              </div>
              <span className="app-header__mobile-title">{current?.label ?? 'DSI Purchase'}</span>
            </div>

            <div className="app-header__right">
              <ThemeToggle />
              <Dropdown menu={userMenu} trigger={['click']} placement="bottomRight">
                <button type="button" className="user-chip" title="Menu pengguna">
                  <Avatar size={30} className="app-avatar" aria-hidden="true">
                    {initials}
                  </Avatar>
                  <span className="user-chip__name">{displayName}</span>
                  <ChevronRight size={14} className="user-chip__chevron" />
                </button>
              </Dropdown>
            </div>
          </header>

          <main className="app-content" id="main-content">
            {children}
          </main>
        </div>
      </div>

      <Drawer
        title="Navigasi"
        placement="left"
        size={288}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        className="app-drawer"
        styles={{ body: { padding: 0 } }}
      >
        <div className="app-drawer__identity">
          <Avatar size={40} className="app-avatar">
            {initials}
          </Avatar>
          <div>
            <strong>{displayName}</strong>
            <span>{role ?? user?.username}</span>
          </div>
        </div>
        <Menu
          mode="inline"
          selectedKeys={[currentPath]}
          items={menuItems}
          onClick={navigate}
          className="app-menu app-menu--drawer"
        />
        <div className="app-drawer__footer">
          <ThemeToggle compact={false} />
          {keycloakEnabled ? (
            <Button href="/auth/keycloak/logout" type="text" icon={<LogOut size={17} />} block>
              Keluar
            </Button>
          ) : (
            <Form route="session.destroy">
              <Button type="text" icon={<LogOut size={17} />} htmlType="submit" block>
                Keluar
              </Button>
            </Form>
          )}
        </div>
      </Drawer>

      <FlashToasts />
    </>
  )
}
