import Logo from '~/components/logo'
import { type ReactNode } from 'react'
import { Boxes, Database, ShoppingCart } from 'lucide-react'
import FlashToasts from '~/components/flash_toasts'
import ThemeToggle from '~/components/theme_toggle'

const highlights = [
  {
    icon: <ShoppingCart size={18} strokeWidth={1.7} />,
    title: 'Purchase request',
    description: 'Ajukan kebutuhan, setujui, lalu pantau statusnya.',
  },
  {
    icon: <Boxes size={18} strokeWidth={1.7} />,
    title: 'Batch dan pembelian',
    description: 'Susun keberangkatan dan finalisasi pembelian supplier.',
  },
  {
    icon: <Database size={18} strokeWidth={1.7} />,
    title: 'Master data',
    description: 'Kelola referensi produk, gudang, divisi, dan satuan.',
  },
]

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="auth-shell">
        <aside className="auth-brand">
          <div className="auth-brand__top">
            <Logo size={30} href="/" />
            <span>Purchase App</span>
          </div>

          <div className="auth-brand__body">
            <p className="auth-brand__eyebrow">Ruang kerja purchase</p>
            <h1 className="auth-brand__title">
              Satu alur dari permintaan sampai pembelian supplier.
            </h1>
            <ul className="auth-highlights">
              {highlights.map((item) => (
                <li key={item.title}>
                  <span className="auth-highlights__icon">{item.icon}</span>
                  <div>
                    <strong>{item.title}</strong>
                    <p>{item.description}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <p className="auth-brand__foot">Akses internal · Data purchase dan gudang</p>
        </aside>

        <main className="auth-panel">
          <div className="auth-panel__top">
            <div className="auth-panel__mobile-brand">
              <Logo size={26} href="/" />
              <span>Purchase App</span>
            </div>
            <ThemeToggle />
          </div>
          <div className="auth-panel__form">{children}</div>
          <p className="auth-panel__foot">Hubungi superadmin bila akun belum memiliki akses.</p>
        </main>
      </div>
      <FlashToasts />
    </>
  )
}
