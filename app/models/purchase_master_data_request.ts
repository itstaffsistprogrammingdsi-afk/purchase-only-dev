import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import User from '#models/user'
import { MasterDataRequestStatus, MasterDataRequestType } from '#types/enums'

export default class PurchaseMasterDataRequest extends BaseModel {
  @column({ isPrimary: true })
  declare id: string

  @column()
  declare requestType: MasterDataRequestType

  @column()
  declare requestedBy: string | null

  @column()
  declare payload: Record<string, unknown>

  @column()
  declare status: MasterDataRequestStatus

  @column()
  declare source: string

  @column()
  declare sourceEntityId: string | null

  @column()
  declare resolvedMasterId: string | null

  @column()
  declare reviewedBy: string | null

  @column.dateTime()
  declare reviewedAt: DateTime | null

  @column()
  declare notes: string | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @belongsTo(() => User, { foreignKey: 'requestedBy' })
  declare requester: BelongsTo<typeof User>

  @belongsTo(() => User, { foreignKey: 'reviewedBy' })
  declare reviewer: BelongsTo<typeof User>
}
