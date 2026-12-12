import { DateTime } from 'luxon'
import { column } from '@adonisjs/lucid/orm'
import ReadOnlyModel from '#models/read_only_model'

export default class Location extends ReadOnlyModel {
  static table = 'locations'

  @column({ isPrimary: true })
  declare id: string

  @column()
  declare type: 'import_movement' | 'local_movement' | 'warehouse'

  @column()
  declare name: string

  @column()
  declare address: string | null

  @column()
  declare sortOrder: number | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
