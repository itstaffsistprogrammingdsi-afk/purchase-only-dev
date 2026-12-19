import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronRight,
  CloudOff,
  CloudUpload,
  House,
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
type PrimaryTab = 'home' | 'sync' | 'device'
type Route =
  | { name: 'home' }
  | { name: 'sync' }
  | { name: 'device' }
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
  variant: 0,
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
  variant: [],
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
  if (parts[0] === 'sync') return { name: 'sync' }
  if (parts[0] === 'device') return { name: 'device' }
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

function BottomNav({ active, pendingSync }: { active: PrimaryTab; pendingSync: number }) {
  const tabs: {
    id: PrimaryTab
    href: string
    label: string
    icon: typeof House
    badge?: number
  }[] = [
    { id: 'home', href: '#/', label: 'Beranda', icon: House },
    { id: 'sync', href: '#/sync', label: 'Sinkron', icon: CloudUpload, badge: pendingSync },
    { id: 'device', href: '#/device', label: 'Perangkat', icon: Smartphone },
  ]

  return (
    <nav className="field-bottom-nav" aria-label="Navigasi utama">
      <ul>
        {tabs.map((tab) => {
          const Icon = tab.icon
          const badge = tab.badge && tab.badge > 0 ? tab.badge : null
          return (
            <li key={tab.id}>
              <a
                href={tab.href}
                className={`field-bottom-nav__tab${active === tab.id ? ' is-active' : ''}`}
                aria-current={active === tab.id ? 'page' : undefined}
                aria-label={badge ? `${tab.label}, ${badge} belum dikirim` : tab.label}
              >
                <span className="field-bottom-nav__icon" aria-hidden="true">
                  <Icon size={19} strokeWidth={2} />
                  {badge && (
                    <span className="field-bottom-nav__badge">{badge > 99 ? '99+' : badge}</span>
                  )}
                </span>
                <span>{tab.label}</span>
              </a>
            </li>
          )
        })}
      </ul>
    </nav>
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
            ? 'Terkirim'
            : visit.syncState === 'conflict'
              ? 'Konflik'
              : visit.syncState === 'failed'
                ? 'Gagal'
                : visit.syncState === 'syncing'
                  ? 'Mengirim'
                  : visit.status === 'ready'
                    ? 'Siap kirim'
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

  const handleAndroidBack = useCallback((): boolean => {
    const closeModal = (selector: string) => {
      const control = document.querySelector<HTMLElement>(selector)
      if (!control) return false
      control.click()
      return true
    }

    if (closeModal('.measure-guide [aria-label="Tutup panduan"]')) return true
    if (closeModal('.camera-modal .camera-modal__close')) return true
    if (closeModal('.measure-screen .field-back')) return true
    if (closeModal('.field-duplicate-panel .field-duplicate-cancel')) return true

    if (route.name === 'home') return false
    if (route.name === 'sync' || route.name === 'device') {
      navigate('/')
      return true
    }
    if (closeModal('.field-screen-head .field-icon-button--back')) return true
    if (route.name === 'item' || route.name === 'editVisit') {
      navigate(`/visit/${route.visitId}`)
    } else {
      navigate('/')
    }
    return true
  }, [navigate, route])

  useEffect(() => {
    const win = window as unknown as { __purchaseHandleBack?: () => boolean }
    win.__purchaseHandleBack = handleAndroidBack
    return () => {
      if (win.__purchaseHandleBack === handleAndroidBack) delete win.__purchaseHandleBack
    }
  }, [handleAndroidBack])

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
          setNotice('Data master belum bisa diunduh tanpa koneksi. Draft tetap bisa dibuat.')
        } else {
          setError('Perangkat sedang offline. Sambungkan ke internet untuk menyiapkan data master.')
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
          `Data master siap. ${payload.counts.products.toLocaleString('id-ID')} produk, ${payload.counts.suppliers.toLocaleString('id-ID')} supplier, ${payload.counts.batches.toLocaleString('id-ID')} batch tersimpan di perangkat.`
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
          setNotice(`Data master belum bisa diunduh. ${message} Draft tetap bisa dibuat.`)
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
      if (
        route.name === 'home' ||
        route.name === 'sync' ||
        route.name === 'device' ||
        route.name === 'new'
      ) {
        setVisit(null)
        setItems([])
        setCurrentItem(null)
        if (route.name !== 'new') await refreshHome()
        return
      }

      const nextVisit = await getVisit(route.visitId)
      if (!nextVisit) {
        if (!active) return
        setError('Pembelian tidak ditemukan.')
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
          setError('Barang tidak ditemukan.')
          navigate(`/visit/${nextVisit.id}`)
          return
        }
        if (active) setCurrentItem(nextItem)
      } else {
        setCurrentItem(null)
      }
    }

    loadRoute().catch(() => {
      if (active) setError('Data pembelian tidak dapat dibaca.')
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
      const syncMessage = `${result.visits} pembelian, ${result.items} barang, ${result.photos} foto, ${result.measurements} ukuran terkirim.`
      if (result.conflicts > 0 || result.failed > 0 || result.skipped > 0) {
        setNotice(syncMessage)
        setError(
          `${result.conflicts} konflik, ${result.failed} gagal, ${result.skipped} berubah saat pengiriman. Buka draft berstatus konflik/gagal atau kirim ulang.`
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
      setError('Perangkat sedang offline. Sambungkan ke internet untuk menyelesaikan pembelian.')
      return
    }

    if (currentVisit.submitStatus !== 'pending_review') {
      const currentItems = await listItems(currentVisit.id)
      const assessment = await assessVisitCompleteness(currentVisit, currentItems)
      if (!assessment.ready) {
        setError(
          `Pembelian belum bisa diselesaikan. Lengkapi dulu: ${issueSummary(assessment.issues)}`
        )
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
        setError(
          'Sinkronisasi belum bersih. Perbaiki data yang bermasalah lalu coba selesaikan lagi.'
        )
        return
      }

      const latest = await getVisit(currentVisit.id)
      if (!latest) throw new Error('Pembelian tidak ditemukan.')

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
        setNotice('Pembelian selesai. Buka tab Online untuk melihat detailnya.')
      } else if (result.status === 'pending_review') {
        setNotice('Menunggu persetujuan produk. Tekan Periksa status setelah admin menyetujui.')
      } else {
        setError(result.message ?? 'Pembelian belum dapat diselesaikan.')
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Pembelian gagal diselesaikan.')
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
      setError('Barang baru gagal dibuat.')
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
          <span className="field-hero__eyebrow">Mode lapangan</span>
          <h2>{canCapture ? 'Catat pembelian di lokasi' : 'Siapkan dulu sebelum ke lokasi'}</h2>
          <p>
            Tidak perlu internet. Data tersimpan di HP, lalu dikirim ke sistem saat sudah online.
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
              Buat pembelian baru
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
        </div>
      </section>

      <section className="field-card field-howto" aria-labelledby="howto-title">
        <div className="field-card__head">
          <div>
            <span className="field-eyebrow">Panduan singkat</span>
            <h3 id="howto-title">3 langkah mudah</h3>
          </div>
        </div>
        <ol className="field-howto__list">
          <li>
            <span className="field-howto__num">1</span>
            <div>
              <strong>Isi data pembelian</strong>
              <span>Pilih batch &amp; supplier, lalu isi nomor invoice.</span>
            </div>
          </li>
          <li>
            <span className="field-howto__num">2</span>
            <div>
              <strong>Tambah barang &amp; foto</strong>
              <span>Isi jumlah, harga, foto barang, dan ukurannya.</span>
            </div>
          </li>
          <li>
            <span className="field-howto__num">3</span>
            <div>
              <strong>Selesaikan saat online</strong>
              <span>Tekan Selesaikan Pembelian agar masuk ke sistem.</span>
            </div>
          </li>
        </ol>
      </section>

      <section className="field-card" aria-labelledby="visits-title">
        <div className="field-card__head">
          <div>
            <span className="field-eyebrow">Tersimpan di HP</span>
            <h3 id="visits-title">Daftar pembelian</h3>
          </div>
          <span className="field-count">{myDrafts.length}</span>
        </div>

        {myDrafts.length === 0 ? (
          <div className="field-empty">
            <ShieldCheck size={26} />
            <strong>Belum ada pembelian tersimpan</strong>
            <span>Tekan tombol di atas untuk mulai mencatat pembelian.</span>
            {!canCapture && (
              <span className="field-empty__hint">Siapkan mode offline terlebih dahulu.</span>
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
      </section>
    </>
  )

  const syncTab = (
    <>
      <header className="field-tab-head">
        <span className="field-eyebrow">Sinkronisasi</span>
        <h2>Kirim data lapangan</h2>
        <p>Perubahan tetap tersimpan di HP dan dikirim ke server saat koneksi tersedia.</p>
      </header>

      {pendingSync > 0 ? (
        <section className="field-card field-sync-card" aria-labelledby="sync-title">
          <div className="field-sync-card__copy">
            <span className="field-eyebrow">Menunggu dikirim</span>
            <strong id="sync-title">{pendingSync} perubahan belum dikirim</strong>
            <span>
              {syncing && syncProgress
                ? `${syncProgress.label} · ${syncProgress.current}/${syncProgress.total}`
                : online
                  ? 'Tekan kirim untuk mengirim semua perubahan sekarang.'
                  : 'Perangkat sedang offline. Data tetap aman di HP.'}
            </span>
          </div>
          <button
            type="button"
            className="field-button field-button--primary"
            onClick={syncDrafts}
            disabled={!online || syncing}
          >
            <RefreshCw size={16} className={syncing ? 'is-spinning' : undefined} />
            {syncing ? 'Mengirim…' : 'Kirim sekarang'}
          </button>
        </section>
      ) : (
        <section className="field-card field-sync-empty" aria-live="polite">
          <ShieldCheck size={24} />
          <div>
            <strong>Semua perubahan sudah terkirim</strong>
            <span>
              {lastSync
                ? `Terakhir sinkron ${formatDateTime(lastSync)}.`
                : 'Belum ada perubahan yang menunggu dikirim.'}
            </span>
          </div>
        </section>
      )}

      <section className="field-card" aria-labelledby="local-summary-title">
        <div className="field-card__head">
          <div>
            <span className="field-eyebrow">Tersimpan di HP</span>
            <h3 id="local-summary-title">Ringkasan data lokal</h3>
          </div>
          <span className="field-state">{online ? 'Online' : 'Offline'}</span>
        </div>
        <dl className="field-meta">
          <div>
            <dt>Pembelian</dt>
            <dd>{local.visits.toLocaleString('id-ID')}</dd>
          </div>
          <div>
            <dt>Barang</dt>
            <dd>{local.items.toLocaleString('id-ID')}</dd>
          </div>
          <div>
            <dt>Foto</dt>
            <dd>{local.photos.toLocaleString('id-ID')}</dd>
          </div>
        </dl>
        <button
          type="button"
          className="field-button field-sync-refresh"
          onClick={() => void refreshHome()}
          disabled={busy}
        >
          <RefreshCw size={15} /> Periksa ulang
        </button>
      </section>
    </>
  )

  const deviceTab = (
    <>
      <header className="field-tab-head">
        <span className="field-eyebrow">Perangkat</span>
        <h2>Data master &amp; sesi</h2>
        <p>Periksa kesiapan offline, ruang penyimpanan, dan akun yang aktif di HP ini.</p>
      </header>

      {canCapture && (
        <section className="field-card" aria-labelledby="master-refresh-title">
          <div className="field-card__head">
            <div>
              <span className="field-eyebrow">Data master</span>
              <h3 id="master-refresh-title">Unduh data terbaru</h3>
            </div>
            <span className={`field-state${masterReady ? ' is-ready' : ''}`}>
              {masterReady ? 'Siap' : 'Belum siap'}
            </span>
          </div>
          <p className="field-muted-copy">
            Perbarui produk, supplier, batch, gudang, dan satuan saat perangkat online.
          </p>
          <button
            type="button"
            className="field-button field-button--primary field-device-action"
            onClick={() => void prime()}
            disabled={!online || busy}
          >
            <RefreshCw size={16} className={busy ? 'is-spinning' : undefined} />
            Perbarui data master
          </button>
        </section>
      )}

      <section className="field-card" aria-labelledby="readiness-title">
        <div className="field-card__head">
          <div>
            <span className="field-eyebrow">Status</span>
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
                ? 'Aplikasi sudah terpasang di perangkat ini.'
                : serviceWorkerReady
                  ? 'Aplikasi bisa dibuka tanpa jaringan.'
                  : 'Aktif setelah aplikasi dibuka sekali saat online.'
            }
          />
          <ReadinessRow
            ready
            title="Panduan ukur"
            description="Bisa dibuka lewat tombol ? di layar ukur."
          />
          <ReadinessRow
            ready={masterReady}
            title="Data master"
            description={
              summary
                ? `${masterTotal.toLocaleString('id-ID')} data · ${formatDateTime(lastSync)}`
                : 'Belum diunduh. Pembelian tetap bisa dicatat manual.'
            }
          />
          <ReadinessRow
            ready={storageReady}
            title="Ruang penyimpanan"
            description={
              storage
                ? `${formatBytes(storage.usage)} terpakai dari ${formatBytes(storage.quota)}`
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
            title="Pengguna"
            description={
              user
                ? `${user.fullName ?? user.username} · ${roleLabels[user.role as AppRole] ?? user.role}`
                : 'Masuk saat online agar sesi tersimpan.'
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

      <section className="field-card field-card--quiet">
        <div className="field-card__head">
          <div>
            <span className="field-eyebrow">Perangkat</span>
            <h3>Informasi sesi</h3>
          </div>
        </div>
        <dl className="field-meta">
          <div>
            <dt>Terakhir diperbarui</dt>
            <dd>{formatDateTime(lastSync)}</dd>
          </div>
          <div>
            <dt>Ruang terpakai</dt>
            <dd>{storage ? formatBytes(storage.usage) : '—'}</dd>
          </div>
          <div>
            <dt>ID perangkat</dt>
            <dd className="field-mono">{deviceId.slice(0, 18)}…</dd>
          </div>
        </dl>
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
        <span>Pembelian Lapangan</span>
      </footer>
    </>
  )

  if (!authenticated) {
    return <LoginScreen onLoggedIn={handleLoggedIn} />
  }

  const showBottomNav = route.name === 'home' || route.name === 'sync' || route.name === 'device'

  return (
    <div className={`field-app${showBottomNav ? ' has-bottom-nav' : ''}`}>
      <header className="field-header">
        <div className="field-brand">
          <span className="field-brand__mark" aria-hidden="true">
            <Smartphone size={19} />
          </span>
          <div>
            <span className="field-brand__eyebrow">Mode Lapangan</span>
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
            Mode offline. Data tetap tersimpan di perangkat ini. Perbarui data master saat koneksi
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
        {route.name === 'sync' && syncTab}
        {route.name === 'device' && deviceTab}

        {route.name === 'new' && draftVisit && (
          <VisitForm
            key={draftVisit.id}
            visit={draftVisit}
            options={options}
            isNew
            onSaved={(next) => {
              setVisit(next)
              setNotice('Pembelian tersimpan. Lanjut isi barang pertama.')
              void (async () => {
                const added = await addItemToVisit(next)
                if (!added) navigate(`/visit/${next.id}`)
              })()
            }}
            onCancel={() => navigate('/')}
            setError={setError}
          />
        )}

        {route.name === 'editVisit' && visit && (
          <VisitForm
            key={visit.id}
            visit={visit}
            options={options}
            isNew={false}
            onSaved={(next) => {
              setVisit(next)
              setNotice('Pembelian diperbarui.')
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
                setNotice('Pembelian dihapus dari perangkat.')
                navigate('/')
              } catch {
                setError('Pembelian gagal dihapus.')
              }
            }}
            setError={setError}
            setNotice={setNotice}
          />
        )}

        {route.name === 'item' && visit && currentItem && (
          <ItemEditor
            key={currentItem.id}
            visit={visit}
            item={currentItem}
            items={items}
            options={options}
            focus={route.focus}
            onSaved={(next) => {
              setCurrentItem(next)
              setNotice('Barang tersimpan di perangkat.')
              navigate(`/visit/${visit.id}`)
            }}
            onAddAnother={() => addItemToVisit(visit)}
            onDuplicated={(next) => {
              setCurrentItem(next)
              navigate(`/visit/${visit.id}/item/${next.id}`)
            }}
            onDeleted={() => navigate(`/visit/${visit.id}`)}
            onBack={() => navigate(`/visit/${visit.id}`)}
            setError={setError}
            setNotice={setNotice}
          />
        )}

        {route.name !== 'home' &&
          route.name !== 'sync' &&
          route.name !== 'device' &&
          !canCapture && (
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
                      ? 'Muat sesi akun Anda sekarang. Setelah itu pembelian bisa dibuat tanpa jaringan, tanpa perlu data master.'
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

      {showBottomNav && <BottomNav active={route.name} pendingSync={pendingSync} />}
    </div>
  )
}
