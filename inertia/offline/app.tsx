import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronRight,
  CloudOff,
  Database,
  HardDrive,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { AuthExpiredError, fetchBootstrap, mobileLogout, submitCapturedVisit } from './api'
import LoginScreen from './login'
import { NATIVE_APP, readToken, writeToken } from './runtime'
import { roleLabels, type AppRole } from '~/lib/navigation'
import {
  deleteVisitWithChildren,
  emptyItem,
  emptyVisit,
  formatBytes,
  getItem,
  getMeta,
  getVisit,
  initializeDevice,
  isPrimed,
  listItems,
  loadMasterOptions,
  localCounts,
  localDraftSummaries,
  masterCounts,
  replaceMasters,
  requestPersistentStorage,
  saveItem,
  saveVisit,
  setMeta,
  storageStatus,
  touchVisit,
  type LocalItem,
  type LocalVisit,
  type MasterKind,
  type MasterOptions,
  type BootstrapSummary,
  type StorageStatus,
  type VisitDraftSummary,
} from './store'
import ItemEditor from './item_editor'
import VisitDetail from './visit_detail'
import VisitForm from './visit_form'
import { pendingSyncCount, syncLocalDrafts, type SyncProgress } from './sync'
import { assessVisitCompleteness, issueSummary } from './completeness'
import { formatDateTime } from './ui'
import type { BootstrapUser } from './types'

type ItemFocus = 'photos' | 'dimensions' | 'details'
type Route =
  | { name: 'home' }
  | { name: 'new' }
  | { name: 'visit'; visitId: string }
  | { name: 'editVisit'; visitId: string }
  | { name: 'item'; visitId: string; itemId: string; focus?: ItemFocus }

type Counts = Record<MasterKind, number>
type LocalCounts = Awaited<ReturnType<typeof localCounts>>

/**
 * Identitas user disuntik oleh server saat halaman offline dibuka dengan sesi
 * aktif. Dengan begitu perangkat bisa membuat draft tanpa perlu mengunduh
 * master data lebih dulu.
 */
function injectedUser(): BootstrapUser | null {
  const root = document.getElementById('offline-root')
  const data = root?.dataset
  if (!data?.userId || !data.userUsername) return null
  return {
    id: data.userId,
    username: data.userUsername,
    fullName: data.userName || null,
    role: data.userRole || '',
  }
}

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

const emptyOptions: MasterOptions = {
  supplier: [],
  product: [],
  batch: [],
  warehouse: [],
  division: [],
  category: [],
  type: [],
  unit: [],
}

function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/'
  const parts = path.split('/').filter(Boolean)

  if (parts[0] === 'new') return { name: 'new' }
  if (parts[0] === 'visit' && parts[1]) {
    if (parts[2] === 'edit') return { name: 'editVisit', visitId: parts[1] }
    if (parts[2] === 'item' && parts[3]) {
      const focus: ItemFocus | undefined =
        parts[4] === 'photos' || parts[4] === 'dimensions' || parts[4] === 'details'
          ? parts[4]
          : undefined
      return { name: 'item', visitId: parts[1], itemId: parts[3], ...(focus ? { focus } : {}) }
    }
    return { name: 'visit', visitId: parts[1] }
  }

  return { name: 'home' }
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

function VisitCard({ visit, onClick }: { visit: VisitDraftSummary; onClick: () => void }) {
  return (
    <button type="button" className="field-visit-card" onClick={onClick}>
      <span className="field-visit-card__main">
        <strong>{visit.name}</strong>
        <span>
          {visit.batchNumber ?? 'Batch baru'} · {visit.supplierName ?? 'Supplier baru'}
        </span>
        <span className="field-visit-card__meta">
          {visit.itemCount} item · {visit.photoCount} foto · {formatDateTime(visit.updatedAt)}
        </span>
      </span>
      <span className="field-visit-card__side">
        <span
          className={`field-state${
            visit.syncState === 'synced'
              ? ' is-ready'
              : visit.syncState === 'conflict' || visit.syncState === 'failed'
                ? ' is-danger'
                : ''
          }`}
        >
          {visit.syncState === 'synced'
            ? 'Tersinkron'
            : visit.syncState === 'conflict'
              ? 'Konflik'
              : visit.syncState === 'failed'
                ? 'Gagal'
                : visit.syncState === 'syncing'
                  ? 'Mengirim'
                  : visit.status === 'ready'
                    ? 'Siap sync'
                    : 'Draft'}
        </span>
        <ChevronRight size={17} />
      </span>
    </button>
  )
}

