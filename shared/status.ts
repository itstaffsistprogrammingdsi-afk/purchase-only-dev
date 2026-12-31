export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'accent'

export type StatusMeta = {
  label: string
  tone: StatusTone
}

const statusMap: Record<string, StatusMeta> = {
  draft: { label: 'Belum selesai', tone: 'neutral' },
  submitted: { label: 'Diajukan', tone: 'info' },
  reviewed: { label: 'Ditinjau', tone: 'info' },
  approved: { label: 'Disetujui', tone: 'success' },
  rejected: { label: 'Ditolak', tone: 'danger' },
  fulfilled: { label: 'Terpenuhi', tone: 'success' },
  cancelled: { label: 'Dibatalkan', tone: 'neutral' },
  finalized: { label: 'Selesai', tone: 'success' },
  pending_measurement: { label: 'Menunggu pengukuran', tone: 'warning' },
  ready_for_inbound: { label: 'Siap diterima', tone: 'info' },
  partially_received: { label: 'Diterima sebagian', tone: 'warning' },
  received: { label: 'Diterima', tone: 'success' },
  over_received: { label: 'Kelebihan terima', tone: 'danger' },
  pending: { label: 'Menunggu', tone: 'warning' },
  open: { label: 'Terbuka', tone: 'warning' },
  exception: { label: 'Perlu dicek', tone: 'danger' },
  running: { label: 'Berjalan', tone: 'info' },
  completed: { label: 'Selesai', tone: 'success' },
  failed: { label: 'Gagal', tone: 'danger' },
  conflict: { label: 'Konflik', tone: 'warning' },
  pending_review: { label: 'Menunggu persetujuan', tone: 'warning' },
  resolved: { label: 'Selesai', tone: 'success' },
  acknowledged: { label: 'Dikonfirmasi', tone: 'info' },
  false_positive: { label: 'Bukan masalah', tone: 'neutral' },
  ignored: { label: 'Diabaikan', tone: 'neutral' },
  import: { label: 'Impor', tone: 'info' },
  local: { label: 'Lokal', tone: 'neutral' },
  main: { label: 'Gudang utama', tone: 'info' },
  branch: { label: 'Gudang cabang', tone: 'neutral' },
  product: { label: 'Produk', tone: 'info' },
  supplier: { label: 'Supplier', tone: 'neutral' },
  import_movement: { label: 'Pergerakan impor', tone: 'info' },
  local_movement: { label: 'Pergerakan lokal', tone: 'neutral' },
  warehouse: { label: 'Gudang', tone: 'neutral' },
  forwarder: { label: 'Ekspedisi', tone: 'info' },
  goods_pic: { label: 'Penanggung jawab barang', tone: 'neutral' },
  fixed_value: { label: 'Nilai tetap', tone: 'neutral' },
  percentage_value: { label: 'Persentase', tone: 'info' },
  formula: { label: 'Formula', tone: 'neutral' },
  calc_result: { label: 'Hasil kalkulasi', tone: 'success' },
  aggregate: { label: 'Agregat', tone: 'info' },
  group_display: { label: 'Grup tampilan', tone: 'neutral' },
  fixed_input: { label: 'Input tetap', tone: 'neutral' },
  percentage_input: { label: 'Input persentase', tone: 'info' },
  item: { label: 'Item', tone: 'info' },
  fixed: { label: 'Nilai tetap', tone: 'neutral' },
  percentage: { label: 'Persentase', tone: 'info' },
  active: { label: 'Aktif', tone: 'success' },
  inactive: { label: 'Nonaktif', tone: 'neutral' },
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
