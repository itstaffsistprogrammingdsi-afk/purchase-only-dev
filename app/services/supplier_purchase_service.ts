import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import SupplierPurchase from '#models/supplier_purchase'
import SupplierPurchaseItem from '#models/supplier_purchase_item'
import PurchaseBatch from '#models/purchase_batch'
import PurchaseDetail from '#models/purchase_detail'
import PurchaseDetailComponent from '#models/purchase_detail_component'
import PurchaseRequestItem from '#models/purchase_request_item'
import Product from '#models/product'
import ProductCategory from '#models/product_category'
import ProductComponent from '#models/product_component'
import Warehouse from '#models/warehouse'
import Division from '#models/division'
import PurchaseAuditService from '#services/purchase_audit_service'
import { SupplierPurchaseStatus, SupplierPurchaseWorkflowStatus } from '#types/enums'
import type User from '#models/user'

export class SupplierPurchaseError extends Error {
  constructor(
    message: string,
    public status: number = 422
  ) {
    super(message)
  }
}

export type SupplierPurchaseHeaderInput = {
  purchaseBatchId: string
  supplierId: string
  supplierInvoiceNumber?: string
  invoiceDate?: string
  currency: string
  exchangeRate?: number
  dueDate?: string
  notes?: string
}

export type SupplierPurchaseItemInput = {
  productId: string
  qty: number
  pricePerUnit: number
  targetWarehouseId?: string
  targetDivisionId?: string
  purchaseRequestItemId?: string
  notes?: string
}

export type FinalizePurchaseOptions = {
  client?: QueryClientContract
  finalizedAt?: DateTime
  onDetailCreated?: (item: SupplierPurchaseItem, detail: PurchaseDetail) => Promise<void> | void
}

export default class SupplierPurchaseService {
  static generateInternalNumber(now = new Date()) {
    const date = now.toISOString().slice(0, 10).replaceAll('-', '')
    const random = crypto.randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase()
    return `PS/${date}/${random}`
  }

