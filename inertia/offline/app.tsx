import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CloudOff,
  Database,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { AuthExpiredError, fetchBootstrap } from './api'
import { roleLabels, type AppRole } from '~/lib/navigation'
import {
  formatBytes,
  getMeta,
  initializeDevice,
  listLocalVisits,
  localCounts,
  masterCounts,
  replaceMasters,
  requestPersistentStorage,
  setMeta,
  storageStatus,
  type BootstrapSummary,
  type LocalVisit,
  type MasterKind,
  type StorageStatus,
} from './store'
import type { BootstrapUser } from './types'

type Counts = Record<MasterKind, number>
type LocalCounts = Awaited<ReturnType<typeof localCounts>>

const emptyCounts: Counts = {
  supplier: 0,
  product: 0,
  batch: 0,
  warehouse: 0,
  division: 0,
  category: 0,
  type: 0,
  unit: 0,
}

function formatDateTime(value: string | null | undefined) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function totalMasters(counts: Counts) {
  return Object.values(counts).reduce((sum, value) => sum + value, 0)
}

function ReadinessRow({
  ready,
  title,
  description,
  action,
}: {
  ready: boolean
  title: string
  description: string
  action?: React.ReactNode
}) {
  return (
    <div className="field-readiness__row">
      <span className={`field-readiness__icon${ready ? ' is-ready' : ''}`} aria-hidden="true">
        {ready ? <Check size={15} strokeWidth={2.4} /> : <AlertTriangle size={15} />}
      </span>
      <div className="field-readiness__copy">
        <strong>{title}</strong>
        <span>{description}</span>
      </div>
      {action}
    </div>
  )
}

