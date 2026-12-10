import { DateTime } from 'luxon'
import { BaseModel, column } from '@adonisjs/lucid/orm'

/**
 * Warehouses are maintained directly in the Purchase App so purchase requests
 * and destinations always have a complete list. Operational stock rows in the
 * shared WMS schema still reference this table.
 */
export default class Warehouse extends BaseModel {
  @column({ isPrimary: true })
  declare id: string

  @column()
  declare name: string

  @column()
  declare code: string

  @column()
  declare type: string

  @column()
  declare description: string | null

  @column()
  declare location: string | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
