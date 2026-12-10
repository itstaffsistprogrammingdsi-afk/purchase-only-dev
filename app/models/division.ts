import { DateTime } from 'luxon'
import { column } from '@adonisjs/lucid/orm'
import ReadOnlyModel from '#models/read_only_model'

export default class Division extends ReadOnlyModel {
  @column({ isPrimary: true })
  declare id: string

  @column()
  declare name: string

  @column()
  declare code: string | null

  @column()
  declare description: string | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
