import { BaseModel } from '@adonisjs/lucid/orm'

/**
 * Base class for tables owned by the Warehouse application or by the existing
 * master-data owners. Purchase App must never write these rows, so every
 * persistence entry point throws instead of silently writing.
 */
export default abstract class ReadOnlyModel extends BaseModel {
  async save(): Promise<this> {
    const model = this.constructor as typeof BaseModel
    throw new Error(`Purchase App cannot write to read-only table "${model.table}"`)
  }

  async delete(): Promise<void> {
    const model = this.constructor as typeof BaseModel
    throw new Error(`Purchase App cannot delete from read-only table "${model.table}"`)
  }
}
