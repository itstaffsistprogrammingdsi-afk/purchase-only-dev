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
  Search,
  ShieldCheck,
  Smartphone,
  WifiOff,
} from 'lucide-react'
import { AuthExpiredError, fetchBootstrap, mobileLogout, submitCapturedVisit } from './api'
import { findDuplicateVisits, type DuplicateMatch } from '@shared/purchase_duplicate'
import {
  filterSearchableVisits,
  type SearchableVisit,
  type VisitSyncFilter,
} from '@shared/visit_search'
import LoginScreen from './login'
import {
  APP_MODE,
  MODE_LABEL,
  NATIVE_APP,
  PLATFORM_LABEL,
  ONLINE_MODE,
  readToken,
  webUrl,
  writeToken,
} from './runtime'
import { roleLabels, type AppRole } from '~/lib/navigation'
import logoMark from '~/assets/brand/logo-mark.png?inline'
import {
  deleteFormDraft,
  deleteVisitWithChildren,
  editVisitDraftId,
  emptyItem,
  emptyVisit,
  formatBytes,
  getFormDraft,
  getItem,
  getMeta,
  getVisit,
  initializeDevice,
  isPrimed,
  listItems,
  listLocalVisits,
  loadMasterOptions,
  localCounts,
  localDraftSummaries,
  masterCounts,
  newVisitDraftId,
  recordAudit,
  replaceMasters,
  requestPersistentStorage,
  saveItem,
  saveVisit,
  setMeta,
  storageStatus,
  touchVisit,
  type BootstrapSummary,
  type FormDraftRecord,
  type LocalItem,
  type LocalVisit,
  type MasterKind,
  type MasterOptions,
  type StorageStatus,
  type SyncJobRecord,
  type SyncJobStatus,
  type VisitDraftSummary,
} from './store'
import ItemEditor from './item_editor'
import VisitDetail from './visit_detail'
import VisitForm from './visit_form'
import { exportBackup, parseBackupJson, restoreBackup, type BackupPreview } from './backup'
import { saveBackupFile } from './backup_file'
import { pendingSyncCount, syncLocalDrafts, type SyncProgress } from './sync'
import {
  displaySyncStatus,
  planAutoSync,
  reconcileSyncJobs,
  recoverInterruptedSync,
  syncStatusLabel,
} from './sync_queue'
import { assessVisitCompleteness, issueSummary } from './completeness'
import { AlertModal, formatDateTime } from './ui'
import { applyTheme, resolveInitialTheme, storeTheme, type AppTheme } from './theme'
import type { BootstrapUser } from './types'

