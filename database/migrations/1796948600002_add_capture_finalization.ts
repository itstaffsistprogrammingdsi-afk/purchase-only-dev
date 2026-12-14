import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Finalization link between a field-capture visit and the canonical supplier
 * purchase. Also stores the product-request mapping used by the review queue.
 */
export default class extends BaseSchema {
  async up() {
    if (!(await this.schema.hasTable('purchasing_capture_visits'))) return

    if (!(await this.schema.hasTable('purchase_capture_links'))) {
      this.schema.createTable('purchase_capture_links', (table) => {
        table.uuid('id').primary().defaultTo(this.raw('uuid_generate_v4()'))
        table
          .uuid('visit_id')
          .notNullable()
          .unique()
          .references('id')
          .inTable('purchasing_capture_visits')
          .onDelete('CASCADE')
        table.uuid('client_mutation_id').notNullable().unique()
        table.uuid('device_id').nullable()
        table.string('status', 24).notNullable().defaultTo('pending')
        table
          .uuid('supplier_purchase_id')
          .nullable()
          .references('id')
          .inTable('supplier_purchases')
          .onDelete('SET NULL')
        table
          .uuid('purchase_batch_id')
          .nullable()
          .references('id')
          .inTable('purchase_batches')
          .onDelete('SET NULL')
        table
          .uuid('supplier_id')
          .nullable()
          .references('id')
          .inTable('suppliers')
          .onDelete('SET NULL')
        table.timestamp('field_finalized_at', { useTz: true }).nullable()
        table.timestamp('finalized_at', { useTz: true }).nullable()
        table.integer('attempts').notNullable().defaultTo(0)
        table.text('last_error').nullable()
        table.jsonb('response').nullable()
        table.timestamps(true, true)
        table.index(['status', 'updated_at'])
      })

      this.schema.raw(`
        ALTER TABLE purchase_capture_links
        ADD CONSTRAINT purchase_capture_links_status_check
        CHECK (status IN ('pending', 'pending_review', 'finalized', 'conflict', 'failed'))
      `)
    }

    await this.schema.raw(`
      alter table purchasing_capture_items
        add column if not exists master_data_request_id uuid
          references purchase_master_data_requests(id) on delete set null,
        add column if not exists purchase_detail_id uuid
          references purchase_details(id) on delete set null
    `)

    await this.schema.raw(`
      alter table purchase_master_data_requests
        add column if not exists source varchar(32) not null default 'manual',
        add column if not exists source_entity_id uuid
    `)

    await this.schema.raw(`
      create unique index if not exists purchase_master_data_requests_field_source_unique
        on purchase_master_data_requests (source, source_entity_id)
        where source = 'offline_capture' and source_entity_id is not null
    `)
  }

  async down() {
    // Keep capture finalization data on rollback; these tables link shared
    // purchasing records and may contain field evidence.
  }
}
