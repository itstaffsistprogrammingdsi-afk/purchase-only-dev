import { BasePolicy } from '@adonisjs/bouncer'
import type { AuthorizerResponse } from '@adonisjs/bouncer/types'
import type User from '#models/user'
import { UserRole } from '#types/enums'

export default class PurchasePolicy extends BasePolicy {
  private canManage(user: User): boolean {
    return [UserRole.superadmin, UserRole.procurement].includes(user.role as UserRole)
  }

  view(user: User): AuthorizerResponse {
    return this.canManage(user)
  }

  /**
   * Warehouse roles need read access to purchase batches/detail to record
   * deferred warehouse measurements. Write actions stay limited to managers.
   */
  viewPurchaseDetail(user: User): AuthorizerResponse {
    return [
      UserRole.superadmin,
      UserRole.procurement,
      UserRole.main_warehouse_staff,
      UserRole.main_warehouse_supervisor,
      UserRole.branch_warehouse_staff,
    ].includes(user.role as UserRole)
  }

  create(user: User): AuthorizerResponse {
    return this.canManage(user)
  }

  edit(user: User): AuthorizerResponse {
    return this.canManage(user)
  }

  delete(user: User): AuthorizerResponse {
    return this.canManage(user)
  }

  finalize(user: User): AuthorizerResponse {
    return this.canManage(user)
  }

  manageFieldPurchase(user: User): AuthorizerResponse {
    return this.canManage(user)
  }

  viewFieldPurchase(user: User): AuthorizerResponse {
    return [UserRole.superadmin, UserRole.procurement, UserRole.main_warehouse_supervisor].includes(
      user.role as UserRole
    )
  }

  measureWarehouse(user: User): AuthorizerResponse {
    return [
      UserRole.superadmin,
      UserRole.procurement,
      UserRole.main_warehouse_staff,
      UserRole.main_warehouse_supervisor,
      UserRole.branch_warehouse_staff,
    ].includes(user.role as UserRole)
  }

  manageMarkingCode(user: User): AuthorizerResponse {
    return this.canManage(user)
  }

  manageTracking(user: User): AuthorizerResponse {
    return this.canManage(user)
  }
}
