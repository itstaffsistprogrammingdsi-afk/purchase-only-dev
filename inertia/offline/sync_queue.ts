import {
  fieldDb,
  saveSyncJob,
  type LocalItem,
  type LocalMeasurement,
  type LocalPhoto,
  type LocalVisit,
  type SyncJobRecord,
  type SyncJobStatus,
} from './store'

export function isDirtyRecord(record: { dirty: boolean; syncState: string }) {
  return record.dirty && record.syncState !== 'conflict' && record.syncState !== 'synced'
}

export type DirtyVisitGroup = {
  visitId: string
  visit: LocalVisit | undefined
  dirtyVisit: LocalVisit | null
  dirtyItems: LocalItem[]
  dirtyPhotos: LocalPhoto[]
  dirtyMeasurements: LocalMeasurement[]
  total: number
}

type OwnerData = {
  visits: LocalVisit[]
  items: LocalItem[]
  photos: LocalPhoto[]
  measurements: LocalMeasurement[]
}

export function buildDirtyGroups(data: OwnerData, ownerId: string): Map<string, DirtyVisitGroup> {
  const groups = new Map<string, DirtyVisitGroup>()
  const ensure = (visitId: string) => {
    let group = groups.get(visitId)
    if (!group) {
      group = {
        visitId,
        visit: undefined,
        dirtyVisit: null,
        dirtyItems: [],
        dirtyPhotos: [],
        dirtyMeasurements: [],
        total: 0,
      }
      groups.set(visitId, group)
    }
    return group
  }

  const visits = data.visits.filter((row) => row.ownerId === ownerId)
  for (const visit of visits) {
    if (isDirtyRecord(visit)) {
      const group = ensure(visit.id)
      group.dirtyVisit = visit
      group.total += 1
    }
  }

  const visitById = new Map(visits.map((visit) => [visit.id, visit]))
  const itemVisit = new Map<string, string>()

  for (const item of data.items) {
    if (item.ownerId !== ownerId) continue
    itemVisit.set(item.id, item.visitId)
    if (!isDirtyRecord(item)) continue
    const group = ensure(item.visitId)
    group.dirtyItems.push(item)
    group.total += 1
  }

  for (const photo of data.photos) {
    if (photo.ownerId !== ownerId || !isDirtyRecord(photo) || !photo.blob) continue
    const visitId = itemVisit.get(photo.itemId)
    if (!visitId) continue
    const group = ensure(visitId)
    group.dirtyPhotos.push(photo)
    group.total += 1
  }

  for (const measurement of data.measurements) {
    if (measurement.ownerId !== ownerId || measurement.stale || !isDirtyRecord(measurement))
      continue
    const visitId = itemVisit.get(measurement.itemId)
    if (!visitId) continue
    const group = ensure(visitId)
    group.dirtyMeasurements.push(measurement)
    group.total += 1
  }

  for (const group of groups.values()) {
    group.visit = visitById.get(group.visitId)
  }

  return groups
}

export async function loadOwnerData(ownerId: string): Promise<OwnerData> {
  const [allVisits, allItems, allPhotos, allMeasurements] = await Promise.all([
    fieldDb.visits.toArray(),
    fieldDb.items.toArray(),
    fieldDb.photos.toArray(),
    fieldDb.measurements.toArray(),
  ])
  return {
    visits: allVisits.filter((row) => row.ownerId === ownerId),
    items: allItems.filter((row) => row.ownerId === ownerId),
    photos: allPhotos.filter((row) => row.ownerId === ownerId),
    measurements: allMeasurements.filter((row) => row.ownerId === ownerId),
  }
}

/**
 * Sinkronisasi bisa terputus karena aplikasi ditutup paksa. Record yang
 * tertinggal di status "syncing" dikembalikan ke antrean agar bisa dicoba lagi.
 */
export async function recoverInterruptedSync(ownerId: string) {
  const now = Date.now()
  const data = await loadOwnerData(ownerId)
  const ownerIdSet = ownerId

  const resetVisit = async (visit: LocalVisit) => {
    if (visit.syncState !== 'syncing') return
    await fieldDb.visits.put({ ...visit, syncState: 'pending', syncError: null })
  }
  const resetItem = async (item: LocalItem) => {
    if (item.syncState !== 'syncing') return
    await fieldDb.items.put({ ...item, syncState: 'pending', syncError: null })
  }
  const resetPhoto = async (photo: LocalPhoto) => {
    if (photo.syncState !== 'syncing') return
    await fieldDb.photos.put({ ...photo, syncState: 'pending', syncError: null })
  }
  const resetMeasurement = async (measurement: LocalMeasurement) => {
    if (measurement.syncState !== 'syncing') return
    await fieldDb.measurements.put({ ...measurement, syncState: 'pending', syncError: null })
  }

  await Promise.all([
    ...data.visits.map(resetVisit),
    ...data.items.map(resetItem),
    ...data.photos.map(resetPhoto),
    ...data.measurements.map(resetMeasurement),
  ])

  const jobs = await fieldDb.syncJobs.where('ownerId').equals(ownerIdSet).toArray()
  for (const job of jobs) {
    if (job.status !== 'syncing') continue
    await saveSyncJob({
      ...job,
      status: 'failed',
      attempts: Math.max(job.attempts, 1),
      lastFailureKind: 'transient',
      lastError: 'Sinkronisasi sebelumnya terputus. Mencoba lagi saat online.',
      nextAttemptAt: now,
      updatedAt: now,
    })
  }
}

