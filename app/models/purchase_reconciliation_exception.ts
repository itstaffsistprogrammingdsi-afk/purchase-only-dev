import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import PurchaseReconciliationRun from '#models/purchase_reconciliation_run'
import PurchaseDetail from '#models/purchase_detail'
import User from '#models/user'
import { ReconciliationExceptionStatus, ReconciliationExceptionType } from '#types/enums'

export default class PurchaseReconciliationException extends BaseModel {
  @column({ isPrimary: true })
  declare id: string

  @column()
  declare runId: string

  @column()
  declare purchaseDetailId: string

  @column()
  declare exceptionType: ReconciliationExceptionType

  @column()
  declare orderedQty: string

  @column()
  declare receivedQty: string

  @column()
  declare storedQty: string

  @column()
  declare varianceQty: string

  @column()
  declare status: ReconciliationExceptionStatus

  @column()
  declare ownerUserId: string | null

  @column()
  declare acknowledgedBy: string | null

  @column.dateTime()
  declare acknowledgedAt: DateTime | null

  @column()
  declare resolvedBy: string | null

  @column.dateTime()
  declare resolvedAt: DateTime | null

  @column()
  declare resolutionNotes: string | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @belongsTo(() => PurchaseReconciliationRun, { foreignKey: 'runId' })
  declare run: BelongsTo<typeof PurchaseReconciliationRun>

  @belongsTo(() => PurchaseDetail, { foreignKey: 'purchaseDetailId' })
  declare purchaseDetail: BelongsTo<typeof PurchaseDetail>

  @belongsTo(() => User, { foreignKey: 'ownerUserId' })
  declare owner: BelongsTo<typeof User>
}
