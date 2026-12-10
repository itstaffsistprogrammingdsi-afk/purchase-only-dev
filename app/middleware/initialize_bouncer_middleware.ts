import * as abilities from '#abilities/main'
import { Bouncer } from '@adonisjs/bouncer'
import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'

/**
 * Explicit policy map. Keeping it here avoids depending on generated code and
 * makes it obvious which policies protect this application.
 */
const policies = {
  PurchasePolicy: () => import('#policies/purchase_policy'),
  PurchaseRequestPolicy: () => import('#policies/purchase_request_policy'),
  MasterDataRequestPolicy: () => import('#policies/master_data_request_policy'),
  ReconciliationPolicy: () => import('#policies/reconciliation_policy'),
}

/**
 * Creates the request-scoped Bouncer instance used by controllers to
 * authorize every write against the server-side policy.
 */
export default class InitializeBouncerMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    ctx.bouncer = new Bouncer(
      () => ctx.auth.user || null,
      abilities,
      policies
    ).setContainerResolver(ctx.containerResolver)

    return next()
  }
}

declare module '@adonisjs/core/http' {
  export interface HttpContext {
    bouncer: Bouncer<
      Exclude<HttpContext['auth']['user'], undefined>,
      typeof abilities,
      typeof policies
    >
  }
}
