import type { HttpContext } from '@adonisjs/core/http'
import PurchasePolicy from '#policies/purchase_policy'
import PurchaseRequestPolicy from '#policies/purchase_request_policy'
import MasterDataRequestPolicy from '#policies/master_data_request_policy'

export default class PurchasePagesController {
  async purchaseRequests({ inertia, bouncer }: HttpContext) {
    await bouncer.with(PurchaseRequestPolicy).authorize('view')
    return inertia.render('purchase-requests/index', {})
  }

  async masterDataRequests({ inertia, bouncer }: HttpContext) {
    await bouncer.with(MasterDataRequestPolicy).authorize('view')
    return inertia.render('master-data-requests/index', {})
  }

  async purchaseBatches({ inertia, bouncer }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('view')
    return inertia.render('purchase-batches/index', {})
  }

  async supplierPurchases({ inertia, bouncer }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('view')
    return inertia.render('supplier-purchases/index', {})
  }

  async masterData({ inertia, auth }: HttpContext) {
    if (!auth.user) return inertia.render('errors/not_found', {})
    return inertia.render('master-data/index', {})
  }
}
