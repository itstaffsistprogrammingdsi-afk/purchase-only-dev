import { DateTime } from 'luxon'
import { BaseModel, column } from '@adonisjs/lucid/orm'
import { ImageOwnerType } from '#types/enums'

export default class Image extends BaseModel {
  static table = 'images'

  @column({ isPrimary: true })
  declare id: string

  @column()
  declare ownerType: ImageOwnerType

  @column()
  declare ownerId: string

  @column()
  declare path: string

  @column()
  declare sortOrder: number | null

  @column()
  declare isPrimary: boolean | null

  @column()
  declare role: 'front' | 'side' | 'other'

  @column()
  declare photoType: string | null

  @column({ columnName: 'content_sha256' })
  declare contentSha256: string | null

  @column()
  declare perceptualHash: string | null

  @column()
  declare embedding: number[] | null

  @column()
  declare embeddingProvider: string | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime
}
