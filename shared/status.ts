export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'accent'

export type StatusMeta = {
  label: string
  tone: StatusTone
}

const statusMap: Record<string, StatusMeta> = {
  draft: { label: 'Draft', tone: 'neutral' },
  submitted: { label: 'Diajukan', tone: 'info' },
  reviewed: { label: 'Ditinjau', tone: 'info' },
  approved: { label: 'Disetujui', tone: 'success' },
  rejected: { label: 'Ditolak', tone: 'danger' },
  fulfilled: { label: 'Dipenuhi', tone: 'accent' },
  cancelled: { label: 'Dibatalkan', tone: 'neutral' },
  finalized: { label: 'Final', tone: 'success' },
  ready_for_inbound: { label: 'Siap inbound', tone: 'info' },
  partially_received: { label: 'Diterima sebagian', tone: 'warning' },
  received: { label: 'Diterima', tone: 'success' },
  over_received: { label: 'Kelebihan terima', tone: 'danger' },
  pending: { label: 'Menunggu', tone: 'warning' },
  open: { label: 'Terbuka', tone: 'warning' },
  exception: { label: 'Pengecualian', tone: 'danger' },
  running: { label: 'Berjalan', tone: 'info' },
  completed: { label: 'Selesai', tone: 'success' },
  failed: { label: 'Gagal', tone: 'danger' },
  resolved: { label: 'Selesai', tone: 'success' },
  acknowledged: { label: 'Dikonfirmasi', tone: 'info' },
  false_positive: { label: 'Positif palsu', tone: 'neutral' },
  ignored: { label: 'Diabaikan', tone: 'neutral' },
  import: { label: 'Import', tone: 'info' },
  local: { label: 'Lokal', tone: 'accent' },
  main: { label: 'Gudang utama', tone: 'info' },
  branch: { label: 'Gudang cabang', tone: 'neutral' },
  product: { label: 'Produk', tone: 'info' },
  supplier: { label: 'Supplier', tone: 'accent' },
}

export function statusMeta(status: string | null | undefined): StatusMeta {
  if (!status) return { label: '-', tone: 'neutral' }
  return (
    statusMap[status] ?? {
      label: status.charAt(0).toUpperCase() + status.slice(1).replaceAll('_', ' '),
      tone: 'neutral',
    }
  )
}
