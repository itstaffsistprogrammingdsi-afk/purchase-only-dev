import type { HttpContext } from '@adonisjs/core/http'
import MasterDataRequestPolicy from '#policies/master_data_request_policy'
import MasterDataRequestService from '#services/master_data_request_service'
import PurchaseMasterDataRequest from '#models/purchase_master_data_request'
import {
  approveMasterDataRequestValidator,
  createMasterDataRequestValidator,
  fulfillMasterDataRequestValidator,
  rejectMasterDataRequestValidator,
} from '#validators/master_data_request'
import { UserRole } from '#types/enums'

export default class MasterDataRequestsController {
  async index({ bouncer, response, auth }: HttpContext) {
    await bouncer.with(MasterDataRequestPolicy).authorize('view')
    const requests = await MasterDataRequestService.list(auth.user!)
    return response.ok(requests)
  }

  async store({ request, bouncer, response, auth }: HttpContext) {
    await bouncer.with(MasterDataRequestPolicy).authorize('create')
    const payload = await request.validateUsing(createMasterDataRequestValidator)
    const created = await MasterDataRequestService.create(auth.user!, payload)
    return response.created(created)
  }

  async show({ params, bouncer, response, auth }: HttpContext) {
    await bouncer.with(MasterDataRequestPolicy).authorize('view')
    const found = await PurchaseMasterDataRequest.query()
      .where('id', params.id)
      .preload('requester')
      .firstOrFail()

    if (
      auth.user!.role === UserRole.branch_warehouse_staff &&
      found.requestedBy !== auth.user!.id
    ) {
      return response.forbidden()
    }

    return response.ok(found)
  }

  async approve({ params, bouncer, response, auth, request }: HttpContext) {
    await bouncer.with(MasterDataRequestPolicy).authorize('review')
    const payload = await request.validateUsing(approveMasterDataRequestValidator)
    const updated = await MasterDataRequestService.approve(auth.user!, params.id, payload.notes)
    return response.ok(updated)
  }

  async reject({ params, bouncer, response, auth, request }: HttpContext) {
    await bouncer.with(MasterDataRequestPolicy).authorize('review')
    const payload = await request.validateUsing(rejectMasterDataRequestValidator)
    const updated = await MasterDataRequestService.reject(auth.user!, params.id, payload.notes)
    return response.ok(updated)
  }

  async fulfill({ params, bouncer, response, auth, request }: HttpContext) {
    await bouncer.with(MasterDataRequestPolicy).authorize('review')
    const payload = await request.validateUsing(fulfillMasterDataRequestValidator)
    const updated = await MasterDataRequestService.fulfill(
      auth.user!,
      params.id,
      payload.resolvedMasterId,
      payload.notes
    )
    return response.ok(updated)
  }
}
