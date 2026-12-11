import type { HttpContext } from '@adonisjs/core/http'
import QRCode from 'qrcode'
import PurchasePolicy from '#policies/purchase_policy'
import MarkingCode from '#models/marking_code'
import PurchaseDetail from '#models/purchase_detail'
import SupplierPurchase from '#models/supplier_purchase'
import MarkingCodeService, { MarkingCodeError } from '#services/marking_code_service'
import PdfService from '#services/pdf_service'
import { SupplierPurchaseStatus } from '#types/enums'
import { createMarkingCodeValidator } from '#validators/marking_code'

export default class MarkingCodesController {
  async index({ request, bouncer, response }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('manageMarkingCode')

    const search = String(request.input('search', '')).trim()
    const limit = Math.min(Number(request.input('limit', 250)) || 250, 500)
    const query = MarkingCode.query()
      .preload('supplier')
      .preload('purchase')
      .preload('details', (details) => details.preload('product'))
      .orderBy('createdAt', 'desc')
      .limit(limit)

    if (search) {
      query.where((builder) =>
        builder
          .whereILike('code', `%${search}%`)
          .orWhereILike('purchaseBatch', `%${search}%`)
          .orWhereILike('supplierCode', `%${search}%`)
      )
    }

    return response.ok(await query)
  }

  async purchaseOptions({ request, bouncer, response }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('manageMarkingCode')

    const search = String(request.input('search', '')).trim()
    const requestedLimit = Number(request.input('limit', 30))
    const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 100) : 30
    const query = SupplierPurchase.query()
      .where('status', SupplierPurchaseStatus.finalized)
      .whereHas('details', (details) => details.whereNotNull('supplierId'))
      .preload('supplier')
      .preload('batch')
      .orderBy('createdAt', 'desc')
      .limit(limit)

    if (search) {
      query.where((builder) => {
        builder
          .whereILike('internalNumber', `%${search}%`)
          .orWhereILike('supplierInvoiceNumber', `%${search}%`)
          .orWhereHas('supplier', (supplier) => supplier.whereILike('name', `%${search}%`))
      })
    }

    return response.ok(await query)
  }

  async purchaseDetails({ params, bouncer, response }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('manageMarkingCode')

    const purchase = await SupplierPurchase.find(params.id)
    if (!purchase) {
      throw new MarkingCodeError('Pembelian tidak ditemukan', 404)
    }

    const details = await PurchaseDetail.query()
      .where('supplierPurchaseId', purchase.id)
      .whereNotNull('supplierId')
      .preload('product', (product) => product.preload('unit'))
      .preload('supplier')
      .orderBy('purchaseDetailNumber', 'asc')

    return response.ok(details)
  }

  async store({ request, auth, bouncer, response }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('manageMarkingCode')
    const payload = await request.validateUsing(createMarkingCodeValidator)
    const markingCode = await MarkingCodeService.create(auth.user!, payload)
    return response.created(markingCode)
  }

  async download({ params, bouncer, response }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('manageMarkingCode')

    const markingCode = await MarkingCodeService.loadForDownload(params.id)
    markingCode.downloadCount = Number(markingCode.downloadCount ?? 0) + 1
    const qrDataUrl = await QRCode.toDataURL(markingCode.code, { margin: 1, width: 260 })
    const buffer = await PdfService.render(
      'pdf/marking_code',
      {
        title: 'Marking Code',
        markingCode,
        qrDataUrl,
      },
      { displayHeaderFooter: false }
    )
    await MarkingCodeService.markDownloaded(markingCode.id)

    response.header('Content-Type', 'application/pdf')
    response.header(
      'Content-Disposition',
      `attachment; filename=marking_code_${markingCode.code.replace(/[\\/]/g, '-')}.pdf`
    )

    return response.send(buffer)
  }

  async destroy({ params, auth, bouncer, response }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('manageMarkingCode')
    await MarkingCodeService.destroy(auth.user!, params.id)
    return response.noContent()
  }
}
