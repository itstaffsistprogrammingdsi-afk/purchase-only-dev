import app from '@adonisjs/core/services/app'
import { type HttpContext, ExceptionHandler } from '@adonisjs/core/http'
import type { StatusPageRange, StatusPageRenderer } from '@adonisjs/core/types/http'

export default class HttpExceptionHandler extends ExceptionHandler {
  /**
   * In debug mode, the exception handler will display verbose errors
   * with pretty printed stack traces.
   */
  protected debug = !app.inProduction

  /**
   * Status pages are used to display a custom HTML pages for certain error
   * codes. You might want to enable them in production only, but feel
   * free to enable them in development as well.
   */
  protected renderStatusPages = app.inProduction

  /**
   * Status pages is a collection of status code range and a callback
   * to return the HTML contents to send as an HTTP response.
   */
  protected statusPages: Record<StatusPageRange, StatusPageRenderer> = {
    '403': (_, { inertia }) => inertia.render('errors/forbidden', {}),
    '404': (_, { inertia }) => inertia.render('errors/not_found', {}),
    '500..599': (_, { inertia }) => inertia.render('errors/server_error', {}),
  }

  /**
   * The API contract is JSON for every `/api/*` route, including authorization
   * failures. Browser routes keep the Inertia error behaviour.
   */
  async handle(error: unknown, ctx: HttpContext) {
    if (ctx.request.url().startsWith('/api/')) {
      const status = (error as { status?: number }).status ?? 500
      const messages = (error as { messages?: unknown }).messages
      const current = (error as { current?: unknown }).current
      const expose = (error as { expose?: boolean }).expose === true

      if (status >= 500) {
        ctx.logger.error({ err: error, requestId: ctx.request.id() }, 'unexpected api error')
      }

      return ctx.response.status(status).send({
        error: status >= 500 && !expose ? 'Internal server error' : (error as Error).message,
        messages,
        ...(current !== undefined ? { current } : {}),
        requestId: ctx.request.id(),
      })
    }

    const status = (error as { status?: number }).status
    if (status === 403) {
      return ctx.response.status(403).send(await ctx.inertia.render('errors/forbidden', {}))
    }

    return super.handle(error, ctx)
  }

  /**
   * The method is used for reporting errors to the logging service or
   * a third party error monitoring service.
   *
   * @note You should not attempt to send a response from this method.
   */
  async report(error: unknown, ctx: HttpContext) {
    return super.report(error, ctx)
  }
}
