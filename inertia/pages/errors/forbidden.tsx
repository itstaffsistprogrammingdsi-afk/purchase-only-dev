import { Button } from 'antd'
import { router } from '@inertiajs/react'
import Logo from '~/components/logo'

export default function Forbidden() {
  return (
    <div className="error-page">
      <div className="error-page__brand">
        <Logo size={28} />
        <span>DSI Purchase</span>
      </div>
      <div className="error-page__body">
        <p className="error-page__code">403</p>
        <h1>Akses belum tersedia</h1>
        <p>
          Akun Anda belum memiliki izin untuk membuka halaman ini. Hubungi admin bila Anda
          memerlukan akses.
        </p>
        <Button type="primary" onClick={() => router.visit('/dashboard')}>
          Kembali ke Beranda
        </Button>
      </div>
    </div>
  )
}
