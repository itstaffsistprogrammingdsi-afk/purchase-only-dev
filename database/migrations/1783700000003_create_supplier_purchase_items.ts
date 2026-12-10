import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Draft items for a supplier purchase. They stay out of `purchase_details`
 * until finalization so the warehouse inbound flow never sees a draft line.
 */
export default class extends BaseSchema {
  protected tableName = 'supplier_purchase_items'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.uuid('id').primary().defaultTo(this.raw('uuid_generate_v4()'))
      table
        .uuid('supplier_purchase_id')
        .notNullable()
        .references('id')
        .inTable('supplier_purchases')
        .onDelete('CASCADE')
      table
        .uuid('product_id')
        .notNullable()
        .references('id')
        .inTable('products')
        .onDelete('RESTRICT')
      table.integer('qty').notNullable()
      table.decimal('price_per_unit', 18, 2).notNullable().defaultTo(0)
      table.uuid('target_warehouse_id').nullable().references('id').inTable('warehouses')
      table.uuid('target_division_id').nullable().references('id').inTable('divisions')
      table
        .uuid('purchase_request_item_id')
        .nullable()
        .references('id')
        .inTable('purchase_request_items')
        .onDelete('SET NULL')
      table.text('notes').nullable()
      table.timestamp('created_at', { useTz: true }).defaultTo(this.now())
      table.timestamp('updated_at', { useTz: true }).defaultTo(this.now())

      table.index(['supplier_purchase_id'])
      table.index(['product_id'])
    })

    this.schema.raw(`
      ALTER TABLE ${this.tableName}
      ADD CONSTRAINT ${this.tableName}_qty_check CHECK (qty > 0)
    `)
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