  static async createDraft(actor: User, input: SupplierPurchaseHeaderInput) {
    return db.transaction(async (trx) => {
      const batch = await PurchaseBatch.query({ client: trx })
        .where('id', input.purchaseBatchId)
        .firstOrFail()

      const purchase = await SupplierPurchase.create(
        {
          internalNumber: this.generateInternalNumber(),
          purchaseType: batch.purchaseType,
          purchaseBatchId: batch.id,
          supplierId: input.supplierId,
          supplierInvoiceNumber: input.supplierInvoiceNumber ?? null,
          invoiceDate: input.invoiceDate ? DateTime.fromISO(input.invoiceDate) : null,
          currency: input.currency.toUpperCase(),
          exchangeRate: input.exchangeRate !== undefined ? String(input.exchangeRate) : null,
          dueDate: input.dueDate ? DateTime.fromISO(input.dueDate) : null,
          status: SupplierPurchaseStatus.draft,
          workflowStatus: SupplierPurchaseWorkflowStatus.draft,
          inputMethod: 'simple',
          totalAmount: '0',
          totalPaid: '0',
          additionalNote: input.notes ?? null,
        },
        { client: trx }
      )

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'supplier_purchase.created',
          resourceType: 'supplier_purchase',
          resourceId: purchase.id,
          newValues: { internalNumber: purchase.internalNumber, status: purchase.status },
        },
        trx
      )

      return purchase
    })
  }

  static async updateDraft(actor: User, purchaseId: string, input: SupplierPurchaseHeaderInput) {
    return db.transaction(async (trx) => {
      const purchase = await this.lockDraft(purchaseId, trx)
      const batch = await PurchaseBatch.query({ client: trx })
        .where('id', input.purchaseBatchId)
        .firstOrFail()

      purchase.purchaseBatchId = batch.id
      purchase.purchaseType = batch.purchaseType
      purchase.supplierId = input.supplierId
      purchase.supplierInvoiceNumber = input.supplierInvoiceNumber ?? null
      purchase.invoiceDate = input.invoiceDate ? DateTime.fromISO(input.invoiceDate) : null
      purchase.currency = input.currency.toUpperCase()
      purchase.exchangeRate = input.exchangeRate !== undefined ? String(input.exchangeRate) : null
      purchase.dueDate = input.dueDate ? DateTime.fromISO(input.dueDate) : null
      purchase.additionalNote = input.notes ?? null
      await purchase.save()

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'supplier_purchase.updated',
          resourceType: 'supplier_purchase',
          resourceId: purchase.id,
        },
        trx
      )

      return purchase
    })
  }

  static async addItem(actor: User, purchaseId: string, input: SupplierPurchaseItemInput) {
    return db.transaction(async (trx) => {
      const purchase = await this.lockDraft(purchaseId, trx)
      const product = await Product.query({ client: trx })
        .where('id', input.productId)
        .firstOrFail()
      await this.assertDestination(input, trx)

      const item = await SupplierPurchaseItem.create(
        {
          supplierPurchaseId: purchase.id,
          productId: product.id,
          qty: input.qty,
          pricePerUnit: String(input.pricePerUnit),
          targetWarehouseId: input.targetWarehouseId ?? null,
          targetDivisionId: input.targetDivisionId ?? null,
          purchaseRequestItemId: input.purchaseRequestItemId ?? null,
          notes: input.notes ?? null,
        },
        { client: trx }
      )

      await this.refreshDraftTotal(purchase.id, trx)

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'supplier_purchase.item_added',
          resourceType: 'supplier_purchase',
          resourceId: purchase.id,
          newValues: { itemId: item.id, productId: item.productId, qty: item.qty },
        },
        trx
      )

      return item
    })
  }

  static async updateItem(
    actor: User,
    purchaseId: string,
    itemId: string,
    input: SupplierPurchaseItemInput
  ) {
    return db.transaction(async (trx) => {
      const purchase = await this.lockDraft(purchaseId, trx)
      const item = await SupplierPurchaseItem.query({ client: trx })
        .where('id', itemId)
        .where('supplierPurchaseId', purchase.id)
        .forUpdate()
        .firstOrFail()

      await this.assertDestination(input, trx)

      item.productId = input.productId
      item.qty = input.qty
      item.pricePerUnit = String(input.pricePerUnit)
      item.targetWarehouseId = input.targetWarehouseId ?? null
      item.targetDivisionId = input.targetDivisionId ?? null
      item.purchaseRequestItemId = input.purchaseRequestItemId ?? null
      item.notes = input.notes ?? null
      await item.save()

      await this.refreshDraftTotal(purchase.id, trx)

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'supplier_purchase.item_updated',
          resourceType: 'supplier_purchase',
          resourceId: purchase.id,
          newValues: { itemId: item.id, productId: item.productId, qty: item.qty },
        },
        trx
      )

      return item
    })
  }

  static async deleteItem(actor: User, purchaseId: string, itemId: string) {
    return db.transaction(async (trx) => {
      const purchase = await this.lockDraft(purchaseId, trx)
      const item = await SupplierPurchaseItem.query({ client: trx })
        .where('id', itemId)
        .where('supplierPurchaseId', purchase.id)
        .forUpdate()
        .firstOrFail()

      await item.delete()
      await this.refreshDraftTotal(purchase.id, trx)

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'supplier_purchase.item_deleted',
          resourceType: 'supplier_purchase',
          resourceId: purchase.id,
          oldValues: { itemId: item.id, productId: item.productId, qty: item.qty },
        },
        trx
      )
    })
  }

  static async finalize(actor: User, purchaseId: string, options: FinalizePurchaseOptions = {}) {
    const run = async (trx: QueryClientContract) => {
      const purchase = await SupplierPurchase.query({ client: trx })
        .where('id', purchaseId)
        .preload('batch')
        .forUpdate()
        .first()

      if (!purchase) throw new SupplierPurchaseError('Supplier purchase not found', 404)
      if (purchase.status !== SupplierPurchaseStatus.draft) {
        throw new SupplierPurchaseError('Only draft purchases can be finalized', 409)
      }
      if (!purchase.purchaseBatchId || !purchase.batch) {
        throw new SupplierPurchaseError('Purchase must belong to a batch', 422)
      }
      if (!purchase.supplierInvoiceNumber) {
        throw new SupplierPurchaseError('Supplier invoice number is required', 422)
      }

      const items = await SupplierPurchaseItem.query({ client: trx })
        .where('supplierPurchaseId', purchase.id)
        .orderBy('createdAt', 'asc')

      if (items.length === 0) {
        throw new SupplierPurchaseError('Add at least one purchase item', 422)
      }

      const existingDetails = await PurchaseDetail.query({ client: trx })
        .where('supplierPurchaseId', purchase.id)
        .count('* as total')
      if (Number(existingDetails[0].$extras.total) > 0) {
        throw new SupplierPurchaseError('Purchase details already exist', 409)
      }

      const finalizedAt = options.finalizedAt ?? DateTime.now()
      let totalAmount = 0
      let detailNumber = 0

      for (const item of items) {
        detailNumber += 1
        if (!item.targetWarehouseId || !item.targetDivisionId) {
          throw new SupplierPurchaseError('Every item needs a target warehouse and division', 422)
        }

        const product = await Product.query({ client: trx })
          .where('id', item.productId)
          .firstOrFail()
        const warehouse = await Warehouse.query({ client: trx })
          .where('id', item.targetWarehouseId)
          .firstOrFail()
        const division = await Division.query({ client: trx })
          .where('id', item.targetDivisionId)
          .firstOrFail()

        if (!product.code) {
          throw new SupplierPurchaseError(
            `Product ${product.name} has no master code. Request the master owner to complete it.`,
            422
          )
        }
        if (!warehouse.code || !division.code) {
          throw new SupplierPurchaseError('Warehouse and division codes are required', 422)
        }

        const category = product.categoryId
          ? await ProductCategory.query({ client: trx }).where('id', product.categoryId).first()
          : null
        if (!category?.code) {
          throw new SupplierPurchaseError(
            `Product ${product.name} has no category code. Request the master owner to complete it.`,
            422
          )
        }

        const cbmPerUnit = Number(product.cbmPerUnit ?? 0)
        const totalCbm = cbmPerUnit * item.qty
        const pricePerUnit = Number(item.pricePerUnit)
        const totalUnitPrice = pricePerUnit * item.qty
        const code = [
          product.code,
          category.code,
          purchase.batch.batchNumber,
          finalizedAt.toFormat('ddMMyyyy'),
          detailNumber,
          warehouse.code,
          division.code,
        ].join('/')

        const detail = await PurchaseDetail.create(
          {
            purchaseId: purchase.purchaseBatchId,
            supplierPurchaseId: purchase.id,
            productId: product.id,
            qty: item.qty,
            supplierId: purchase.supplierId,
            currency: purchase.currency,
            pricePerUnit: String(pricePerUnit),
            totalUnitPrice: String(totalUnitPrice),
            totalPrice: String(totalUnitPrice),
            targetWarehouseId: warehouse.id,
            targetDivisionId: division.id,
            cbmPerUnit: String(cbmPerUnit),
            totalCbm: String(totalCbm),
            exchangeRate: purchase.exchangeRate,
            purchaseDetailNumber: detailNumber,
            code,
          },
          { client: trx }
        )

        await this.snapshotBom(detail, product, item.qty, trx)
        await this.linkPurchaseRequestItem(item, detail, trx)
        await options.onDetailCreated?.(item, detail)

        totalAmount += totalUnitPrice
      }

      purchase.totalAmount = String(totalAmount)
      purchase.status = SupplierPurchaseStatus.finalized
      purchase.workflowStatus = SupplierPurchaseWorkflowStatus.finalized
      purchase.finalizedAt = finalizedAt
      await purchase.save()

      await this.refreshBatchTotals(purchase.purchaseBatchId, trx)

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'supplier_purchase.finalized',
          resourceType: 'supplier_purchase',
          resourceId: purchase.id,
          oldValues: { status: SupplierPurchaseStatus.draft },
          newValues: {
            status: purchase.status,
            totalAmount,
            details: detailNumber,
          },
        },
        trx
      )

      return purchase
    }

    if (options.client) return run(options.client)
    return db.transaction(run)
  }

  static async cancel(actor: User, purchaseId: string) {
    return db.transaction(async (trx) => {
      const purchase = await SupplierPurchase.query({ client: trx })
        .where('id', purchaseId)
        .forUpdate()
        .first()

      if (!purchase) throw new SupplierPurchaseError('Supplier purchase not found', 404)
      if (purchase.status !== SupplierPurchaseStatus.draft) {
        throw new SupplierPurchaseError('Only draft purchases can be cancelled', 409)
      }

      purchase.status = SupplierPurchaseStatus.cancelled
      purchase.workflowStatus = SupplierPurchaseWorkflowStatus.cancelled
      await purchase.save()

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'supplier_purchase.cancelled',
          resourceType: 'supplier_purchase',
          resourceId: purchase.id,
          newValues: { status: purchase.status },
        },
        trx
      )

      return purchase
    })
  }

  private static async lockDraft(purchaseId: string, trx: QueryClientContract) {
    const purchase = await SupplierPurchase.query({ client: trx })
      .where('id', purchaseId)
      .forUpdate()
      .first()

    if (!purchase) throw new SupplierPurchaseError('Supplier purchase not found', 404)
    if (purchase.status !== SupplierPurchaseStatus.draft) {
      throw new SupplierPurchaseError('Only draft purchases can be edited', 409)
    }
    return purchase
  }

  private static async assertDestination(
    input: SupplierPurchaseItemInput,
    trx: QueryClientContract
  ) {
    if (!input.targetWarehouseId || !input.targetDivisionId) {
      throw new SupplierPurchaseError('Target warehouse and division are required', 422)
    }

    const [warehouse, division] = await Promise.all([
      Warehouse.query({ client: trx }).where('id', input.targetWarehouseId).first(),
      Division.query({ client: trx }).where('id', input.targetDivisionId).first(),
    ])

    if (!warehouse || !division) {
      throw new SupplierPurchaseError('Target warehouse or division does not exist', 422)
    }
  }

  private static async snapshotBom(
    detail: PurchaseDetail,
    product: Product,
    qty: number,
    trx: QueryClientContract
  ) {
    const components = await ProductComponent.query({ client: trx }).where('productId', product.id)

    for (const component of components) {
      await PurchaseDetailComponent.create(
        {
          purchaseDetailId: detail.id,
          productComponentId: component.id,
          componentCode: component.code,
          componentName: component.name,
          quantityPerUnit: component.quantityPerUnit,
          expectedQty: String(Number(component.quantityPerUnit) * qty),
        },
        { client: trx }
      )
    }
  }

  private static async linkPurchaseRequestItem(
    item: SupplierPurchaseItem,
    detail: PurchaseDetail,
    trx: QueryClientContract
  ) {
    if (!item.purchaseRequestItemId) return

    const requestItem = await PurchaseRequestItem.query({ client: trx })
      .where('id', item.purchaseRequestItemId)
      .preload('purchaseRequest')
      .forUpdate()
      .firstOrFail()

    if (requestItem.purchaseRequest.status !== 'approved') {
      throw new SupplierPurchaseError('Purchase request must be approved', 422)
    }
    if (requestItem.productId !== detail.productId) {
      throw new SupplierPurchaseError('Purchase request product does not match the detail', 422)
    }
    if (requestItem.fullfilledByPurchaseDetailId) {
      throw new SupplierPurchaseError('Purchase request item is already linked', 409)
    }

    const fulfilledQty = Math.min(Number(requestItem.approvedQty), detail.qty)
    if (fulfilledQty > Number(requestItem.approvedQty) || fulfilledQty > detail.qty) {
      throw new SupplierPurchaseError('Fulfilled quantity exceeds approved or detail quantity', 422)
    }

    requestItem.fullfilledByPurchaseDetailId = detail.id
    requestItem.fulfilledQty = String(fulfilledQty)
    await requestItem.save()
  }

  private static async refreshDraftTotal(purchaseId: string, trx: QueryClientContract) {
    const row = await trx
      .from('supplier_purchase_items')
      .where('supplier_purchase_id', purchaseId)
      .select(trx.raw('COALESCE(SUM(qty * price_per_unit), 0) as total'))
      .first()

    await trx
      .from('supplier_purchases')
      .where('id', purchaseId)
      .update({ total_amount: Number(row?.total ?? 0) })
  }

  /**
   * Keeps `purchase_batches.grand_total_cbm` and the compatibility `purchases`
   * row in sync with the finalized details.
   */
  static async refreshBatchTotals(batchId: string, trx: QueryClientContract) {
    const row = await trx
      .from('purchase_details')
      .where('purchase_id', batchId)
      .select(trx.raw('COALESCE(SUM(total_cbm), 0) as total'))
      .first()

    const total = Number(row?.total ?? 0)

    await trx.from('purchase_batches').where('id', batchId).update({ grand_total_cbm: total })
    await trx.from('purchases').where('id', batchId).update({ grand_total_cbm: total })
  }
}
