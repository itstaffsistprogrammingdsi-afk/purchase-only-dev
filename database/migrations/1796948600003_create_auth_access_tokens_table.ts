import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Tabel token untuk aplikasi lapangan (APK). Web tetap memakai sesi cookie;
 * perangkat native memakai bearer token karena origin-nya berbeda.
 */
export default class extends BaseSchema {
  protected tableName = 'auth_access_tokens'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id')
      table.uuid('tokenable_id').notNullable()
      table.string('type').notNullable()
      table.string('name').nullable()
      table.string('hash', 80).notNullable()
      table.text('abilities').notNullable()
      table.timestamp('created_at', { useTz: true }).nullable()
      table.timestamp('updated_at', { useTz: true }).nullable()
      table.timestamp('last_used_at', { useTz: true }).nullable()
      table.timestamp('expires_at', { useTz: true }).nullable()

      table.index(['hash'], 'auth_access_tokens_hash_index')
      table.index(['tokenable_id', 'type'], 'auth_access_tokens_tokenable_index')
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
