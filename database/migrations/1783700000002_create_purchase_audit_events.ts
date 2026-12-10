import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'purchase_audit_events'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.uuid('id').primary().defaultTo(this.raw('uuid_generate_v4()'))
      table.uuid('actor_user_id').nullable().references('id').inTable('users').onDelete('SET NULL')
      table.string('action', 100).notNullable()
      table.string('resource_type', 50).notNullable()
      table.uuid('resource_id').nullable()
      table.jsonb('old_values').nullable()
      table.jsonb('new_values').nullable()
      table.string('request_id', 100).nullable()
      table.string('ip_address', 45).nullable()

      table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(this.now())

      table.index(['resource_type', 'resource_id'])
      table.index(['action'])
      table.index(['actor_user_id'])
      table.index(['created_at'])
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