export default function OfflineApp() {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash))
  const [online, setOnline] = useState(() => navigator.onLine)
  const [user, setUser] = useState<BootstrapUser | null>(null)
  const [summary, setSummary] = useState<BootstrapSummary | null>(null)
  const [counts, setCounts] = useState<Counts>(emptyCounts)
  const [local, setLocal] = useState<LocalCounts>({ visits: 0, items: 0, photos: 0, pending: 0 })
  const [drafts, setDrafts] = useState<VisitDraftSummary[]>([])
  const [options, setOptions] = useState<MasterOptions>(emptyOptions)
  const [visit, setVisit] = useState<LocalVisit | null>(null)
  const [items, setItems] = useState<LocalItem[]>([])
  const [currentItem, setCurrentItem] = useState<LocalItem | null>(null)
  const [storage, setStorage] = useState<StorageStatus | null>(null)
  const [pendingSync, setPendingSync] = useState(0)
  const [syncing, setSyncing] = useState(false)
  const [syncProgress, setSyncProgress] = useState<SyncProgress | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [deviceId, setDeviceId] = useState('')
  const [serviceWorkerReady, setServiceWorkerReady] = useState(NATIVE_APP || !import.meta.env.PROD)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [authenticated, setAuthenticated] = useState(() => !NATIVE_APP || Boolean(readToken()))
  const addingItemRef = useRef(false)

  const navigate = useCallback((path: string) => {
    const next = path.startsWith('/') ? path : `/${path}`
    if (window.location.hash === `#${next}`) {
      setRoute(parseRoute(`#${next}`))
      return
    }
    window.location.hash = next
  }, [])

  useEffect(() => {
    const onHashChange = () => setRoute(parseRoute(window.location.hash))
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const refreshHome = useCallback(async () => {
    const [nextCounts, nextLocal, nextDrafts, nextStorage, nextOptions] = await Promise.all([
      masterCounts(),
      localCounts(),
      localDraftSummaries(),
      storageStatus(),
      loadMasterOptions(),
    ])
    setCounts(nextCounts)
    setLocal(nextLocal)
    setDrafts(nextDrafts)
    setStorage(nextStorage)
    setOptions(nextOptions)
  }, [])

  const prime = useCallback(
    async (config?: { quiet?: boolean }) => {
      const quiet = config?.quiet ?? false

      if (!navigator.onLine) {
        if (quiet) {
          setNotice('Master data belum bisa diunduh tanpa koneksi. Draft tetap bisa dibuat.')
        } else {
          setError('Perangkat sedang offline. Sambungkan ke internet untuk menyiapkan master data.')
        }
        return
      }

      setBusy(true)
      setError(null)
      setNotice(null)

      try {
        const payload = await fetchBootstrap()
        await replaceMasters(payload.masters)

        const nextSummary = {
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
        await refreshHome()
        setNotice(
          `Master data siap. ${payload.counts.products.toLocaleString('id-ID')} produk, ${payload.counts.suppliers.toLocaleString('id-ID')} supplier, ${payload.counts.batches.toLocaleString('id-ID')} batch tersimpan di perangkat.`
        )
      } catch (caught) {
        if (caught instanceof AuthExpiredError && NATIVE_APP) {
          writeToken(null)
          setAuthenticated(false)
        }

        const message =
          caught instanceof AuthExpiredError
            ? caught.message
            : caught instanceof Error
              ? caught.message
              : 'Gagal menyiapkan mode offline.'

        if (quiet) {
          setNotice(`Master data belum bisa diunduh. ${message} Draft tetap bisa dibuat.`)
        } else {
          setError(message)
        }
      } finally {
        setBusy(false)
      }
    },
    [refreshHome]
  )

  const handleLoggedIn = useCallback(
    async (nextUser: BootstrapUser) => {
      setUser(nextUser)
      setAuthenticated(true)
      await setMeta('user', nextUser)
      void prime({ quiet: true })
    },
    [prime]
  )

  const handleLogout = useCallback(async () => {
    await mobileLogout()
    writeToken(null)
    await setMeta('user', null)
    setUser(null)
    setAuthenticated(false)
  }, [])

  useEffect(() => {
    let active = true
    if (!user) {
      return
    }
    pendingSyncCount(user.id)
      .then((count) => {
        if (active) setPendingSync(count.total)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [user, drafts, local, items])

  useEffect(() => {
    let active = true

    async function load() {
      const nextDeviceId = await initializeDevice()
      const [cachedUser, cachedSummary] = await Promise.all([
        getMeta<BootstrapUser>('user'),
        getMeta<BootstrapSummary>('bootstrapSummary'),
      ])
      const injected = injectedUser()
      const nextUser = injected ?? cachedUser ?? null

      if (injected) await setMeta('user', injected)

      if (!active) return
      setDeviceId(nextDeviceId)
      setUser(nextUser)
      setSummary(cachedSummary ?? null)
      await refreshHome()

      if (
        active &&
        navigator.onLine &&
        !(nextUser && cachedSummary) &&
        (!NATIVE_APP || readToken())
      ) {
        void prime({ quiet: true })
      }

      if ('serviceWorker' in navigator && import.meta.env.PROD) {
        const registration = await navigator.serviceWorker.getRegistration()
        if (registration?.active && active) setServiceWorkerReady(true)
        navigator.serviceWorker.ready
          .then(() => {
            if (active) setServiceWorkerReady(true)
          })
          .catch(() => undefined)
      }

      const params = new URLSearchParams(window.location.search)
      const linkedVisit = params.get('visit')
      if (!window.location.hash && linkedVisit) navigate(`/visit/${linkedVisit}`)
    }

    load().catch(() => {
      if (active) setError('Data lokal tidak dapat dibaca. Coba muat ulang halaman.')
    })

    const goOnline = () => {
      setOnline(true)
      if (NATIVE_APP && !readToken()) return
      isPrimed()
        .then((ready) => {
          if (!ready) void prime({ quiet: true })
        })
        .catch(() => undefined)
    }
    const goOffline = () => setOnline(false)
    window.addEventListener('online', goOnline)
    window.addEventListener('offline', goOffline)

    return () => {
      active = false
      window.removeEventListener('online', goOnline)
      window.removeEventListener('offline', goOffline)
    }
  }, [navigate, prime, refreshHome])

  useEffect(() => {
    let active = true

    async function loadRoute() {
      if (route.name === 'home' || route.name === 'new') {
        setVisit(null)
        setItems([])
        setCurrentItem(null)
        if (route.name === 'home') await refreshHome()
        return
      }

      const nextVisit = await getVisit(route.visitId)
      if (!nextVisit) {
        if (!active) return
        setError('Kunjungan tidak ditemukan.')
        navigate('/')
        return
      }

      const locked =
        nextVisit.submitStatus === 'finalized' || nextVisit.submitStatus === 'pending_review'
      if (locked && (route.name === 'editVisit' || route.name === 'item')) {
        navigate(`/visit/${nextVisit.id}`)
        return
      }

      const nextItems = await listItems(nextVisit.id)
      if (!active) return
      setVisit(nextVisit)
      setItems(nextItems)

      if (route.name === 'item') {
        const nextItem = await getItem(route.itemId)
        if (!nextItem) {
          setError('Item tidak ditemukan.')
          navigate(`/visit/${nextVisit.id}`)
          return
        }
        if (active) setCurrentItem(nextItem)
      } else {
        setCurrentItem(null)
      }
    }

    loadRoute().catch(() => {
      if (active) setError('Data kunjungan tidak dapat dibaca.')
    })

    return () => {
      active = false
    }
  }, [navigate, refreshHome, route])

  async function makePersistent() {
    setBusy(true)
    setError(null)
    try {
      const persisted = await requestPersistentStorage()
      await refreshHome()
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

  async function syncDrafts() {
    if (!user) return
    if (!online) {
      setError('Perangkat sedang offline. Data tetap tersimpan di perangkat.')
      return
    }

    setSyncing(true)
    setError(null)
    setNotice(null)
    setSyncProgress(null)

    try {
      const result = await syncLocalDrafts(user.id, (progress) => setSyncProgress(progress))
      await refreshHome()
      const syncMessage = `${result.visits} kunjungan, ${result.items} item, ${result.photos} foto, ${result.measurements} ukuran tersinkron.`
      if (result.conflicts > 0 || result.failed > 0 || result.skipped > 0) {
        setNotice(syncMessage)
        setError(
          `${result.conflicts} konflik, ${result.failed} gagal, ${result.skipped} berubah saat sync. Buka draft berstatus konflik/gagal atau sinkronkan lagi.`
        )
      } else {
        setNotice(syncMessage)
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Sinkronisasi gagal.')
    } finally {
      setSyncing(false)
      setSyncProgress(null)
    }
  }

  async function submitVisit(currentVisit: LocalVisit) {
    if (!user) return
    if (!online) {
      setError('Perangkat sedang offline. Sambungkan ke internet untuk finalisasi.')
      return
    }

    if (currentVisit.submitStatus !== 'pending_review') {
      const currentItems = await listItems(currentVisit.id)
      const assessment = await assessVisitCompleteness(currentVisit, currentItems)
      if (!assessment.ready) {
        setError(`Finalisasi belum bisa dimulai. Lengkapi dulu: ${issueSummary(assessment.issues)}`)
        return
      }
    }

    setSubmitting(true)
    setError(null)
    setNotice(null)
    setSyncProgress(null)

    try {
      const sync = await syncLocalDrafts(user.id, (progress) => setSyncProgress(progress))
      if (sync.conflicts > 0 || sync.failed > 0 || sync.skipped > 0) {
        setError('Sinkronisasi belum bersih. Perbaiki konflik/gagal lalu coba finalisasi lagi.')
        return
      }

      const latest = await getVisit(currentVisit.id)
      if (!latest) throw new Error('Kunjungan tidak ditemukan.')

      const clientMutationId = latest.submitMutationId ?? crypto.randomUUID()
      const fieldFinalizedAt = latest.fieldFinalizedAt ?? new Date().toISOString()
      const result = await submitCapturedVisit(latest.id, {
        clientMutationId,
        deviceId,
        fieldFinalizedAt,
        version: latest.version,
      })

      const next: LocalVisit = {
        ...latest,
        submitStatus: result.status as LocalVisit['submitStatus'],
        submitMessage: result.message ?? null,
        submitBlockers: result.blockers ?? null,
        supplierPurchaseId: result.supplierPurchaseId ?? null,
        purchaseBatchId: result.purchaseBatchId ?? latest.purchaseBatchId,
        supplierId: result.supplierId ?? latest.supplierId,
        submittedAt: Date.now(),
        submitMutationId: clientMutationId,
        fieldFinalizedAt: result.fieldFinalizedAt ?? fieldFinalizedAt,
        updatedAt: Date.now(),
      }

      await saveVisit(next)
      setVisit(next)
      await refreshHome()

      if (result.status === 'finalized') {
        setNotice('Pembelian final dibuat. Buka tab Online untuk melihat detailnya.')
      } else if (result.status === 'pending_review') {
        setNotice('Menunggu review produk. Tekan Cek status setelah reviewer menyelesaikan.')
      } else {
        setError(result.message ?? 'Finalisasi belum dapat diselesaikan.')
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Finalisasi gagal.')
    } finally {
      setSubmitting(false)
      setSyncProgress(null)
    }
  }

  async function addItemToVisit(currentVisit: LocalVisit): Promise<boolean> {
    if (!user || addingItemRef.current) return false
    addingItemRef.current = true
    setBusy(true)
    setError(null)
    try {
      const item = emptyItem(currentVisit, user.id)
      await saveItem(item)
      await touchVisit(currentVisit.id)
      setItems(await listItems(currentVisit.id))
      navigate(`/visit/${currentVisit.id}/item/${item.id}`)
      return true
    } catch {
      setError('Item baru gagal dibuat.')
      return false
    } finally {
      addingItemRef.current = false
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
  const canCapture = Boolean(user)
  const lastSync = summary?.syncedAt ?? null
  const draftVisit = useMemo(
    () => (user && route.name === 'new' ? emptyVisit(user.id) : null),
    [route.name, user]
  )
  const myDrafts = useMemo(
    () => drafts.filter((draft) => !user || draft.ownerId === user.id),
    [drafts, user]
  )

  const home = (
    <>
      <section className="field-hero">
        <div>
          <span className="field-hero__eyebrow">Persiapan perangkat</span>
          <h2>
            {ready
              ? 'Siap dipakai di lokasi'
              : canCapture
                ? 'Bisa dipakai tanpa master'
                : 'Siapkan sebelum berangkat'}
          </h2>
          <p>
            Unduh master data sekali saat online agar supplier, batch, dan produk lama bisa dipilih.
            Tanpa master pun kunjungan bisa dibuat dengan mengetik data baru; tujuan dilengkapi saat
            online sebelum finalisasi. Panduan ukur dari foto juga tersimpan untuk dipakai tanpa
            jaringan.
          </p>
        </div>
        <div className="field-hero__actions">
          {canCapture ? (
            <button
              type="button"
              className="field-button field-button--primary"
              onClick={() => navigate('/new')}
            >
              <Plus size={16} />
              Buat pembelian offline
            </button>
          ) : (
            <button
              type="button"
              className="field-button field-button--primary"
              onClick={() => void prime()}
              disabled={!online || busy}
            >
              <RefreshCw size={16} className={busy ? 'is-spinning' : undefined} />
              Siapkan mode offline
            </button>
          )}
          {canCapture && (
            <button
              type="button"
              className="field-button"
              onClick={() => void prime()}
              disabled={!online || busy}
            >
              <RefreshCw size={16} className={busy ? 'is-spinning' : undefined} />
              Sinkronkan master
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
              NATIVE_APP
                ? 'Aset aplikasi sudah terpasang di perangkat ini.'
                : serviceWorkerReady
                  ? 'Shell aplikasi tersedia untuk dibuka tanpa jaringan.'
                  : 'Aktif setelah aplikasi dibuka sekali pada build production.'
            }
          />
          <ReadinessRow
            ready
            title="Panduan ukur"
            description="Tersimpan di aplikasi; bisa dibuka tanpa jaringan lewat tombol ? di layar ukur."
          />
          <ReadinessRow
            ready={masterReady}
            title="Master data"
            description={
              summary
                ? `${masterTotal.toLocaleString('id-ID')} baris · sinkron ${formatDateTime(lastSync)}`
                : 'Belum diunduh. Opsional; tanpa master pun kunjungan bisa dibuat.'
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
            action={
              NATIVE_APP && user ? (
                <button
                  type="button"
                  className="field-link-button"
                  onClick={handleLogout}
                  disabled={busy}
                >
                  Keluar
                </button>
              ) : undefined
            }
          />
        </div>

        {!serviceWorkerReady && (
          <button type="button" className="field-link-button" onClick={updateApp} disabled={busy}>
            Periksa versi aplikasi
          </button>
        )}
      </section>

      {pendingSync > 0 && (
        <section className="field-card field-sync-card">
          <div className="field-sync-card__copy">
            <span className="field-eyebrow">Sinkronisasi</span>
            <strong>{pendingSync} perubahan belum tersinkron</strong>
            <span>
              {syncing && syncProgress
                ? `${syncProgress.label} · ${syncProgress.current}/${syncProgress.total}`
                : 'Kunjungan, item, dan foto akan diunggah ke server.'}
            </span>
          </div>
          <button
            type="button"
            className="field-button field-button--primary"
            onClick={syncDrafts}
            disabled={!online || syncing}
          >
            <RefreshCw size={16} className={syncing ? 'is-spinning' : undefined} />
            {syncing ? 'Menyinkronkan…' : 'Sinkronkan draft'}
          </button>
        </section>
      )}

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
          <strong>{local.items.toLocaleString('id-ID')}</strong>
          <span>Item lokal</span>
        </article>
      </section>

      <section className="field-card" aria-labelledby="visits-title">
        <div className="field-card__head">
          <div>
            <span className="field-eyebrow">Draft offline</span>
            <h3 id="visits-title">Kunjungan di perangkat</h3>
          </div>
          <span className="field-count">{myDrafts.length}</span>
        </div>

        {myDrafts.length === 0 ? (
          <div className="field-empty">
            <ShieldCheck size={26} />
            <strong>Belum ada kunjungan lokal</strong>
            <span>
              Buat kunjungan pertama untuk mencatat batch, supplier, item, dan foto barang tanpa
              jaringan.
            </span>
            {canCapture ? (
              <button
                type="button"
                className="field-button field-button--primary"
                onClick={() => navigate('/new')}
              >
                Buat kunjungan
              </button>
            ) : (
              <span className="field-empty__hint">Siapkan master data terlebih dahulu.</span>
            )}
          </div>
        ) : (
          <ul className="field-visit-list">
            {myDrafts.map((draft) => (
              <li key={draft.id}>
                <VisitCard visit={draft} onClick={() => navigate(`/visit/${draft.id}`)} />
              </li>
            ))}
          </ul>
        )}

        {myDrafts.length > 0 && canCapture && (
          <button type="button" className="field-add-button" onClick={() => navigate('/new')}>
            <Plus size={16} /> Buat kunjungan baru
          </button>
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
          <a href="/supplier-purchases?mode=lapangan" className="field-back">
            <ArrowLeft size={15} /> Kembali ke Pembelian
          </a>
        ) : (
          <span className="field-back field-back--muted">
            <ArrowLeft size={15} /> Kembali saat online
          </span>
        )}
        <span>Fase 2 · capture offline</span>
      </footer>
    </>
  )

  if (!authenticated) {
    return <LoginScreen onLoggedIn={handleLoggedIn} />
  }

  return (
    <div className="field-app">
      <header className="field-header">
        <div className="field-brand">
          <span className="field-brand__mark" aria-hidden="true">
            <Smartphone size={19} />
          </span>
          <div>
            <span className="field-brand__eyebrow">Purchase / Offline</span>
            <h1>Pembelian Offline</h1>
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
        {route.name === 'home' && home}

        {route.name === 'new' && draftVisit && (
          <VisitForm
            visit={draftVisit}
            options={options}
            isNew
            onSaved={(next) => {
              setVisit(next)
              setNotice('Kunjungan tersimpan di perangkat.')
              navigate(`/visit/${next.id}`)
            }}
            onCancel={() => navigate('/')}
            setError={setError}
          />
        )}

        {route.name === 'editVisit' && visit && (
          <VisitForm
            visit={visit}
            options={options}
            isNew={false}
            onSaved={(next) => {
              setVisit(next)
              setNotice('Kunjungan diperbarui.')
              navigate(`/visit/${next.id}`)
            }}
            onCancel={() => navigate(`/visit/${visit.id}`)}
            setError={setError}
          />
        )}

        {route.name === 'visit' && visit && (
          <VisitDetail
            visit={visit}
            items={items}
            onEditVisit={() => navigate(`/visit/${visit.id}/edit`)}
            onAddItem={() => void addItemToVisit(visit)}
            onEditItem={(itemId, focus) =>
              navigate(`/visit/${visit.id}/item/${itemId}${focus ? `/${focus}` : ''}`)
            }
            onBack={() => navigate('/')}
            onSubmit={() => void submitVisit(visit)}
            submitting={submitting}
            onDeleteVisit={async () => {
              try {
                await deleteVisitWithChildren(visit.id)
                setVisit(null)
                await refreshHome()
                setNotice('Kunjungan dihapus dari perangkat.')
                navigate('/')
              } catch {
                setError('Kunjungan gagal dihapus.')
              }
            }}
            setError={setError}
            setNotice={setNotice}
          />
        )}

        {route.name === 'item' && visit && currentItem && (
          <ItemEditor
            visit={visit}
            item={currentItem}
            options={options}
            focus={route.focus}
            onSaved={(next) => {
              setCurrentItem(next)
              setNotice('Item tersimpan di perangkat.')
              navigate(`/visit/${visit.id}`)
            }}
            onAddAnother={() => addItemToVisit(visit)}
            onDeleted={() => navigate(`/visit/${visit.id}`)}
            onBack={() => navigate(`/visit/${visit.id}`)}
            setError={setError}
            setNotice={setNotice}
          />
        )}

        {route.name !== 'home' && !canCapture && (
          <div className="field-empty">
            {busy ? (
              <>
                <RefreshCw size={26} className="is-spinning" />
                <strong>Menyiapkan sesi perangkat…</strong>
                <span>
                  Mengambil identitas akun dari server. Setelah itu pembelian bisa dibuat tanpa
                  jaringan.
                </span>
              </>
            ) : (
              <>
                <AlertTriangle size={26} />
                <strong>{online ? 'Perangkat belum terdaftar' : 'Butuh internet sekali'}</strong>
                <span>
                  {online
                    ? 'Muat sesi akun Anda sekarang. Setelah itu pembelian bisa dibuat tanpa jaringan, tanpa perlu master data.'
                    : 'Buka halaman ini sekali saat online dengan akun Anda. Setelah itu pembelian bisa dibuat tanpa jaringan sama sekali.'}
                </span>
                <button
                  type="button"
                  className="field-button field-button--primary"
                  onClick={() => void prime()}
                  disabled={!online}
                >
                  <RefreshCw size={16} />
                  {online ? 'Muat sesi sekarang' : 'Menunggu koneksi internet'}
                </button>
                {online && (
                  <button type="button" className="field-button" onClick={() => navigate('/')}>
                    Kembali ke persiapan
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </main>
    </div>
  )
}
