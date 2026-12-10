import { DateTime } from 'luxon'
import { column } from '@adonisjs/lucid/orm'
import ReadOnlyModel from '#models/read_only_model'

export default class Supplier extends ReadOnlyModel {
  @column({ isPrimary: true })
  declare id: string

  @column()
  declare code: string | null

  @column()
  declare name: string

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
