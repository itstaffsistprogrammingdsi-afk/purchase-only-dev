export enum UserRole {
  superadmin = 'superadmin',
  cogs_staff = 'cogs_staff',
  main_warehouse_staff = 'main_warehouse_staff',
  main_warehouse_supervisor = 'main_warehouse_supervisor',
  branch_warehouse_staff = 'branch_warehouse_staff',
  procurement = 'procurement',
}

export enum PurchaseType {
  import = 'import',
  local = 'local',
}

export enum WarehouseType {
  main = 'main',
  branch = 'branch',
}

export enum SupplierPurchaseStatus {
  draft = 'draft',
  finalized = 'finalized',
  cancelled = 'cancelled',
}

export enum SupplierPurchaseWorkflowStatus {
  draft = 'draft',
  reviewed = 'reviewed',
  approved = 'approved',
  finalized = 'finalized',
  cancelled = 'cancelled',
}

export enum PurchaseRequestStatus {
  draft = 'draft',
  submitted = 'submitted',
  approved = 'approved',
  rejected = 'rejected',
  fulfilled = 'fulfilled',
  cancelled = 'cancelled',
}

/**
 * Phase 1 uses the values accepted by the shared database. The legacy TypeScript
 * enum also lists `alipay`, but the database has no check constraint for it and
 * the new application must never write it during the shared-database phase.
 */
export enum PaymentMethod {
  cash = 'cash',
  bank_transfer = 'bank_transfer',
  credit = 'credit',
  other = 'other',
}

export enum PurchaseInvoiceType {
  proforma_invoice = 'proforma_invoice',
  purchase_invoice = 'purchase_invoice',
  internal = 'internal',
}

export enum MasterDataRequestType {
  product = 'product',
  supplier = 'supplier',
}

export enum MasterDataRequestStatus {
  submitted = 'submitted',
  approved = 'approved',
  rejected = 'rejected',
  fulfilled = 'fulfilled',
}

export enum ReconciliationRunStatus {
  running = 'running',
  completed = 'completed',
  failed = 'failed',
}

export enum ReconciliationExceptionType {
  over_receipt = 'over_receipt',
  under_receipt = 'under_receipt',
  storage_gap = 'storage_gap',
  duplicate_candidate = 'duplicate_candidate',
  missing_bridge = 'missing_bridge',
  missing_master = 'missing_master',
  total_mismatch = 'total_mismatch',
  orphan_reference = 'orphan_reference',
}

export enum ReconciliationExceptionStatus {
  open = 'open',
  acknowledged = 'acknowledged',
  resolved = 'resolved',
  false_positive = 'false_positive',
}

export enum DerivedPurchaseStatus {
  draft = 'draft',
  pending_measurement = 'pending_measurement',
  ready_for_inbound = 'ready_for_inbound',
  partially_received = 'partially_received',
  received = 'received',
  over_received = 'over_received',
  cancelled = 'cancelled',
}

export enum ImageOwnerType {
  purchase_detail_movement = 'purchase_detail_movement',
  product = 'product',
  purchase_invoice = 'purchase_invoice',
  ai_purchase_item = 'ai_purchase_item',
}
