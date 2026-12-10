import type { HttpContext } from '@adonisjs/core/http'
import PurchasePolicy from '#policies/purchase_policy'
import SupplierPurchaseService from '#services/supplier_purchase_service'
import SupplierPurchase from '#models/supplier_purchase'
import {
  createSupplierPurchaseValidator,
  supplierPurchaseItemValidator,
  updateSupplierPurchaseValidator,
} from '#validators/supplier_purchase'

export default class SupplierPurchasesController {
  async index({ bouncer, response }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('view')
    const purchases = await SupplierPurchase.query()
      .preload('supplier')
      .preload('batch')
      .orderBy('createdAt', 'desc')
      .limit(100)
    return response.ok(purchases)
  }

  async show({ params, bouncer, response }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('view')
    const purchase = await SupplierPurchase.query()
      .where('id', params.id)
      .preload('supplier')
      .preload('batch')
      .preload('draftItems', (query) => query.preload('product'))
      .preload('details', (query) => query.preload('product'))
      .firstOrFail()
    return response.ok(purchase)
  }

  async store({ request, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('create')
    const payload = await request.validateUsing(createSupplierPurchaseValidator)
    const purchase = await SupplierPurchaseService.createDraft(auth.user!, payload)
    return response.created(purchase)
  }

  async update({ params, request, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('edit')
    const payload = await request.validateUsing(updateSupplierPurchaseValidator)
    const purchase = await SupplierPurchaseService.updateDraft(auth.user!, params.id, payload)
    return response.ok(purchase)
  }

  async addItem({ params, request, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('edit')
    const payload = await request.validateUsing(supplierPurchaseItemValidator)
    const item = await SupplierPurchaseService.addItem(auth.user!, params.id, payload)
    return response.created(item)
  }

  async updateItem({ params, request, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('edit')
    const payload = await request.validateUsing(supplierPurchaseItemValidator)
    const item = await SupplierPurchaseService.updateItem(
      auth.user!,
      params.id,
      params.itemId,
      payload
    )
    return response.ok(item)
  }

  async deleteItem({ params, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('edit')
    await SupplierPurchaseService.deleteItem(auth.user!, params.id, params.itemId)
    return response.noContent()
  }

  async finalize({ params, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('finalize')
    const purchase = await SupplierPurchaseService.finalize(auth.user!, params.id)
    return response.ok(purchase)
  }

  async cancel({ params, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('edit')
    const purchase = await SupplierPurchaseService.cancel(auth.user!, params.id)
    return response.ok(purchase)
  }
}
