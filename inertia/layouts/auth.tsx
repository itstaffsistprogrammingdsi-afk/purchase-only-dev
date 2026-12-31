import Logo from '~/components/logo'
import { type ReactNode } from 'react'
import ThemeToggle from '~/components/theme_toggle'

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="auth-shell">
      <aside className="auth-brand">
        <div className="auth-brand__top">
          <Logo size={30} href="/" />
          <span>DSI Purchase</span>
        </div>
        <div className="auth-brand__body">
          <p className="auth-brand__title">Dari permintaan sampai pembelian supplier.</p>
        </div>
      </aside>

      <main className="auth-panel">
        <div className="auth-panel__top">
          <div className="auth-panel__mobile-brand">
            <Logo size={26} href="/" />
            <span>DSI Purchase</span>
          </div>
          <ThemeToggle />
        </div>
        <div className="auth-panel__form">{children}</div>
      </main>
    </div>
  )
}
