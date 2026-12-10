import { BasePolicy } from '@adonisjs/bouncer'
import type { AuthorizerResponse } from '@adonisjs/bouncer/types'
import type User from '#models/user'
import { UserRole } from '#types/enums'

/**
 * Mirrors the existing PurchaseRequestPolicy so the shared authorization
 * behaviour does not change during the transition.
 */
export default class PurchaseRequestPolicy extends BasePolicy {
  private canManage(user: User): boolean {
    return [
      UserRole.superadmin,
      UserRole.branch_warehouse_staff,
      UserRole.main_warehouse_supervisor,
    ].includes(user.role as UserRole)
  }

  view(user: User): AuthorizerResponse {
    return [
      UserRole.superadmin,
      UserRole.branch_warehouse_staff,
      UserRole.main_warehouse_supervisor,
      UserRole.main_warehouse_staff,
    ].includes(user.role as UserRole)
  }

  create(user: User): AuthorizerResponse {
    return this.canManage(user)
  }

  edit(user: User): AuthorizerResponse {
    return this.canManage(user)
  }

  approve(user: User): AuthorizerResponse {
    return this.canManage(user)
  }

  fulfillableItems(user: User): AuthorizerResponse {
    return [UserRole.superadmin, UserRole.procurement].includes(user.role as UserRole)
  }
}
