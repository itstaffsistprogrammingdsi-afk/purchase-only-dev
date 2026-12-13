import { BasePolicy } from '@adonisjs/bouncer'
import type { AuthorizerResponse } from '@adonisjs/bouncer/types'
import type User from '#models/user'
import { UserRole } from '#types/enums'

/**
 * Suppliers are normally owned by the master data application, but purchasing
 * staff may add a new shop directly from the purchase form so an invoice can be
 * recorded immediately.
 */
export default class SupplierPolicy extends BasePolicy {
  create(user: User): AuthorizerResponse {
    return [UserRole.superadmin, UserRole.procurement].includes(user.role as UserRole)
  }
}
