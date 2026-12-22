import type { HttpContext } from '@adonisjs/core/http'
import PurchasePolicy from '#policies/purchase_policy'
import PurchaseRequestPolicy from '#policies/purchase_request_policy'
import ReconciliationPolicy from '#policies/reconciliation_policy'

export default class PurchasePagesController {
  async purchaseRequests({ inertia, bouncer }: HttpContext) {
    await bouncer.with(PurchaseRequestPolicy).authorize('view')
    return inertia.render('purchase-requests/index', {})
  }

  async purchaseBatches({ inertia, bouncer }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('viewPurchaseDetail')
    return inertia.render('purchase-batches/index', {})
  }

  async supplierPurchases({ inertia, bouncer }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('view')
    return inertia.render('supplier-purchases/index', {})
  }

  async purchaseDetail({ params, inertia, bouncer }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('viewPurchaseDetail')
    return inertia.render('purchase-batches/show', { purchaseId: params.id })
  }

  async markingCodes({ inertia, bouncer }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('manageMarkingCode')
    return inertia.render('marking-codes/index', {})
  }

  async purchaseTracking({ inertia, bouncer }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('manageTracking')
    return inertia.render('purchase-tracking/index', {})
  }

  async offline({ view, bouncer, auth }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('manageFieldPurchase')
    const user = auth.user!
    return view.render('offline', {
      user: {
        id: user.id,
        username: user.username,
        fullName: user.fullName,
        role: user.role,
      },
    })
  }

  async auditEvents({ inertia, bouncer }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('view')
    return inertia.render('audit-events/index', {})
  }

  async reconciliation({ inertia, bouncer }: HttpContext) {
    await bouncer.with(ReconciliationPolicy).authorize('view')
    return inertia.render('reconciliation/index', {})
  }

  async masterData({ inertia, auth }: HttpContext) {
    if (!auth.user) return inertia.render('errors/not_found', {})
    return inertia.render('master-data/index', {})
  }
}