export default function OfflineApp() {
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  )
  const [user, setUser] = useState<BootstrapUser | null>(null)
  const [summary, setSummary] = useState<BootstrapSummary | null>(null)
  const [counts, setCounts] = useState<Counts>(emptyCounts)
  const [local, setLocal] = useState<LocalCounts>({ visits: 0, items: 0, photos: 0, pending: 0 })
  const [visits, setVisits] = useState<LocalVisit[]>([])
  const [storage, setStorage] = useState<StorageStatus | null>(null)
  const [deviceId, setDeviceId] = useState('')
  const [serviceWorkerReady, setServiceWorkerReady] = useState(!import.meta.env.PROD)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const refreshLocalState = useCallback(async () => {
    const [nextCounts, nextLocal, nextVisits, nextStorage] = await Promise.all([
      masterCounts(),
      localCounts(),
      listLocalVisits(),
      storageStatus(),
    ])

    setCounts(nextCounts)
    setLocal(nextLocal)
    setVisits(nextVisits)
    setStorage(nextStorage)
  }, [])

  useEffect(() => {
    let active = true

    async function load() {
      const nextDeviceId = await initializeDevice()
      const [cachedUser, cachedSummary] = await Promise.all([
        getMeta<BootstrapUser>('user'),
        getMeta<BootstrapSummary>('bootstrapSummary'),
      ])

      if (!active) return
      setDeviceId(nextDeviceId)
      setUser(cachedUser ?? null)
      setSummary(cachedSummary ?? null)
      await refreshLocalState()

      if ('serviceWorker' in navigator && import.meta.env.PROD) {
        const registration = await navigator.serviceWorker.getRegistration()
        if (registration?.active && active) setServiceWorkerReady(true)
        navigator.serviceWorker.ready
          .then(() => {
            if (active) setServiceWorkerReady(true)
          })
          .catch(() => undefined)
      }
    }

    load().catch(() => {
      if (active) setError('Data lokal tidak dapat dibaca. Coba muat ulang halaman.')
    })

    const goOnline = () => setOnline(true)
    const goOffline = () => setOnline(false)
    window.addEventListener('online', goOnline)
    window.addEventListener('offline', goOffline)

    return () => {
      active = false
      window.removeEventListener('online', goOnline)
      window.removeEventListener('offline', goOffline)
    }
  }, [refreshLocalState])

  async function prime() {
    if (!online) {
      setError('Perangkat sedang offline. Sambungkan ke internet untuk menyiapkan master data.')
      return
    }

    setBusy(true)
    setError(null)
    setNotice(null)

    try {
      const payload = await fetchBootstrap()
      await replaceMasters(payload.masters)

      const nextSummary: BootstrapSummary = {
        serverTime: payload.serverTime,
        syncedAt: new Date().toISOString(),
        captureTablesReady: payload.captureTablesReady,
        limits: payload.limits,
        truncated: payload.truncated,
        counts: payload.counts,
      }

      await Promise.all([
        setMeta('user', payload.user),
        setMeta('bootstrapSummary', nextSummary),
        setMeta('lastBootstrapAt', payload.serverTime),
      ])

      setUser(payload.user)
      setSummary(nextSummary)
      await refreshLocalState()
      setNotice(
        `Master data siap. ${payload.counts.products.toLocaleString('id-ID')} produk, ${payload.counts.suppliers.toLocaleString('id-ID')} supplier, ${payload.counts.batches.toLocaleString('id-ID')} batch tersimpan di perangkat.`
      )
    } catch (caught) {
      if (caught instanceof AuthExpiredError) {
        setError(caught.message)
      } else {
        setError(caught instanceof Error ? caught.message : 'Gagal menyiapkan mode offline.')
      }
    } finally {
      setBusy(false)
    }
  }

  async function makePersistent() {
    setBusy(true)
    setError(null)
    try {
      const persisted = await requestPersistentStorage()
      await refreshLocalState()
      setNotice(
        persisted
          ? 'Penyimpanan persisten aktif. Data lebih sulit dihapus browser.'
          : 'Browser belum memberikan penyimpanan persisten. Data tetap tersimpan, tetapi bisa dibersihkan saat ruang menipis.'
      )
    } catch {
      setError('Gagal meminta penyimpanan persisten.')
    } finally {
      setBusy(false)
    }
  }

  async function updateApp() {
    if (!('serviceWorker' in navigator)) return
    setBusy(true)
    setError(null)
    try {
      const registration = await navigator.serviceWorker.getRegistration()
      await registration?.update()
      setNotice('Pemeriksaan versi selesai. Versi baru diterapkan saat aplikasi dibuka ulang.')
    } catch {
      setError('Gagal memeriksa versi aplikasi.')
    } finally {
      setBusy(false)
    }
  }

  const masterTotal = totalMasters(counts)
  const appReady = serviceWorkerReady
  const masterReady = Boolean(summary) && masterTotal > 0
  const usagePercent = storage?.quota ? Math.min(100, (storage.usage / storage.quota) * 100) : 0
  const storageReady = Boolean(storage?.supported && storage.quota > 0 && usagePercent < 80)
  const sessionReady = Boolean(user)
  const ready = appReady && masterReady && storageReady && sessionReady

  const lastSync = useMemo(() => summary?.syncedAt ?? null, [summary?.syncedAt])

  return (
    <div className="field-app">
      <header className="field-header">
        <div className="field-brand">
          <span className="field-brand__mark" aria-hidden="true">
            <Smartphone size={19} />
          </span>
          <div>
            <span className="field-brand__eyebrow">Purchase / Lapangan</span>
            <h1>Pembelian Lapangan</h1>
          </div>
        </div>
        <div className={`field-network${online ? ' is-online' : ''}`}>
          {online ? <Wifi size={14} /> : <WifiOff size={14} />}
          {online ? 'Online' : 'Offline'}
        </div>
      </header>

      {!online && (
        <div className="field-banner field-banner--offline" role="status">
          <CloudOff size={17} />
          <span>
            Mode offline. Data tetap tersimpan di perangkat ini. Sinkronkan master saat koneksi
            kembali.
          </span>
        </div>
      )}

      {error && (
        <div className="field-banner field-banner--error" role="alert">
          <AlertTriangle size={17} />
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label="Tutup pesan">
            ×
          </button>
        </div>
      )}

      {notice && (
        <div className="field-banner field-banner--success" role="status">
          <Check size={17} />
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Tutup pesan">
            ×
          </button>
        </div>
      )}

      <main className="field-main">
        <section className="field-hero">
          <div>
            <span className="field-hero__eyebrow">Persiapan perangkat</span>
            <h2>{ready ? 'Siap dipakai di lokasi' : 'Siapkan sebelum berangkat'}</h2>
            <p>
              Unduh master data sekali saat online. Setelah itu batch, supplier, item, dan foto bisa
              dibuat tanpa jaringan.
            </p>
          </div>
          <div className="field-hero__actions">
            <button
              type="button"
              className="field-button field-button--primary"
              onClick={prime}
              disabled={!online || busy}
            >
              <RefreshCw size={16} className={busy ? 'is-spinning' : undefined} />
              {summary ? 'Sinkronkan master' : 'Siapkan mode offline'}
            </button>
            {!serviceWorkerReady && (
              <button type="button" className="field-button" onClick={updateApp} disabled={busy}>
                Periksa versi aplikasi
              </button>
            )}
          </div>
        </section>

        <section className="field-card" aria-labelledby="readiness-title">
          <div className="field-card__head">
            <div>
              <span className="field-eyebrow">Checklist</span>
              <h3 id="readiness-title">Kesiapan offline</h3>
            </div>
            <span className={`field-state${ready ? ' is-ready' : ''}`}>
              {ready ? 'Siap' : 'Belum siap'}
            </span>
          </div>

          <div className="field-readiness">
            <ReadinessRow
              ready={appReady}
              title="Aplikasi tersimpan"
              description={
                serviceWorkerReady
                  ? 'Shell aplikasi tersedia untuk dibuka tanpa jaringan.'
                  : 'Aktif setelah aplikasi dibuka sekali pada build production.'
              }
            />
            <ReadinessRow
              ready={masterReady}
              title="Master data"
              description={
                summary
                  ? `${masterTotal.toLocaleString('id-ID')} baris · sinkron ${formatDateTime(lastSync)}`
                  : 'Belum ada master data di perangkat.'
              }
            />
            <ReadinessRow
              ready={storageReady}
              title="Penyimpanan perangkat"
              description={
                storage
                  ? `${formatBytes(storage.usage)} terpakai dari ${formatBytes(storage.quota)}${storage.persisted ? ' · persisten' : ''}`
                  : 'Memeriksa ruang penyimpanan…'
              }
              action={
                storage?.supported && !storage.persisted ? (
                  <button
                    type="button"
                    className="field-link-button"
                    onClick={makePersistent}
                    disabled={busy}
                  >
                    Aktifkan
                  </button>
                ) : undefined
              }
            />
            <ReadinessRow
              ready={sessionReady}
              title="Sesi pengguna"
              description={
                user
                  ? `${user.fullName ?? user.username} · ${roleLabels[user.role as AppRole] ?? user.role}`
                  : 'Masuk saat online untuk menyimpan sesi di perangkat.'
              }
            />
          </div>

          {summary?.truncated.products && (
            <p className="field-note">
              Daftar produk mencapai batas cache. Produk lain dapat dicari saat online atau dibuat
              sebagai kandidat baru.
            </p>
          )}
        </section>

        <section className="field-stats" aria-label="Ringkasan data">
          <article className="field-stat">
            <Database size={18} />
            <strong>{counts.supplier.toLocaleString('id-ID')}</strong>
            <span>Supplier</span>
          </article>
          <article className="field-stat">
            <Database size={18} />
            <strong>{counts.product.toLocaleString('id-ID')}</strong>
            <span>Produk</span>
          </article>
          <article className="field-stat">
            <Database size={18} />
            <strong>{counts.batch.toLocaleString('id-ID')}</strong>
            <span>Batch</span>
          </article>
          <article className="field-stat">
            <HardDrive size={18} />
            <strong>{local.visits.toLocaleString('id-ID')}</strong>
            <span>Kunjungan lokal</span>
          </article>
        </section>

        <section className="field-card" aria-labelledby="visits-title">
          <div className="field-card__head">
            <div>
              <span className="field-eyebrow">Draft lapangan</span>
              <h3 id="visits-title">Kunjungan di perangkat</h3>
            </div>
            <span className="field-count">{visits.length}</span>
          </div>

          {visits.length === 0 ? (
            <div className="field-empty">
              <ShieldCheck size={26} />
              <strong>Belum ada kunjungan lokal</strong>
              <span>
                Form kunjungan, item, dan foto sisi akan tersedia pada fase capture berikutnya.
                Fondasi penyimpanan dan master data sudah siap.
              </span>
            </div>
          ) : (
            <ul className="field-visit-list">
              {visits.map((visit) => (
                <li key={visit.id} className="field-visit">
                  <div>
                    <strong>{visit.name}</strong>
                    <span>
                      {visit.batchNumber ?? 'Batch baru'} · {visit.supplierName ?? 'Supplier baru'}
                    </span>
                  </div>
                  <span className={`field-sync field-sync--${visit.syncState}`}>
                    {visit.syncState === 'synced' ? 'Tersinkron' : 'Tersimpan di perangkat'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="field-card field-card--quiet">
          <div className="field-card__head">
            <div>
              <span className="field-eyebrow">Perangkat</span>
              <h3>Informasi sesi</h3>
            </div>
          </div>
          <dl className="field-meta">
            <div>
              <dt>Device ID</dt>
              <dd className="field-mono">{deviceId.slice(0, 18)}…</dd>
            </div>
            <div>
              <dt>Terakhir sinkron</dt>
              <dd>{formatDateTime(lastSync)}</dd>
            </div>
            <div>
              <dt>Status tabel capture</dt>
              <dd>{summary?.captureTablesReady ? 'Siap' : 'Belum terverifikasi'}</dd>
            </div>
            <div>
              <dt>Ruang terpakai</dt>
              <dd>{storage ? formatBytes(storage.usage) : '—'}</dd>
            </div>
          </dl>
          {storage && (
            <div
              className="field-meter"
              aria-label={`Penyimpanan terpakai ${usagePercent.toFixed(0)} persen`}
            >
              <span style={{ width: `${usagePercent}%` }} />
            </div>
          )}
        </section>

        <footer className="field-footer">
          {online ? (
            <a href="/dashboard" className="field-back">
              <ArrowLeft size={15} /> Kembali ke aplikasi
            </a>
          ) : (
            <span className="field-back field-back--muted">
              <ArrowLeft size={15} /> Kembali saat online
            </span>
          )}
          <span>Fase 1 · fondasi offline</span>
        </footer>
      </main>
    </div>
  )
}
