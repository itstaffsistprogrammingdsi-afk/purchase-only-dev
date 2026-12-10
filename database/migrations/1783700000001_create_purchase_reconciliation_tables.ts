import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected runsTable = 'purchase_reconciliation_runs'
  protected exceptionsTable = 'purchase_reconciliation_exceptions'

  async up() {
    this.schema.createTable(this.runsTable, (table) => {
      table.uuid('id').primary().defaultTo(this.raw('uuid_generate_v4()'))
      table.date('run_date').notNullable()
      table.timestamp('cutoff_at', { useTz: true }).notNullable()
      table.uuid('started_by').nullable().references('id').inTable('users').onDelete('SET NULL')
      table.timestamp('started_at', { useTz: true }).notNullable().defaultTo(this.now())
      table.timestamp('completed_at', { useTz: true }).nullable()
      table.string('status', 20).notNullable().defaultTo('running')
      table.jsonb('summary').nullable()

      table.timestamp('created_at', { useTz: true }).defaultTo(this.now())
      table.timestamp('updated_at', { useTz: true }).defaultTo(this.now())

      table.index(['run_date'])
      table.index(['status'])
    })

    this.schema.raw(`
      ALTER TABLE ${this.runsTable}
      ADD CONSTRAINT ${this.runsTable}_status_check
      CHECK (status IN ('running', 'completed', 'failed'))
    `)

    this.schema.createTable(this.exceptionsTable, (table) => {
      table.uuid('id').primary().defaultTo(this.raw('uuid_generate_v4()'))
      table
        .uuid('run_id')
        .notNullable()
        .references('id')
        .inTable(this.runsTable)
        .onDelete('CASCADE')
      table
        .uuid('purchase_detail_id')
        .notNullable()
        .references('id')
        .inTable('purchase_details')
        .onDelete('CASCADE')

      table.string('exception_type', 30).notNullable()
      table.decimal('ordered_qty', 14, 4).notNullable().defaultTo(0)
      table.decimal('received_qty', 14, 4).notNullable().defaultTo(0)
      table.decimal('stored_qty', 14, 4).notNullable().defaultTo(0)
      table.decimal('variance_qty', 14, 4).notNullable().defaultTo(0)

      table.string('status', 20).notNullable().defaultTo('open')
      table.uuid('owner_user_id').nullable().references('id').inTable('users').onDelete('SET NULL')
      table
        .uuid('acknowledged_by')
        .nullable()
        .references('id')
        .inTable('users')
        .onDelete('SET NULL')
      table.timestamp('acknowledged_at', { useTz: true }).nullable()
      table.uuid('resolved_by').nullable().references('id').inTable('users').onDelete('SET NULL')
      table.timestamp('resolved_at', { useTz: true }).nullable()
      table.text('resolution_notes').nullable()

      table.timestamp('created_at', { useTz: true }).defaultTo(this.now())
      table.timestamp('updated_at', { useTz: true }).defaultTo(this.now())

      table.index(['run_id'])
      table.index(['purchase_detail_id'])
      table.index(['status'])
      table.index(['exception_type'])
    })

    this.schema.raw(`
      ALTER TABLE ${this.exceptionsTable}
      ADD CONSTRAINT ${this.exceptionsTable}_exception_type_check
      CHECK (exception_type IN (
        'over_receipt',
        'under_receipt',
        'storage_gap',
        'duplicate_candidate',
        'missing_bridge',
        'missing_master',
        'total_mismatch',
        'orphan_reference'
      ))
    `)

    this.schema.raw(`
      ALTER TABLE ${this.exceptionsTable}
      ADD CONSTRAINT ${this.exceptionsTable}_status_check
      CHECK (status IN ('open', 'acknowledged', 'resolved', 'false_positive'))
    `)

    // A rerun must update the same unresolved exception instead of inserting a duplicate.
    this.schema.raw(`
      CREATE UNIQUE INDEX ${this.exceptionsTable}_unresolved_unique
      ON ${this.exceptionsTable} (purchase_detail_id, exception_type)
      WHERE status IN ('open', 'acknowledged')
    `)
  }

  async down() {
    this.schema.dropTable(this.exceptionsTable)
    this.schema.dropTable(this.runsTable)
  }
}
