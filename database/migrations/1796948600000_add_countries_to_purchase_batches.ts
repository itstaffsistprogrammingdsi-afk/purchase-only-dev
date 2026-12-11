import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * A buying trip can cover more than one country. `country` stays as the
 * compatibility mirror (first visited country) for the shared `purchases`
 * table, while `countries` keeps the full ordered list.
 */
export default class extends BaseSchema {
  protected tableName = 'purchase_batches'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.specificType('countries', 'varchar(3)[]').nullable()
    })

    this.schema.raw(`
      UPDATE ${this.tableName}
      SET countries = ARRAY[country]
      WHERE country IS NOT NULL AND countries IS NULL
    `)
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('countries')
    })
  }
}
