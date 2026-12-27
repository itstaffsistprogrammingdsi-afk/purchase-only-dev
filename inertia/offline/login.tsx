import { useState, type FormEvent } from 'react'
import { LogIn, Moon, Sun } from 'lucide-react'
import logoMark from '~/assets/brand/logo-mark.png?inline'
import { BootstrapError, mobileLogin } from './api'
import { NATIVE_APP, ONLINE_MODE, writeDeviceName, writeToken } from './runtime'
import type { AppTheme } from './theme'
import type { BootstrapUser } from './types'
import { AlertModal, Field } from './ui'

/**
 * Login sekali saat perangkat online. Token hasil login dipakai untuk semua
 * request berikutnya, termasuk saat perangkat sudah tanpa jaringan.
 */
export default function LoginScreen({
  onLoggedIn,
  theme,
  onToggleTheme,
}: {
  onLoggedIn: (user: BootstrapUser) => void
  theme: AppTheme
  onToggleTheme: () => void
}) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const online = navigator.onLine

  async function submit(event: FormEvent) {
    event.preventDefault()

    if (!username.trim() || !password) {
      setError('Nama pengguna dan kata sandi wajib diisi.')
      return
    }

    setBusy(true)
    setError(null)

    const deviceName = `Android · ${new Date().toISOString().slice(0, 10)}`

    try {
      const payload = await mobileLogin(username.trim(), password, deviceName)
      writeToken(payload.token)
      writeDeviceName(deviceName)
      setPassword('')
      onLoggedIn(payload.user)
    } catch (caught) {
      setError(caught instanceof BootstrapError ? caught.message : 'Gagal masuk. Periksa koneksi.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="field-app">
      <header className="field-header">
        <div className="field-brand">
          <span className="field-brand__mark" aria-hidden="true">
            <img src={logoMark} alt="" />
          </span>
          <h1>DSI Purchase</h1>
        </div>
        <div className="field-header__actions">
          <button
            type="button"
            className="field-theme-toggle"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Aktifkan tema terang' : 'Aktifkan tema gelap'}
            title={theme === 'dark' ? 'Tema terang' : 'Tema gelap'}
          >
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </div>
      </header>

      <main className="field-main">
        <section className="field-card">
          <span className="field-eyebrow">Masuk perangkat</span>
          <h2>Masuk ke akun Anda</h2>
          <p className="field-note">
            {NATIVE_APP
              ? ONLINE_MODE
                ? 'APK Online langsung terhubung ke server. Koneksi internet wajib selama login dan pengisian; tidak ada penyimpanan atau antrean offline.'
                : 'APK Offline menyimpan pembelian di perangkat saat tidak ada koneksi, lalu mengirimkannya otomatis ke server saat online. Login pertama membutuhkan internet.'
              : ONLINE_MODE
                ? 'Mode lapangan langsung terhubung ke server. Koneksi internet diperlukan selama login dan pengisian.'
                : 'Pembelian tersimpan aman di perangkat ini dan dikirim otomatis ke server saat online. Login pertama membutuhkan internet.'}
          </p>

          <form onSubmit={submit}>
            <Field label="Nama pengguna" required>
              <input
                className="field-input"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
              />
            </Field>
            <Field label="Kata sandi" required>
              <input
                className="field-input"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
              />
            </Field>

            {error && (
              <AlertModal
                title="Gagal masuk"
                tone="error"
                message={error}
                onClose={() => setError(null)}
              />
            )}

            <button
              type="submit"
              className="field-button field-button--primary"
              disabled={busy || !online}
            >
              <LogIn size={16} />
              {busy ? 'Masuk…' : online ? 'Masuk' : 'Menunggu koneksi internet'}
            </button>
          </form>

          <p className="field-note">
            Token berlaku 90 hari dan hanya bisa dipakai akun ini. Hubungi admin jika perangkat
            hilang agar token dicabut.
          </p>
        </section>
      </main>
    </div>
  )
}
