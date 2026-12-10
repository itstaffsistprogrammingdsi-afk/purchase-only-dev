import { BasePolicy } from '@adonisjs/bouncer'
import type { AuthorizerResponse } from '@adonisjs/bouncer/types'
import type User from '#models/user'
import { UserRole } from '#types/enums'

/**
 * Shared master tables stay read-only through Master Data Requests. Divisions,
 * product types, units, and warehouses are managed by the Purchase App, so only
 * superadmin may change them directly.
 */
export default class MasterDataPolicy extends BasePolicy {
  view(user: User): AuthorizerResponse {
    return Boolean(user.id)
  }

  create(user: User): AuthorizerResponse {
    return user.role === UserRole.superadmin
  }

  edit(user: User): AuthorizerResponse {
    return user.role === UserRole.superadmin
  }

  delete(user: User): AuthorizerResponse {
    return user.role === UserRole.superadmin
  }
}