/**
 * Menyelaraskan antrean per pembelian dengan record dirty yang nyata.
 * Status "sent" tidak dihapus agar transaksi tetap terlihat sudah terkirim.
 */
export async function reconcileSyncJobs(ownerId: string): Promise<SyncJobRecord[]> {
  const data = await loadOwnerData(ownerId)
  const groups = buildDirtyGroups(data, ownerId)
  const existingJobs = await fieldDb.syncJobs.where('ownerId').equals(ownerId).toArray()
  const jobsById = new Map(existingJobs.map((job) => [job.visitId, job]))
  const now = Date.now()

  for (const group of groups.values()) {
    if (group.total === 0) continue
    const existing = jobsById.get(group.visitId)
    if (!existing) {
      const job: SyncJobRecord = {
        visitId: group.visitId,
        ownerId,
        status: 'pending',
        attempts: 0,
        nextAttemptAt: null,
        lastError: null,
        lastFailureKind: null,
        updatedAt: now,
      }
      await saveSyncJob(job)
      jobsById.set(job.visitId, job)
      continue
    }
    if (existing.status === 'sent') {
      const job: SyncJobRecord = {
        ...existing,
        status: 'pending',
        attempts: 0,
        nextAttemptAt: null,
        lastError: null,
        lastFailureKind: null,
        updatedAt: now,
      }
      await saveSyncJob(job)
      jobsById.set(job.visitId, job)
    } else if (existing.status === 'syncing') {
      const job: SyncJobRecord = { ...existing, status: 'pending', updatedAt: now }
      await saveSyncJob(job)
      jobsById.set(job.visitId, job)
    }
  }

  const knownVisitIds = new Set(data.visits.map((visit) => visit.id))
  const childVisitIds = new Set([...data.items.map((item) => item.visitId), ...groups.keys()])

  for (const [visitId, job] of [...jobsById.entries()]) {
    if (groups.has(visitId)) continue
    if (job.status === 'sent') continue
    const hasRows = knownVisitIds.has(visitId) || childVisitIds.has(visitId)
    if (!hasRows) {
      await fieldDb.syncJobs.delete(visitId)
      jobsById.delete(visitId)
      continue
    }
    if (job.status === 'pending' || job.status === 'syncing') {
      const next: SyncJobRecord = {
        ...job,
        status: 'failed',
        nextAttemptAt: null,
        lastFailureKind: job.lastFailureKind ?? 'permanent',
        lastError: job.lastError ?? 'Data belum lengkap atau berkonflik. Periksa lalu coba lagi.',
        updatedAt: now,
      }
      await saveSyncJob(next)
      jobsById.set(visitId, next)
    }
  }

  return [...jobsById.values()].sort((left, right) => right.updatedAt - left.updatedAt)
}

export type AutoSyncPlan = {
  visitIds: string[]
  delayMs: number
}

/**
 * Menentukan job yang sudah jatuh tempo untuk retry otomatis. Job pending
 * baru (belum pernah gagal) tidak diambil otomatis; pengguna tetap bisa
 * menekan "Kirim sekarang" atau job baru dijadwalkan lewat nextAttemptAt.
 */
export async function planAutoSync(
  ownerId: string,
  now = Date.now()
): Promise<AutoSyncPlan | null> {
  const jobs = await reconcileSyncJobs(ownerId)
  const scheduled = jobs.filter(
    (job) =>
      job.status !== 'sent' &&
      job.nextAttemptAt !== null &&
      job.lastFailureKind !== 'auth' &&
      job.lastFailureKind !== 'conflict' &&
      job.lastFailureKind !== 'permanent'
  )
  if (scheduled.length === 0) return null
  const due = scheduled.filter((job) => (job.nextAttemptAt ?? 0) <= now)
  const dueIds = due.map((job) => job.visitId)
  const delayMs = dueIds.length
    ? 0
    : Math.max(0, Math.min(...scheduled.map((job) => (job.nextAttemptAt ?? now) - now)))
  return { visitIds: dueIds, delayMs }
}

export async function pauseSyncJobForAuth(ownerId: string, visitId: string, message: string) {
  const job = await fieldDb.syncJobs.get(visitId)
  await saveSyncJob({
    visitId,
    ownerId,
    status: 'failed',
    attempts: (job?.attempts ?? 0) + 1,
    nextAttemptAt: null,
    lastError: message,
    lastFailureKind: 'auth',
    updatedAt: Date.now(),
  })
}

export function displaySyncStatus(
  visit: Pick<LocalVisit, 'syncState'>,
  job?: Pick<SyncJobRecord, 'status'> | null
): SyncJobStatus {
  if (job?.status === 'syncing') return 'syncing'
  if (visit.syncState === 'conflict') return 'failed'
  if (job) return job.status
  if (visit.syncState === 'synced') return 'sent'
  if (visit.syncState === 'syncing') return 'syncing'
  if (visit.syncState === 'failed') return 'failed'
  return 'pending'
}

export function syncStatusLabel(status: SyncJobStatus) {
  if (status === 'sent') return 'Terkirim'
  if (status === 'syncing') return 'Mengirim'
  if (status === 'failed') return 'Gagal'
  return 'Belum dikirim'
}
