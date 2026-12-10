import { DateTime } from 'luxon'
import { BaseModel, column } from '@adonisjs/lucid/orm'

/**
 * Product units are maintained directly in the Purchase App together with
 * divisions and product types; other shared master tables stay read-only and
 * go through Master Data Requests.
 */
export default class Unit extends BaseModel {
  public static table = 'product_units'

  @column({ isPrimary: true })
  declare id: string

  @column()
  declare name: string

  @column()
  declare description: string | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
