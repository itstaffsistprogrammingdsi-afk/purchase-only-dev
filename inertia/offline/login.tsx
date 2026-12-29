import { useEffect, useState, type FormEvent } from 'react'
import { KeyRound, LogIn, Moon, Sun } from 'lucide-react'
import logoMark from '~/assets/brand/logo-mark.png?inline'
import { BootstrapError, mobileLogin } from './api'
import {
  exchangeSatuDsiCode,
  fetchMobileAuthConfig,
  readPendingSatuDsi,
  startSatuDsiLogin,
  type MobileAuthConfig,
} from './satu_dsi'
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
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [authConfig, setAuthConfig] = useState<MobileAuthConfig | null>(null)
  const [configError, setConfigError] = useState<string | null>(null)
  const [configAttempt, setConfigAttempt] = useState(0)
  const online = navigator.onLine

  useEffect(() => {
    if (!NATIVE_APP) return
    const url = new URL(window.location.href)
    const authCode = url.searchParams.get('auth_code')
    const authError = url.searchParams.get('auth_error')
    const authState = url.searchParams.get('auth_state')
    if (!authCode && !authError && !authState) return

    const clean = `${url.pathname}${url.hash}`
    window.history.replaceState({}, document.title, clean)
    let active = true
    void Promise.resolve().then(async () => {
      if (!active) return
      if (authError) {
        setError(authError)
        return
      }
      if (!authCode) return
      const pending = readPendingSatuDsi()
      if (!pending || !authState || pending.state !== authState) {
        setError('Sesi login Satu DSI tidak valid. Silakan coba lagi.')
        return
      }

      const deviceName = `Android · ${new Date().toISOString().slice(0, 10)}`
      setBusy(true)
      setStatus('Menyelesaikan login Satu DSI…')
      try {
        const payload = await exchangeSatuDsiCode(authCode, pending.verifier, deviceName)
        if (!active) return
        writeToken(payload.token)
        writeDeviceName(deviceName)
        setPassword('')
        onLoggedIn(payload.user)
      } catch (caught) {
        if (!active) return
        setError(
          caught instanceof BootstrapError
            ? caught.message
            : 'Login Satu DSI gagal. Silakan coba lagi.'
        )
      } finally {
        if (active) {
          setBusy(false)
          setStatus(null)
        }
      }
    })
    return () => {
      active = false
    }
  }, [onLoggedIn])

  useEffect(() => {
    if (!NATIVE_APP) return
    let active = true
    fetchMobileAuthConfig()
      .then((config) => {
        if (active) setAuthConfig(config)
      })
      .catch(() => {
        if (active) setConfigError('Tidak dapat memeriksa metode login Satu DSI. Coba lagi.')
      })
    return () => {
      active = false
    }
  }, [configAttempt])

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

  async function startSso() {
    setBusy(true)
    setError(null)
    setStatus('Membuka halaman login Satu DSI…')
    try {
      await startSatuDsiLogin()
    } catch {
      setBusy(false)
      setStatus(null)
      setError('Gagal membuka halaman login Satu DSI. Periksa koneksi dan coba lagi.')
    }
  }

  const showSatuDsi = NATIVE_APP && authConfig?.keycloakEnabled === true
  const checkingConfig = NATIVE_APP && !authConfig && !configError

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
          <h2>{showSatuDsi ? 'Masuk dengan Satu DSI' : 'Masuk ke akun Anda'}</h2>
          <p className="field-note">
            {showSatuDsi
              ? 'Gunakan akun Satu DSI organisasi Anda. Hubungi superadmin jika akses belum aktif.'
              : NATIVE_APP
                ? ONLINE_MODE
                  ? 'APK Online langsung terhubung ke server. Koneksi internet wajib selama login dan pengisian; tidak ada penyimpanan atau antrean offline.'
                  : 'APK Offline menyimpan pembelian di perangkat saat tidak ada koneksi, lalu mengirimkannya otomatis ke server saat online. Login pertama membutuhkan internet.'
                : ONLINE_MODE
                  ? 'Mode lapangan langsung terhubung ke server. Koneksi internet diperlukan selama login dan pengisian.'
                  : 'Pembelian tersimpan aman di perangkat ini dan dikirim otomatis ke server saat online. Login pertama membutuhkan internet.'}
          </p>

          {checkingConfig ? (
            <p className="field-note">Memeriksa metode masuk…</p>
          ) : configError ? (
            <div className="field-stack">
              <p className="field-note">{configError}</p>
              <button
                type="button"
                className="field-button field-button--primary"
                onClick={() => {
                  setConfigError(null)
                  setConfigAttempt((value) => value + 1)
                }}
                disabled={!online || busy}
              >
                Coba lagi
              </button>
            </div>
          ) : showSatuDsi ? (
            <div className="field-stack">
              <button
                type="button"
                className="field-button field-button--primary"
                onClick={startSso}
                disabled={busy || !online}
              >
                <KeyRound size={16} />
                {busy
                  ? (status ?? 'Menunggu…')
                  : online
                    ? 'Masuk dengan Satu DSI'
                    : 'Menunggu koneksi internet'}
              </button>
              <p className="field-note">
                Anda akan diarahkan ke halaman login Satu DSI, lalu kembali ke aplikasi.
              </p>
            </div>
          ) : (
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
                {busy ? (status ?? 'Masuk…') : online ? 'Masuk' : 'Menunggu koneksi internet'}
              </button>
            </form>
          )}

          <p className="field-note">
            Token berlaku 90 hari dan hanya bisa dipakai akun ini. Hubungi admin jika perangkat
            hilang agar token dicabut.
          </p>
        </section>
      </main>
    </div>
  )
}
