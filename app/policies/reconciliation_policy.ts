import { BasePolicy } from '@adonisjs/bouncer'
import type { AuthorizerResponse } from '@adonisjs/bouncer/types'
import type User from '#models/user'
import { UserRole } from '#types/enums'

export default class ReconciliationPolicy extends BasePolicy {
  view(user: User): AuthorizerResponse {
    return [
      UserRole.superadmin,
      UserRole.procurement,
      UserRole.main_warehouse_supervisor,
      UserRole.cogs_staff,
    ].includes(user.role as UserRole)
  }

  run(user: User): AuthorizerResponse {
    return [UserRole.superadmin, UserRole.procurement].includes(user.role as UserRole)
  }

  acknowledge(user: User): AuthorizerResponse {
    return [UserRole.superadmin, UserRole.procurement, UserRole.main_warehouse_supervisor].includes(
      user.role as UserRole
    )
  }
}
