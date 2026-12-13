import type { HttpContext } from '@adonisjs/core/http'
import SupplierPolicy from '#policies/supplier_policy'
import SupplierService from '#services/supplier_service'
import { createSupplierValidator } from '#validators/supplier'

export default class SuppliersController {
  async store({ request, bouncer, response, auth }: HttpContext) {
    await bouncer.with(SupplierPolicy).authorize('create')
    const payload = await request.validateUsing(createSupplierValidator)
    const supplier = await SupplierService.create(auth.user!, payload)
    return response.created(supplier)
  }
}