type ItemFocus = 'photos' | 'details'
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
  if (parts[0] === 'sync') return ONLINE_MODE ? { name: 'home' } : { name: 'sync' }
  if (parts[0] === 'device') return { name: 'device' }
  if (parts[0] === 'visit' && parts[1]) {
    if (parts[2] === 'edit') return { name: 'editVisit', visitId: parts[1] }
    if (parts[2] === 'item' && parts[3]) {
      const focus: ItemFocus | undefined =
        parts[4] === 'photos' ? 'photos' : parts[4] === 'details' ? 'details' : undefined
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
    ...(ONLINE_MODE
      ? []
      : [
          {
            id: 'sync' as const,
            href: '#/sync',
            label: 'Sinkron',
            icon: CloudUpload,
            badge: pendingSync,
          },
        ]),
    { id: 'device', href: '#/device', label: 'Perangkat', icon: Smartphone },
  ]

  return (
    <nav className="field-bottom-nav" aria-label="Navigasi utama">
      <ul className={ONLINE_MODE ? 'is-two-tabs' : undefined}>
        {tabs.map((tab) => {
          const Icon = tab.icon
          const badge = tab.badge && tab.badge > 0 ? tab.badge : null
          return (
            <li key={tab.id}>
              <a
                href={tab.href}
                className={`field-bottom-nav__tab${active === tab.id ? ' is-active' : ''}`}
                aria-current={active === tab.id ? 'page' : undefined}
                aria-label={badge ? `${tab.label}, ${badge} transaksi belum dikirim` : tab.label}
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

function OnlineConnectionGate() {
  return (
    <div
      className="field-connection-gate"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="connection-gate-title"
    >
      <div className="field-connection-gate__card">
        <span className={`field-mode-chip is-${APP_MODE}`}>{MODE_LABEL}</span>
        <span className="field-connection-gate__icon" aria-hidden="true">
          <WifiOff size={28} />
        </span>
        <h2 id="connection-gate-title">Butuh koneksi internet</h2>
        <p>
          {NATIVE_APP ? 'APK Online' : 'Mode lapangan online'} langsung terhubung ke server dan
          tidak menyimpan antrean offline. Sambungkan perangkat ke internet, lalu coba lagi.
        </p>
        <button
          type="button"
          className="field-button field-button--primary"
          onClick={() => window.location.reload()}
        >
          <RefreshCw size={16} /> Periksa koneksi
        </button>
      </div>
    </div>
  )
}

function VisitCard({
  visit,
  status,
  onClick,
}: {
  visit: VisitDraftSummary
  status: SyncJobStatus
  onClick: () => void
}) {
  return (
    <button type="button" className="field-visit-card" onClick={onClick}>
      <span className="field-visit-card__main">
        <strong>{visit.name}</strong>
        <span>{visit.supplierName ?? 'Supplier baru'}</span>
        <span className="field-visit-card__meta">
          {visit.itemCount} item · {visit.photoCount} foto · {formatDateTime(visit.updatedAt)}
        </span>
      </span>
      <span className="field-visit-card__side">
        <span
          className={`field-state field-state--sync is-${status}${
            status === 'sent' ? ' is-ready' : status === 'failed' ? ' is-danger' : ''
          }`}
        >
          {syncStatusLabel(status)}
        </span>
        <ChevronRight size={17} />
      </span>
    </button>
  )
}

function draftTitle(draft: FormDraftRecord) {
  const name = draft.values.name
  return typeof name === 'string' && name.trim() ? name.trim() : 'Pembelian baru tanpa judul'
}

export default function OfflineApp() {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash))
  const [online, setOnline] = useState(() => navigator.onLine)
  const [user, setUser] = useState<BootstrapUser | null>(null)
  const [summary, setSummary] = useState<BootstrapSummary | null>(null)
  const [counts, setCounts] = useState<Counts>(emptyCounts)
  const [local, setLocal] = useState<LocalCounts>({ visits: 0, items: 0, photos: 0, pending: 0 })
  const [drafts, setDrafts] = useState<VisitDraftSummary[]>([])
  const [syncJobs, setSyncJobs] = useState<SyncJobRecord[]>([])
  const [newDraft, setNewDraft] = useState<FormDraftRecord | null>(null)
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
  const [theme, setTheme] = useState<AppTheme>(() => resolveInitialTheme())
  const [authenticated, setAuthenticated] = useState(() => !NATIVE_APP || Boolean(readToken()))
  const [searchQuery, setSearchQuery] = useState('')
  const [syncFilter, setSyncFilter] = useState<VisitSyncFilter>('all')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [duplicateWarning, setDuplicateWarning] = useState<{
    visitId: string
    matches: DuplicateMatch[]
  } | null>(null)
  const [syncTick, setSyncTick] = useState(0)
  const [retryingVisitId, setRetryingVisitId] = useState<string | null>(null)
  const [backupBusy, setBackupBusy] = useState(false)
  const [backupPreview, setBackupPreview] = useState<BackupPreview | null>(null)
  const [backupFileName, setBackupFileName] = useState('')
  const addingItemRef = useRef(false)
  const syncingRef = useRef(false)
  const backupInputRef = useRef<HTMLInputElement | null>(null)
  const syncDraftsRef = useRef<
    (options?: { silent?: boolean; visitIds?: string[] }) => Promise<void>
  >(async () => undefined)
  const syncIdRef = useRef(0)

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

    if (closeModal('.camera-modal .camera-modal__close')) return true
    if (closeModal('.field-alert-dialog .field-alert-close')) return true
    if (closeModal('.field-confirm-dialog .field-confirm-actions .field-button')) return true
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

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0 })
  }, [route])

  useEffect(() => {
    applyTheme(theme)
  }, [theme])

  useEffect(() => {
    if (NATIVE_APP) return
    if (typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (event: MediaQueryListEvent) => {
      try {
        if (window.localStorage.getItem('dsi-purchase-theme')) return
      } catch {
        // Abaikan storage yang tidak tersedia.
      }
      setTheme(event.matches ? 'dark' : 'light')
    }
    media.addEventListener?.('change', onChange)
    return () => media.removeEventListener?.('change', onChange)
  }, [])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 4500)
    return () => window.clearTimeout(timer)
  }, [notice])

  const refreshHome = useCallback(async () => {
    const cachedUser = await getMeta<BootstrapUser>('user')
    const ownerId = cachedUser?.id
    const [nextCounts, nextLocal, nextDrafts, nextStorage, nextOptions, nextJobs, nextDraft] =
      await Promise.all([
        masterCounts(),
        localCounts(),
        localDraftSummaries(),
        storageStatus(),
        loadMasterOptions(),
        ownerId ? reconcileSyncJobs(ownerId) : Promise.resolve([]),
        ownerId ? getFormDraft(newVisitDraftId(ownerId)) : Promise.resolve(undefined),
      ])
    setCounts(nextCounts)
    setLocal(nextLocal)
    setDrafts(nextDrafts)
    setStorage(nextStorage)
    setOptions(nextOptions)
    setSyncJobs(nextJobs)
    setNewDraft(nextDraft ?? null)
  }, [])

  const prime = useCallback(
    async (config?: { quiet?: boolean }) => {
      const quiet = config?.quiet ?? false

      if (!navigator.onLine) {
        if (ONLINE_MODE) {
          if (!quiet) {
            setError(
              NATIVE_APP
                ? 'APK Online membutuhkan koneksi internet untuk memuat data master.'
                : 'Perangkat sedang offline. Sambungkan ke internet untuk memuat data master.'
            )
          }
        } else if (quiet) {
          setNotice(
            'Data master belum bisa diunduh tanpa koneksi. Sambungkan internet untuk menyiapkan data di perangkat.'
          )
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
          ONLINE_MODE
            ? `Data master siap. ${payload.counts.products.toLocaleString('id-ID')} produk, ${payload.counts.suppliers.toLocaleString('id-ID')} supplier dimuat dari server.`
            : `Data master siap. ${payload.counts.products.toLocaleString('id-ID')} produk, ${payload.counts.suppliers.toLocaleString('id-ID')} supplier tersimpan di perangkat.`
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
              : ONLINE_MODE
                ? 'Gagal memuat data master dari server.'
                : 'Gagal menyiapkan data di perangkat.'

        if (quiet) {
          setNotice(
            ONLINE_MODE
              ? `Data master belum bisa dimuat. ${message}`
              : `Data master belum bisa diunduh. ${message} Sambungkan internet untuk menyiapkan data di perangkat.`
          )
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
      if (nextUser) {
        await recoverInterruptedSync(nextUser.id).catch(() => undefined)
      }
      await refreshHome()

      if (
        active &&
        navigator.onLine &&
        (ONLINE_MODE || !(nextUser && cachedSummary)) &&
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
      setSyncTick((value) => value + 1)
      if (NATIVE_APP && !readToken()) return
      if (ONLINE_MODE) {
        void prime({ quiet: true })
        return
      }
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

  async function syncDrafts(syncOptions: { silent?: boolean; visitIds?: string[] } = {}) {
    if (!user) return
    if (!online) {
      if (!syncOptions.silent) {
        setError('Perangkat sedang offline. Data tetap tersimpan di perangkat.')
      }
      return
    }
    if (syncingRef.current) return

    syncingRef.current = true
    const syncId = ++syncIdRef.current
    setSyncing(true)
    setSyncJobs((rows) =>
      rows.map((row) => {
        if (row.status === 'sent' || row.status === 'syncing') return row
        if (syncOptions.visitIds && !syncOptions.visitIds.includes(row.visitId)) return row
        return { ...row, status: 'syncing' }
      })
    )
    if (!syncOptions.silent) {
      setError(null)
      setNotice(null)
      setSyncProgress(null)
    }

    try {
      const result = await syncLocalDrafts(
        user.id,
        syncOptions.silent ? undefined : (progress) => setSyncProgress(progress),
        syncOptions.visitIds ? { visitIds: syncOptions.visitIds } : undefined
      )
      await refreshHome()
      if (!syncOptions.silent) {
        const syncMessage = `${
          result.visits
        } pembelian, ${result.items} barang, ${result.photos} foto terkirim${
          result.measurements > 0 ? `, ${result.measurements} data ukur lama` : ''
        }.`
        if (result.conflicts > 0 || result.failed > 0 || result.skipped > 0) {
          setNotice(syncMessage)
          setError(
            `${result.conflicts} konflik, ${result.failed} gagal, ${result.skipped} berubah saat pengiriman. Buka draft berstatus gagal atau kirim ulang.`
          )
        } else {
          setNotice(syncMessage)
        }
      }
    } catch (caught) {
      await refreshHome().catch(() => undefined)
      if (caught instanceof AuthExpiredError) {
        if (NATIVE_APP) {
          writeToken(null)
          setAuthenticated(false)
        } else if (!syncOptions.silent) {
          setError(caught.message)
        }
      } else if (!syncOptions.silent) {
        setError(caught instanceof Error ? caught.message : 'Sinkronisasi gagal.')
      }
    } finally {
      if (syncId === syncIdRef.current) {
        syncingRef.current = false
        setSyncing(false)
      }
      if (!syncOptions.silent) setSyncProgress(null)
    }
  }

  async function syncVisitNow(visitId: string) {
    if (!online || !user) return
    const startedAt = Date.now()
    while (syncingRef.current && Date.now() - startedAt < 5000) {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 100))
    }
    if (!online || syncingRef.current) return
    await Promise.race([
      syncDrafts({ silent: true, visitIds: [visitId] }),
      new Promise<void>((resolve) => window.setTimeout(resolve, 5000)),
    ])
  }

  async function retryVisitSync(visitId: string) {
    setRetryingVisitId(visitId)
    try {
      await syncDrafts({ visitIds: [visitId] })
    } finally {
      setRetryingVisitId(null)
    }
  }

  async function handleExportBackup() {
    if (!user) return
    setBackupBusy(true)
    setError(null)
    setNotice(null)
    try {
      const result = await exportBackup(user.id)
      const saved = await saveBackupFile(result.fileName, result.json)
      const backupSummary = result.envelope.summary
      for (const row of result.envelope.data.visits) {
        const visitId = typeof row.id === 'string' ? row.id : ''
        if (!visitId) continue
        await recordAudit({
          ownerId: user.id,
          visitId,
          type: 'backup_exported',
          summary: `Backup diekspor (${backupSummary.visits} pembelian, ${backupSummary.items} barang, ${backupSummary.photos} foto).`,
        })
      }
      setNotice(
        `Backup tersimpan: ${backupSummary.visits} pembelian, ${backupSummary.items} barang, ${backupSummary.photos} foto (${formatBytes(saved.bytes)}). File ${saved.fileName}.`
      )
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Backup gagal diekspor.')
    } finally {
      setBackupBusy(false)
    }
  }

  async function handleBackupFilePicked(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setBackupBusy(true)
    setError(null)
    setNotice(null)
    setBackupPreview(null)
    try {
      if (file.size > 250 * 1024 * 1024) {
        throw new Error('Ukuran file backup terlalu besar untuk diproses di perangkat ini.')
      }
      const text = await file.text()
      const parsed = await parseBackupJson(text)
      if (!parsed.ok) {
        setError(parsed.error)
        return
      }
      setBackupFileName(file.name)
      setBackupPreview(parsed.preview)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'File backup gagal dibaca.')
    } finally {
      setBackupBusy(false)
    }
  }

  async function confirmRestoreBackup() {
    if (!user || !backupPreview) return
    const preview = backupPreview
    setBackupBusy(true)
    setError(null)
    setNotice(null)
    try {
      const restoredCounts = await restoreBackup(preview, user.id)
      setBackupPreview(null)
      setBackupFileName('')
      setDuplicateWarning(null)
      setSearchQuery('')
      setSyncFilter('all')
      setDateFrom('')
      setDateTo('')
      await recoverInterruptedSync(user.id).catch(() => undefined)
      await refreshHome()
      setNotice(
        `Backup dipulihkan: ${restoredCounts.visits} pembelian, ${restoredCounts.items} barang, ${restoredCounts.photos} foto.`
      )
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Backup gagal dipulihkan.')
    } finally {
      setBackupBusy(false)
    }
  }

  async function discardNewVisitDraft() {
    if (!user || !newDraft) return
    const draftVisitId = newDraft.visitId
    try {
      await deleteFormDraft(newVisitDraftId(user.id))
    } catch {
      setError('Draft gagal dihapus dari perangkat.')
      return
    }
    setNewDraft(null)
    await recordAudit({
      ownerId: user.id,
      visitId: draftVisitId,
      type: 'draft_discarded',
      summary: 'Draft pembelian baru dihapus dari beranda.',
    })
    setNotice('Draft pembelian baru dihapus.')
    await refreshHome().catch(() => undefined)
  }

  async function submitVisit(
    currentVisit: LocalVisit,
    submitOptions: { skipDuplicateCheck?: boolean } = {}
  ) {
    if (!user) return
    if (!online) {
      setError('Perangkat sedang offline. Sambungkan ke internet untuk menyelesaikan pembelian.')
      return
    }

    const currentItems = await listItems(currentVisit.id)

    if (currentVisit.submitStatus !== 'pending_review') {
      const assessment = await assessVisitCompleteness(currentVisit, currentItems)
      if (!assessment.ready) {
        setError(
          `Pembelian belum bisa diselesaikan. Lengkapi dulu: ${issueSummary(assessment.issues)}`
        )
        return
      }

      if (!submitOptions.skipDuplicateCheck) {
        const allLocalVisits = await listLocalVisits()
        const others = allLocalVisits.filter(
          (row) => row.ownerId === user.id && row.id !== currentVisit.id
        )
        const withItems = await Promise.all(
          others.map(async (row) => ({ ...row, items: await listItems(row.id) }))
        )
        const matches = findDuplicateVisits(
          {
            supplierId: currentVisit.supplierId,
            supplierName: currentVisit.supplierName,
            supplierInvoiceNumber: currentVisit.supplierInvoiceNumber,
            invoiceDate: currentVisit.invoiceDate,
            purchaseBatchId: currentVisit.purchaseBatchId,
            batchNumber: currentVisit.batchNumber,
            items: currentItems,
          },
          withItems,
          { excludeId: currentVisit.id, limit: 3 }
        )
        if (matches.length > 0) {
          setDuplicateWarning({ visitId: currentVisit.id, matches })
          return
        }
      }
    }
    setDuplicateWarning(null)

    setSubmitting(true)
    setError(null)
    setNotice(null)
    setSyncProgress(null)

    try {
      const sync = await syncLocalDrafts(user.id, (progress) => setSyncProgress(progress), {
        visitIds: [currentVisit.id],
      })
      if (sync.conflicts > 0 || sync.failed > 0 || sync.skipped > 0) {
        await refreshHome().catch(() => undefined)
        setError(
          'Sinkronisasi belum bersih. Perbaiki data yang bermasalah lalu coba selesaikan lagi.'
        )
        return
      }

      const latest = await getVisit(currentVisit.id)
      if (!latest) throw new Error('Pembelian tidak ditemukan.')

      const clientMutationId = latest.submitMutationId ?? crypto.randomUUID()
      const fieldFinalizedAt = latest.fieldFinalizedAt ?? new Date().toISOString()
      if (
        latest.submitMutationId !== clientMutationId ||
        latest.fieldFinalizedAt !== fieldFinalizedAt
      ) {
        // Intent disimpan sebelum request agar retry memakai mutation ID yang sama.
        await saveVisit({
          ...latest,
          submitMutationId: clientMutationId,
          fieldFinalizedAt,
        })
      }

      let result
      try {
        result = await submitCapturedVisit(latest.id, {
          clientMutationId,
          deviceId,
          fieldFinalizedAt,
          version: latest.version,
          resume: latest.submitStatus === 'pending_review',
        })
      } catch (caught) {
        await recordAudit({
          ownerId: latest.ownerId,
          visitId: latest.id,
          type: 'submit_failed',
          summary: caught instanceof Error ? caught.message : 'Pengiriman pembelian gagal.',
        })
        throw caught
      }

      const now = Date.now()
      const next: LocalVisit = {
        ...latest,
        submitStatus: result.status as LocalVisit['submitStatus'],
        submitMessage: result.message ?? null,
        submitBlockers: result.blockers ?? null,
        supplierPurchaseId: result.supplierPurchaseId ?? null,
        purchaseBatchId: result.purchaseBatchId ?? latest.purchaseBatchId,
        supplierId: result.supplierId ?? latest.supplierId,
        submittedAt: now,
        submitMutationId: clientMutationId,
        fieldFinalizedAt: result.fieldFinalizedAt ?? fieldFinalizedAt,
        updatedAt: now,
      }

      await saveVisit(next)
      await recordAudit({
        ownerId: next.ownerId,
        visitId: next.id,
        type: 'submit_succeeded',
        summary:
          result.status === 'finalized'
            ? 'Pembelian dikirim dan selesai.'
            : result.status === 'pending_review'
              ? 'Pembelian dikirim; menunggu peninjauan produk.'
              : (result.message ?? 'Pengiriman pembelian diproses.'),
      })
      setVisit(next)
      await refreshHome()

      if (result.status === 'finalized') {
        setNotice('Pembelian selesai. Buka halaman Pembelian di web untuk melihat detailnya.')
      } else if (result.status === 'pending_review') {
        setNotice('Menunggu persetujuan produk. Tekan Periksa status setelah admin menyetujui.')
      } else {
        const blockerText = (result.blockers ?? [])
          .map((blocker) => blocker.message)
          .filter(Boolean)
          .join('\n')
        setError(
          [result.message ?? 'Pembelian belum dapat diselesaikan.', blockerText]
            .filter(Boolean)
            .join('\n')
        )
      }
    } catch (caught) {
      await refreshHome().catch(() => undefined)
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

  useEffect(() => {
    syncDraftsRef.current = syncDrafts
  })

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') setSyncTick((value) => value + 1)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  useEffect(() => {
    if (ONLINE_MODE || !user || !online) return
    let cancelled = false
    let retryTimer: number | undefined
    const handle = window.setTimeout(() => {
      if (cancelled) return
      planAutoSync(user.id)
        .then((plan) => {
          if (cancelled || !plan) return
          if (plan.visitIds.length > 0) {
            if (!syncingRef.current) {
              void syncDraftsRef.current({ silent: true, visitIds: plan.visitIds })
            }
            return
          }
          retryTimer = window.setTimeout(
            () => {
              if (!cancelled) setSyncTick((value) => value + 1)
            },
            Math.max(250, plan.delayMs)
          )
        })
        .catch(() => undefined)
    }, 300)

    return () => {
      cancelled = true
      window.clearTimeout(handle)
      if (retryTimer) window.clearTimeout(retryTimer)
    }
  }, [user, online, syncing, syncTick, drafts, local, syncJobs])

  const masterTotal = totalMasters(counts)
  const appReady = serviceWorkerReady
  const masterReady = Boolean(summary) && masterTotal > 0
  const usagePercent = storage?.quota ? Math.min(100, (storage.usage / storage.quota) * 100) : 0
  const storageReady = Boolean(storage?.supported && storage.quota > 0 && usagePercent < 80)
  const sessionReady = Boolean(user)
  const ready = appReady && masterReady && (ONLINE_MODE || storageReady) && sessionReady
  const canCapture = Boolean(user && masterReady)
  const lastSync = summary?.syncedAt ?? null
  const draftVisit = useMemo(
    () => (user && route.name === 'new' ? emptyVisit(user.id) : null),
    [route.name, user]
  )
  const jobByVisit = useMemo(() => new Map(syncJobs.map((job) => [job.visitId, job])), [syncJobs])
  const myDrafts = useMemo(
    () => drafts.filter((draft) => !user || draft.ownerId === user.id),
    [drafts, user]
  )
  const searchableVisits = useMemo<SearchableVisit[]>(
    () =>
      myDrafts.map((draft) => ({
        id: draft.id,
        name: draft.name,
        supplierName: draft.supplierName,
        supplierInvoiceNumber: draft.supplierInvoiceNumber,
        batchNumber: draft.batchNumber,
        notes: draft.notes,
        itemSearch: draft.itemSearch,
        invoiceDate: draft.invoiceDate,
        createdAt: draft.createdAt ?? null,
        updatedAt: draft.updatedAt,
        syncStatus: displaySyncStatus(draft, jobByVisit.get(draft.id)),
      })),
    [jobByVisit, myDrafts]
  )
  const filteredVisitIds = useMemo(
    () =>
      new Set(
        filterSearchableVisits(searchableVisits, {
          query: searchQuery,
          status: syncFilter,
          dateFrom,
          dateTo,
        }).map((searchVisit) => searchVisit.id)
      ),
    [dateFrom, dateTo, searchQuery, searchableVisits, syncFilter]
  )
  const visibleDrafts = useMemo(
    () => myDrafts.filter((draft) => filteredVisitIds.has(draft.id)),
    [filteredVisitIds, myDrafts]
  )
  const activeJobs = useMemo(
    () =>
      syncJobs
        .filter((job) => job.status !== 'sent')
        .sort((left, right) => right.updatedAt - left.updatedAt),
    [syncJobs]
  )
  const filterCounts = useMemo(() => {
    const pending = myDrafts.filter(
      (draft) => displaySyncStatus(draft, jobByVisit.get(draft.id)) !== 'sent'
    ).length
    return { all: myDrafts.length, unsent: pending }
  }, [jobByVisit, myDrafts])

  const home = (
    <>
      <section className={`field-hero${myDrafts.length > 0 ? ' field-hero--compact' : ''}`}>
        <div>
          <span className="field-hero__eyebrow">
            {NATIVE_APP
              ? ONLINE_MODE
                ? 'APK Online · langsung ke server'
                : 'APK Offline · tersimpan di HP'
              : `${MODE_LABEL} · ${ONLINE_MODE ? 'langsung ke server' : 'tersimpan di perangkat'}`}
          </span>
          <h2>{canCapture ? 'Catat pembelian di lokasi' : 'Siapkan akses sebelum ke lokasi'}</h2>
          <p>
            {ONLINE_MODE
              ? NATIVE_APP
                ? 'Setiap pembelian, barang, dan foto dikirim langsung ke server saat disimpan. APK Online membutuhkan koneksi internet.'
                : 'Setiap pembelian, barang, dan foto dikirim langsung ke server saat disimpan. Koneksi internet diperlukan.'
              : online
                ? 'Terhubung — perubahan dikirim ke server saat online; data tetap tersimpan aman di perangkat ini.'
                : 'Koneksi terputus — data aman tersimpan di perangkat dan dikirim otomatis ke server saat online kembali.'}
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
              Unduh data untuk dipakai offline
            </button>
          )}
        </div>
      </section>

      {!ONLINE_MODE && canCapture && newDraft && (
        <section className="field-card field-new-draft" aria-labelledby="new-draft-title">
          <div className="field-card__head">
            <div>
              <span className="field-eyebrow">Draft tersimpan</span>
              <h3 id="new-draft-title">{draftTitle(newDraft)}</h3>
            </div>
            <span className="field-state is-ready">Tersimpan lokal</span>
          </div>
          <p className="field-muted-copy">
            Terakhir disimpan {formatDateTime(newDraft.updatedAt)}. Lanjutkan isian atau hapus
            draft.
          </p>
          <div className="field-draft-actions">
            <button
              type="button"
              className="field-button field-button--primary"
              onClick={() => navigate('/new')}
            >
              Lanjutkan draft
            </button>
            <button
              type="button"
              className="field-button"
              onClick={() => void discardNewVisitDraft()}
            >
              Hapus draft
            </button>
          </div>
        </section>
      )}

      <details
        className="field-card field-details field-howto"
        aria-labelledby="howto-title"
        open={myDrafts.length === 0}
      >
        <summary className="field-details__summary">
          <span>
            <span className="field-eyebrow">Panduan singkat</span>
            <strong id="howto-title">3 langkah mudah</strong>
          </span>
          <ChevronRight size={16} aria-hidden="true" />
        </summary>
        <div className="field-details__body">
          <ol className="field-howto__list">
            <li>
              <span className="field-howto__num">1</span>
              <div>
                <strong>Isi data pembelian</strong>
                <span>Cari, pilih, atau tambah supplier/toko dan pilih lokal atau impor.</span>
              </div>
            </li>
            <li>
              <span className="field-howto__num">2</span>
              <div>
                <strong>Tambah barang</strong>
                <span>
                  Cari produk atau kode barang, lalu isi varian, jumlah, dan harga. Foto semua sisi
                  opsional; target cepat 30–60 detik per barang.
                </span>
              </div>
            </li>
            <li>
              <span className="field-howto__num">3</span>
              <div>
                <strong>
                  {ONLINE_MODE ? 'Simpan langsung ke server' : 'Aman tersimpan di HP'}
                </strong>
                <span>
                  {ONLINE_MODE
                    ? NATIVE_APP
                      ? 'Setiap perubahan dikirim langsung ke server. APK Online membutuhkan koneksi internet.'
                      : 'Setiap perubahan dikirim langsung ke server. Koneksi internet diperlukan.'
                    : 'Data tersimpan otomatis di perangkat dan dikirim ke server saat online kembali.'}
                </span>
              </div>
            </li>
          </ol>
        </div>
      </details>

      <section className="field-card" aria-labelledby="visits-title">
        <div className="field-card__head">
          <div>
            <span className="field-eyebrow">
              {ONLINE_MODE ? 'Tersambung ke server' : 'Tersimpan di perangkat'}
            </span>
            <h3 id="visits-title">Daftar pembelian</h3>
          </div>
          <span className="field-count">{myDrafts.length}</span>
        </div>

        {myDrafts.length > 0 && (
          <div className="field-search">
            <label className="field-search__input">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Cari supplier, barang, catatan"
                aria-label="Cari pembelian"
              />
            </label>
            <div
              className="field-filter-chips"
              role="group"
              aria-label="Filter status sinkronisasi"
            >
              {(
                [
                  {
                    id: 'unsent',
                    label: `${ONLINE_MODE ? 'Tertunda' : 'Belum terkirim'} (${filterCounts.unsent})`,
                  },
                  { id: 'all', label: `Semua (${filterCounts.all})` },
                  { id: 'failed', label: 'Gagal' },
                  { id: 'sent', label: 'Terkirim' },
                ] as { id: VisitSyncFilter; label: string }[]
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  className={`field-chip${syncFilter === chip.id ? ' is-active' : ''}`}
                  aria-pressed={syncFilter === chip.id}
                  onClick={() => setSyncFilter(chip.id)}
                >
                  {chip.label}
                </button>
              ))}
            </div>
            <details
              className="field-filter-dates-more"
              open={dateFrom || dateTo ? true : undefined}
            >
              <summary>Rentang tanggal</summary>
              <div className="field-filter-dates">
                <label>
                  <span>Dari</span>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(event) => setDateFrom(event.target.value)}
                  />
                </label>
                <label>
                  <span>Sampai</span>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(event) => setDateTo(event.target.value)}
                  />
                </label>
              </div>
            </details>
          </div>
        )}

        {myDrafts.length === 0 ? (
          <div className="field-empty">
            <ShieldCheck size={26} />
            <strong>Belum ada pembelian tersimpan</strong>
            <span>Tekan tombol di atas untuk mulai mencatat pembelian.</span>
            {!canCapture && (
              <span className="field-empty__hint">
                {ONLINE_MODE
                  ? 'Muat data master dari server terlebih dahulu.'
                  : 'Muat data master terlebih dahulu.'}
              </span>
            )}
          </div>
        ) : visibleDrafts.length === 0 ? (
          <div className="field-empty field-empty--filter">
            <Search size={24} />
            <strong>Tidak ada pembelian yang cocok</strong>
            <span>Ubah kata kunci, status, atau rentang tanggal.</span>
            <button
              type="button"
              className="field-button"
              onClick={() => {
                setSearchQuery('')
                setSyncFilter('all')
                setDateFrom('')
                setDateTo('')
              }}
            >
              Hapus filter
            </button>
          </div>
        ) : (
          <ul className="field-visit-list">
            {visibleDrafts.map((draft) => (
              <li key={draft.id}>
                <VisitCard
                  visit={draft}
                  status={displaySyncStatus(draft, jobByVisit.get(draft.id))}
                  onClick={() => navigate(`/visit/${draft.id}`)}
                />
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
        <span className="field-eyebrow">Pengiriman data</span>
        <h2>Data aman &amp; pengiriman</h2>
        <p>
          Pembelian lapangan tersimpan aman di perangkat ini dan dikirim otomatis ke server saat
          online kembali. Status antrean tampil di sini.
        </p>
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
                  ? 'Terkirim otomatis ke server; tombol di samping untuk mengirim ulang sekarang.'
                  : 'Data aman di perangkat ini dan dikirim otomatis saat online.'}
            </span>
          </div>
          <button
            type="button"
            className="field-button field-button--primary"
            onClick={() => void syncDrafts()}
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
            <strong>Semua perubahan sudah tersimpan di server</strong>
            <span>
              {lastSync
                ? `Terakhir terkirim ${formatDateTime(lastSync)}.`
                : 'Belum ada perubahan yang menunggu dikirim.'}
            </span>
          </div>
        </section>
      )}

      {activeJobs.length > 0 && (
        <section className="field-card field-sync-queue" aria-labelledby="sync-queue-title">
          <div className="field-card__head">
            <div>
              <span className="field-eyebrow">Antrean lokal</span>
              <h3 id="sync-queue-title">Status per transaksi</h3>
            </div>
            <span className="field-count">{activeJobs.length}</span>
          </div>
          <ul className="field-sync-job-list">
            {activeJobs.map((job) => {
              const draft = myDrafts.find((row) => row.id === job.visitId)
              const label = syncStatusLabel(job.status)
              return (
                <li key={job.visitId} className={`field-sync-job is-${job.status}`}>
                  <div className="field-sync-job__copy">
                    <strong>{draft?.name || 'Pembelian tanpa judul'}</strong>
                    <span>
                      <span className={`field-sync-job__status is-${job.status}`}>{label}</span>
                      {job.lastError ? ` · ${job.lastError}` : ''}
                    </span>
                    {job.status === 'failed' && job.attempts > 0 && (
                      <span className="field-sync-job__attempts">
                        Percobaan ke-{job.attempts}
                        {job.nextAttemptAt
                          ? ` · otomatis dicoba lagi ${formatDateTime(job.nextAttemptAt)}`
                          : ' · perlu tindakan'}
                      </span>
                    )}
                  </div>
                  {job.status === 'failed' && (
                    <button
                      type="button"
                      className="field-button"
                      onClick={() => void retryVisitSync(job.visitId)}
                      disabled={!online || syncing || retryingVisitId === job.visitId}
                    >
                      {retryingVisitId === job.visitId ? 'Mencoba…' : 'Coba lagi'}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <section className="field-card" aria-labelledby="local-summary-title">
        <div className="field-card__head">
          <div>
            <span className="field-eyebrow">Cadangan lokal</span>
            <h3 id="local-summary-title">Ringkasan data di perangkat</h3>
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
        <p>
          {ONLINE_MODE
            ? `Periksa status ${MODE_LABEL}, data master, dan akun di perangkat ini.`
            : `Periksa status ${MODE_LABEL}, data master, penyimpanan lokal, dan akun di perangkat ini.`}
        </p>
      </header>

      <section className={`field-card field-mode-card is-${APP_MODE}`}>
        <div className="field-card__head">
          <div>
            <span className="field-eyebrow">Mode aplikasi</span>
            <h3>
              {ONLINE_MODE ? 'Online · langsung ke server' : 'Offline · tersimpan di perangkat'}
            </h3>
          </div>
          <span className={`field-state${ONLINE_MODE ? ' is-ready' : ''}`}>{MODE_LABEL}</span>
        </div>
        <p className="field-muted-copy">
          {ONLINE_MODE
            ? NATIVE_APP
              ? 'APK Online membutuhkan koneksi internet. Tidak ada antrean, draft, atau backup offline di perangkat ini.'
              : 'Mode online membutuhkan koneksi internet; data tidak disimpan sebagai antrean offline.'
            : 'Data pembelian tersimpan di perangkat ini dan dikirim otomatis ke server saat online.'}
        </p>
      </section>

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
            {ONLINE_MODE
              ? NATIVE_APP
                ? 'Data master diambil langsung dari server. Pencarian produk/supplier di APK Online membutuhkan koneksi internet.'
                : 'Data master diambil langsung dari server; koneksi internet diperlukan untuk pencarian.'
              : 'Data master disimpan di perangkat agar pencarian tetap jalan saat offline. Saat online, data diperbarui dari server.'}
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
            <h3 id="readiness-title">Kesiapan aplikasi</h3>
          </div>
          <span className={`field-state${ready ? ' is-ready' : ''}`}>
            {ready ? 'Siap' : 'Belum siap'}
          </span>
        </div>

        <div className="field-readiness">
          <ReadinessRow
            ready={appReady}
            title={ONLINE_MODE ? 'Aplikasi online' : 'Aplikasi tersimpan'}
            description={
              ONLINE_MODE
                ? NATIVE_APP
                  ? 'APK Online langsung terhubung ke server; tidak ada penyimpanan offline.'
                  : 'Mode online langsung terhubung ke server; tidak ada penyimpanan offline.'
                : NATIVE_APP
                  ? 'APK Offline tersedia di perangkat; data dikirim ke server saat online.'
                  : serviceWorkerReady
                    ? 'Aplikasi bisa dibuka saat online maupun offline.'
                    : 'Aktif setelah aplikasi dibuka sekali saat online.'
            }
          />
          <ReadinessRow
            ready
            title="Target kecepatan"
            description="Target 30–60 detik per barang. Pengukuran barang dilakukan saat masuk gudang."
          />
          <ReadinessRow
            ready={masterReady}
            title="Data master"
            description={
              summary
                ? ONLINE_MODE
                  ? `${masterTotal.toLocaleString('id-ID')} data · dimuat dari server ${formatDateTime(lastSync)}`
                  : `${masterTotal.toLocaleString('id-ID')} data · tersimpan ${formatDateTime(lastSync)}`
                : ONLINE_MODE
                  ? 'Belum dimuat. Sambungkan ke internet untuk mengambil data master.'
                  : 'Belum diunduh. Sambungkan internet untuk mengunduh data produk dan supplier.'
            }
          />
          {!ONLINE_MODE && (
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
          )}
          <ReadinessRow
            ready={sessionReady}
            title="Pengguna"
            description={
              user
                ? `${user.fullName ?? user.username} · ${roleLabels[user.role as AppRole] ?? user.role}`
                : ONLINE_MODE
                  ? 'Masuk dengan koneksi internet agar sesi aktif.'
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
          {!ONLINE_MODE && (
            <div>
              <dt>Ruang terpakai</dt>
              <dd>{storage ? formatBytes(storage.usage) : '-'}</dd>
            </div>
          )}
          <div>
            <dt>ID perangkat</dt>
            <dd className="field-mono">{deviceId.slice(0, 18)}…</dd>
          </div>
        </dl>
      </section>

      {!ONLINE_MODE && (
        <section className="field-card" aria-labelledby="backup-title">
          <div className="field-card__head">
            <div>
              <span className="field-eyebrow">Backup lokal</span>
              <h3 id="backup-title">Cadangkan &amp; pulihkan data</h3>
            </div>
          </div>
          <p className="field-muted-copy">
            Data lokal saat ini: {local.visits} pembelian, {local.items} barang, {local.photos}{' '}
            foto. Backup menyertakan foto dan data ukur lama bila ada. Password dan token tidak
            pernah ikut diekspor.
          </p>
          <div className="field-backup-actions">
            <button
              type="button"
              className="field-button field-button--primary"
              onClick={() => void handleExportBackup()}
              disabled={backupBusy}
            >
              {backupBusy && !backupPreview ? 'Memproses…' : 'Ekspor backup'}
            </button>
            <button
              type="button"
              className="field-button"
              onClick={() => backupInputRef.current?.click()}
              disabled={backupBusy}
            >
              Pulihkan backup
            </button>
            <input
              ref={backupInputRef}
              type="file"
              accept="application/json,.json"
              className="field-backup-input"
              aria-label="Pilih file backup"
              onChange={(event) => void handleBackupFilePicked(event)}
            />
          </div>
          {backupPreview && (
            <div className="field-backup-preview" role="region" aria-label="Ringkasan backup">
              <strong>Backup siap dipulihkan</strong>
              <span>
                {backupFileName} · {formatBytes(backupPreview.textBytes)} · versi{' '}
                {backupPreview.envelope.version}
              </span>
              <dl className="field-meta">
                <div>
                  <dt>Pembelian</dt>
                  <dd>{backupPreview.envelope.summary.visits.toLocaleString('id-ID')}</dd>
                </div>
                <div>
                  <dt>Barang</dt>
                  <dd>{backupPreview.envelope.summary.items.toLocaleString('id-ID')}</dd>
                </div>
                <div>
                  <dt>Foto</dt>
                  <dd>{backupPreview.envelope.summary.photos.toLocaleString('id-ID')}</dd>
                </div>
                <div>
                  <dt>Data ukur lama</dt>
                  <dd>{backupPreview.envelope.summary.measurements.toLocaleString('id-ID')}</dd>
                </div>
              </dl>
              <p className="field-muted-copy">
                Memulihkan backup akan mengganti seluruh data lokal akun ini dengan isi backup. Data
                yang sekarang ada di perangkat akan hilang.
              </p>
              <div className="field-backup-actions">
                <button
                  type="button"
                  className="field-button field-button--primary"
                  onClick={() => void confirmRestoreBackup()}
                  disabled={backupBusy}
                >
                  {backupBusy ? 'Memulihkan…' : 'Konfirmasi pulihkan'}
                </button>
                <button
                  type="button"
                  className="field-button"
                  onClick={() => {
                    setBackupPreview(null)
                    setBackupFileName('')
                  }}
                  disabled={backupBusy}
                >
                  Batal
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      <footer className="field-footer">
        {online ? (
          <a href={webUrl('/supplier-purchases?mode=lapangan')} className="field-back">
            <ArrowLeft size={15} /> Kembali ke Pembelian
          </a>
        ) : (
          <span className="field-back field-back--muted">
            <ArrowLeft size={15} /> Kembali saat online
          </span>
        )}
        <span>{`Pembelian Lapangan · ${PLATFORM_LABEL}`}</span>
      </footer>
    </>
  )

  const toggleTheme = () => {
    const next: AppTheme = theme === 'dark' ? 'light' : 'dark'
    storeTheme(next)
    setTheme(next)
  }

  if (!authenticated) {
    return (
      <>
        <LoginScreen onLoggedIn={handleLoggedIn} theme={theme} onToggleTheme={toggleTheme} />
        {ONLINE_MODE && !online && <OnlineConnectionGate />}
      </>
    )
  }

  const showBottomNav = route.name === 'home' || route.name === 'sync' || route.name === 'device'

  return (
    <>
      <div className={`field-app${showBottomNav ? ' has-bottom-nav' : ''}`}>
        <header className="field-header">
          <div className="field-brand">
            <span className="field-brand__mark" aria-hidden="true">
              <img src={logoMark} alt="" />
            </span>
            <h1>DSI Purchase</h1>
          </div>
          <div className="field-header__actions" />
        </header>

        {!online && !ONLINE_MODE && (
          <div className="field-banner field-banner--offline" role="status">
            <CloudOff size={17} />
            <span>
              Data tersimpan aman di perangkat ini dan dikirim otomatis ke server saat online
              kembali.
            </span>
          </div>
        )}

        {error && (
          <AlertModal
            title="Terjadi kesalahan"
            tone="error"
            message={error}
            onClose={() => setError(null)}
          />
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
                setNotice(
                  ONLINE_MODE
                    ? 'Pembelian dikirim ke server…'
                    : online
                      ? 'Pembelian tersimpan. Mengirim ke server…'
                      : 'Pembelian tersimpan aman di perangkat.'
                )
                void (async () => {
                  await syncVisitNow(next.id)
                  const added = await addItemToVisit(next)
                  if (!added) navigate(`/visit/${next.id}`)
                })()
              }}
              onCancel={() => navigate('/')}
              onOpenVisit={(visitId) => navigate(`/visit/${visitId}`)}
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
                void syncVisitNow(next.id)
                navigate(`/visit/${next.id}`)
              }}
              onCancel={() => navigate(`/visit/${visit.id}`)}
              onOpenVisit={(visitId) => navigate(`/visit/${visitId}`)}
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
              syncStatus={displaySyncStatus(visit, jobByVisit.get(visit.id))}
              syncError={jobByVisit.get(visit.id)?.lastError ?? visit.syncError ?? null}
              onRetrySync={() => void retryVisitSync(visit.id)}
              retryingSync={retryingVisitId === visit.id}
              duplicateMatches={
                duplicateWarning?.visitId === visit.id ? duplicateWarning.matches : []
              }
              onConfirmDuplicate={() => {
                const current = visit
                setDuplicateWarning(null)
                void submitVisit(current, { skipDuplicateCheck: true })
              }}
              onCancelDuplicate={() => setDuplicateWarning(null)}
              onOpenDuplicate={(visitId) => {
                setDuplicateWarning(null)
                navigate(`/visit/${visitId}`)
              }}
              onDeleteVisit={async () => {
                try {
                  await deleteVisitWithChildren(visit.id)
                  await deleteFormDraft(editVisitDraftId(visit.id)).catch(() => undefined)
                  await recordAudit({
                    ownerId: visit.ownerId,
                    visitId: visit.id,
                    type: 'visit_deleted',
                    summary: `Pembelian "${visit.name}" dihapus dari perangkat.`,
                  })
                  setVisit(null)
                  setDuplicateWarning(null)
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
                setNotice('Barang tersimpan.')
                navigate(`/visit/${visit.id}`)
              }}
              onPersisted={(saved) => syncVisitNow(saved.visitId)}
              onAddAnother={() => addItemToVisit(visit)}
              onVariantAdded={(next) => {
                setCurrentItem(next)
                navigate(`/visit/${visit.id}/item/${next.id}/photos`)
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
                {!user ? (
                  <>
                    <AlertTriangle size={26} />
                    <strong>
                      {ONLINE_MODE
                        ? 'Muat sesi akun sekarang'
                        : online
                          ? 'Muat sesi akun sekarang'
                          : 'Butuh internet sekali'}
                    </strong>
                    <span>
                      {ONLINE_MODE
                        ? NATIVE_APP
                          ? 'Masuk dengan koneksi internet untuk memakai APK Online yang langsung terhubung ke server.'
                          : 'Masuk dengan koneksi internet untuk memakai mode lapangan online.'
                        : online
                          ? 'Masuk dan muat data master untuk memakai mode lapangan; data tetap tersimpan di perangkat saat koneksi terputus.'
                          : 'Buka halaman ini sekali saat online dengan akun Anda. Setelah itu aplikasi tetap dapat dibuka tanpa internet.'}
                    </span>
                  </>
                ) : (
                  <>
                    <AlertTriangle size={26} />
                    <strong>
                      {ONLINE_MODE
                        ? 'Data master belum siap'
                        : online
                          ? 'Data master belum siap'
                          : 'Butuh internet untuk data master'}
                    </strong>
                    <span>
                      {ONLINE_MODE
                        ? 'Muat data master dari server untuk memakai pencarian produk/supplier.'
                        : online
                          ? 'Unduh data master agar pencarian produk/supplier tetap jalan offline.'
                          : 'Sambungkan ke internet untuk mengunduh data master.'}
                    </span>
                  </>
                )}
                <button
                  type="button"
                  className="field-button field-button--primary"
                  onClick={() => void prime()}
                  disabled={!online}
                >
                  <RefreshCw size={16} />
                  {ONLINE_MODE
                    ? user
                      ? 'Muat data master'
                      : 'Muat sesi sekarang'
                    : online
                      ? user
                        ? 'Unduh data master'
                        : 'Muat sesi sekarang'
                      : 'Menunggu koneksi internet'}
                </button>
              </div>
            )}
        </main>

        {showBottomNav && <BottomNav active={route.name} pendingSync={filterCounts.unsent} />}
      </div>
      {ONLINE_MODE && !online && <OnlineConnectionGate />}
    </>
  )
}
