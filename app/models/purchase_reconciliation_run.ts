import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo, hasMany } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations'
import User from '#models/user'
import PurchaseReconciliationException from '#models/purchase_reconciliation_exception'
import { ReconciliationRunStatus } from '#types/enums'

export default class PurchaseReconciliationRun extends BaseModel {
  @column({ isPrimary: true })
  declare id: string

  @column.date()
  declare runDate: DateTime

  @column.dateTime()
  declare cutoffAt: DateTime

  @column()
  declare startedBy: string | null

  @column.dateTime()
  declare startedAt: DateTime

  @column.dateTime()
  declare completedAt: DateTime | null

  @column()
  declare status: ReconciliationRunStatus

  @column()
  declare summary: Record<string, unknown> | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @belongsTo(() => User, { foreignKey: 'startedBy' })
  declare starter: BelongsTo<typeof User>

  @hasMany(() => PurchaseReconciliationException, { foreignKey: 'runId' })
  declare exceptions: HasMany<typeof PurchaseReconciliationException>
}
