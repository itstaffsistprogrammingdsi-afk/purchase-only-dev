import { Button } from 'antd'
import { router } from '@inertiajs/react'
import Logo from '~/components/logo'

export default function NotFound() {
  return (
    <div className="error-page">
      <div className="error-page__brand">
        <Logo size={28} />
        <span>Purchase App</span>
      </div>
      <div className="error-page__body">
        <p className="error-page__code">404</p>
        <h1>Halaman tidak ditemukan</h1>
        <p>Alamat yang dibuka tidak tersedia atau sudah dipindahkan.</p>
        <Button type="primary" onClick={() => router.visit('/dashboard')}>
          Kembali ke dashboard
        </Button>
      </div>
    </div>
  )
}
