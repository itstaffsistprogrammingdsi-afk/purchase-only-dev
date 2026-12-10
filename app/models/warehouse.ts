import { DateTime } from 'luxon'
import { column } from '@adonisjs/lucid/orm'
import ReadOnlyModel from '#models/read_only_model'

export default class Warehouse extends ReadOnlyModel {
  @column({ isPrimary: true })
  declare id: string

  @column()
  declare name: string

  @column()
  declare code: string

  @column()
  declare type: string

  @column()
  declare location: string | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
