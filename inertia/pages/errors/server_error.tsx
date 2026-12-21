import { Button } from 'antd'
import { router } from '@inertiajs/react'
import Logo from '~/components/logo'

export default function ServerError() {
  return (
    <div className="error-page">
      <div className="error-page__brand">
        <Logo size={28} />
        <span>Purchase App</span>
      </div>
      <div className="error-page__body">
        <p className="error-page__code">500</p>
        <h1>Terjadi kesalahan server</h1>
        <p>Coba lagi beberapa saat. Jika tetap gagal, hubungi administrator sistem.</p>
        <Button type="primary" onClick={() => router.visit('/dashboard')}>
          Kembali ke dashboard
        </Button>
      </div>
    </div>
  )
}
