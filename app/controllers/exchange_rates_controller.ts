import type { HttpContext } from '@adonisjs/core/http'
import ExchangeRateService, { ExchangeRateError } from '#services/exchange_rate_service'

export default class ExchangeRatesController {
  async show({ request, response }: HttpContext) {
    try {
      const result = await ExchangeRateService.getRate(
        request.input('from', 'USD'),
        request.input('to', 'IDR')
      )
      return response.ok(result)
    } catch (error) {
      if (error instanceof ExchangeRateError) {
        return response.status(error.status).send({ error: error.message })
      }
      throw error
    }
  }
}
