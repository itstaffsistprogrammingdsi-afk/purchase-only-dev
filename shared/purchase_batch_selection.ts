export type BatchSelection = {
  mode: 'existing' | 'new' | 'none'
  batchId: string
  batchNumber: string
}

export function visitBatchFields(selection: BatchSelection) {
  return selection.mode === 'existing'
    ? { purchaseBatchId: selection.batchId.trim() || null, batchNumber: null }
    : selection.mode === 'new'
      ? { purchaseBatchId: null, batchNumber: selection.batchNumber.trim() || null }
      : { purchaseBatchId: null, batchNumber: null }
}
