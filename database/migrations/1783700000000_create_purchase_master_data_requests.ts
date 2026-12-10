import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'purchase_master_data_requests'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.uuid('id').primary().defaultTo(this.raw('uuid_generate_v4()'))

      table.string('request_type', 20).notNullable()
      table.uuid('requested_by').nullable().references('id').inTable('users').onDelete('SET NULL')
      table.jsonb('payload').notNullable()
      table.string('status', 20).notNullable().defaultTo('submitted')
      table.uuid('resolved_master_id').nullable()
      table.uuid('reviewed_by').nullable().references('id').inTable('users').onDelete('SET NULL')
      table.timestamp('reviewed_at', { useTz: true }).nullable()
      table.text('notes').nullable()

      table.timestamp('created_at', { useTz: true }).defaultTo(this.now())
      table.timestamp('updated_at', { useTz: true }).defaultTo(this.now())

      table.index(['status'])
      table.index(['request_type'])
      table.index(['requested_by'])
    })

    this.schema.raw(`
      ALTER TABLE ${this.tableName}
      ADD CONSTRAINT ${this.tableName}_request_type_check
      CHECK (request_type IN ('product', 'supplier'))
    `)

    this.schema.raw(`
      ALTER TABLE ${this.tableName}
      ADD CONSTRAINT ${this.tableName}_status_check
      CHECK (status IN ('submitted', 'approved', 'rejected', 'fulfilled'))
    `)
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
