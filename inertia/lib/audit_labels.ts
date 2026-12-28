const actionLabels: Record<string, string> = {
  'division.created': 'Divisi dibuat',
  'division.deleted': 'Divisi dihapus',
  'division.updated': 'Divisi diperbarui',
  'field_purchase.finalized': 'Pembelian lapangan diselesaikan',
  'field_purchase.pending_review': 'Pembelian lapangan menunggu persetujuan produk',
  'field_purchase.conflict': 'Pembelian lapangan perlu diperbaiki',
  'marking_code.created': 'Kode label karton dibuat',
  'marking_code.deleted': 'Kode label karton dihapus',
  'marking_code.downloaded': 'Kode label karton diunduh',
  'master_data_request.approved': 'Pengajuan data master disetujui',
  'master_data_request.fulfilled': 'Pengajuan data master dipenuhi',
  'master_data_request.measurement_approved': 'Ukuran produk disetujui ke Master Data',
  'master_data_request.product_created': 'Produk dibuat dari pengajuan',
  'master_data_request.rejected': 'Pengajuan data master ditolak',
  'master_data_request.submitted': 'Pengajuan data master dikirim',
  'product.created': 'Produk dibuat',
  'product.updated': 'Produk diperbarui',
  'product.deleted': 'Produk dihapus',
  'product_type.created': 'Tipe produk dibuat',
  'product_type.deleted': 'Tipe produk dihapus',
  'product_type.updated': 'Tipe produk diperbarui',
  'product_variant.created': 'Varian produk dibuat',
  'purchase_batch.created': 'Batch pengiriman dibuat',
  'purchase_batch.deleted': 'Batch pengiriman dihapus',
  'purchase_batch.updated': 'Batch pengiriman diperbarui',
  'purchase_detail.warehouse_measured': 'Pengukuran barang disimpan',
  'purchase_request.approved': 'Permintaan pembelian disetujui',
  'purchase_request.cancelled': 'Permintaan pembelian dibatalkan',
  'purchase_request.created': 'Permintaan pembelian dibuat',
  'purchase_request.deleted': 'Permintaan pembelian dihapus',
  'purchase_request.rejected': 'Permintaan pembelian ditolak',
  'purchase_request.submitted': 'Permintaan pembelian diajukan',
  'purchase_request.updated': 'Permintaan pembelian diperbarui',
  'purchase_tracking.movement_created': 'Pergerakan barang ditambahkan',
  'purchase_tracking.movement_deleted': 'Pergerakan barang dihapus',
  'purchase_tracking.movement_updated': 'Pergerakan barang diperbarui',
  'reconciliation.exception_acknowledged': 'Temuan rekonsiliasi dikonfirmasi',
  'reconciliation.exception_resolved': 'Temuan rekonsiliasi diselesaikan',
  'reconciliation.run': 'Pemeriksaan rekonsiliasi dijalankan',
  'supplier.created': 'Supplier dibuat',
  'supplier.updated': 'Supplier diperbarui',
  'supplier_purchase.cancelled': 'Pembelian dibatalkan',
  'supplier_purchase.created': 'Pembelian dibuat',
  'supplier_purchase.finalized': 'Pembelian diselesaikan',
  'supplier_purchase.info_updated': 'Invoice dan catatan pembelian diperbarui',
  'supplier_purchase.item_added': 'Barang ditambahkan ke pembelian',
  'supplier_purchase.item_deleted': 'Barang dihapus dari pembelian',
  'supplier_purchase.item_updated': 'Barang dalam pembelian diperbarui',
  'supplier_purchase.updated': 'Pembelian diperbarui',
  'unit.created': 'Satuan dibuat',
  'unit.deleted': 'Satuan dihapus',
  'unit.updated': 'Satuan diperbarui',
  'warehouse.created': 'Gudang dibuat',
  'warehouse.deleted': 'Gudang dihapus',
  'warehouse.updated': 'Gudang diperbarui',
}

const resourceLabels: Record<string, string> = {
  division: 'Divisi',
  marking_code: 'Kode label karton',
  product: 'Produk',
  product_type: 'Tipe produk',
  product_variant: 'Varian produk',
  purchase_batch: 'Batch pengiriman',
  purchase_detail: 'Rincian pembelian',
  purchase_master_data_request: 'Pengajuan data master',
  purchase_reconciliation_exception: 'Temuan rekonsiliasi',
  purchase_reconciliation_run: 'Pemeriksaan rekonsiliasi',
  purchase_request: 'Permintaan pembelian',
  purchasing_capture_visit: 'Pembelian lapangan',
  supplier: 'Supplier',
  supplier_purchase: 'Pembelian',
  unit: 'Satuan',
  warehouse: 'Gudang',
}

function readableFallback(value: string) {
  return value.replaceAll(/[._]/g, ' ').replace(/\b\w/g, (character) => character.toUpperCase())
}

export function auditActionLabel(action: string | null | undefined) {
  if (!action) return '-'
  return actionLabels[action] ?? readableFallback(action)
}

export function auditResourceLabel(resourceType: string | null | undefined) {
  if (!resourceType) return '-'
  return resourceLabels[resourceType] ?? readableFallback(resourceType)
}
