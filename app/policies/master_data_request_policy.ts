import { BasePolicy } from '@adonisjs/bouncer'
import type { AuthorizerResponse } from '@adonisjs/bouncer/types'
import type User from '#models/user'
import { UserRole } from '#types/enums'

export default class MasterDataRequestPolicy extends BasePolicy {
  create(user: User): AuthorizerResponse {
    return Boolean(user.id)
  }

  view(user: User): AuthorizerResponse {
    return [
      UserRole.superadmin,
      UserRole.procurement,
      UserRole.branch_warehouse_staff,
      UserRole.main_warehouse_supervisor,
      UserRole.main_warehouse_staff,
    ].includes(user.role as UserRole)
  }

  review(user: User): AuthorizerResponse {
    return [UserRole.superadmin, UserRole.main_warehouse_supervisor].includes(user.role as UserRole)
  }
}
