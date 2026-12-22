import { DateTime } from 'luxon'
import { column, belongsTo, hasMany } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations'
import ReadOnlyModel from '#models/read_only_model'
import Unit from '#models/unit'
import ProductVariant from '#models/product_variant'

export default class Product extends ReadOnlyModel {
  @column({ isPrimary: true })
  declare id: string

  @column()
  declare code: string

  @column()
  declare name: string

  @column()
  declare categoryId: string | null

  @column()
  declare typeId: string | null

  @column()
  declare unitId: string | null

  @column()
  declare cbmPerUnit: string | null

  @column()
  declare basePrice: string | null

  @column()
  declare shape: string | null

  @column()
  declare diameterCm: string | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @belongsTo(() => Unit, { foreignKey: 'unitId' })
  declare unit: BelongsTo<typeof Unit>

  @hasMany(() => ProductVariant, { foreignKey: 'productId' })
  declare variants: HasMany<typeof ProductVariant>
}
