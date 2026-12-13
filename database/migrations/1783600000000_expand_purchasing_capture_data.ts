import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Adds the capture fields introduced by the legacy purchasing application.
 *
 * Every column uses `IF NOT EXISTS` so the migration can be applied to a clone
 * that already has part of the capture schema. `down` is intentionally empty:
 * these columns belong to shared capture data and must not be dropped by an
 * automatic rollback.
 */
export default class extends BaseSchema {
  async up() {
    if (!(await this.schema.hasTable('purchasing_capture_visits'))) return

    await this.schema.raw(`
      alter table purchasing_capture_visits
        add column if not exists supplier_id uuid references suppliers(id) on delete set null,
        add column if not exists purchase_batch_id uuid references purchase_batches(id) on delete set null,
        add column if not exists batch_number varchar(120),
        add column if not exists supplier_invoice_number varchar(120),
        add column if not exists invoice_date date,
        add column if not exists currency varchar(8),
        add column if not exists exchange_rate numeric(15,4),
        add column if not exists pic_name varchar(150),
        add column if not exists region varchar(120),
        add column if not exists warehouse_id uuid references warehouses(id) on delete set null,
        add column if not exists warehouse_name varchar(150),
        add column if not exists division_id uuid references divisions(id) on delete set null,
        add column if not exists division_name varchar(150),
        add column if not exists supplier_address varchar(500),
        add column if not exists supplier_contact varchar(150),
        add column if not exists supplier_phone varchar(60),
        add column if not exists supplier_city varchar(120)
    `)

    await this.schema.raw(`
      alter table purchasing_capture_items
        add column if not exists trade_name varchar(250),
        add column if not exists description text,
        add column if not exists type_id uuid references product_types(id) on delete set null,
        add column if not exists type_name varchar(150),
        add column if not exists unit varchar(32),
        add column if not exists variant_group varchar(250),
        add column if not exists variant_label varchar(120),
        add column if not exists variant_code varchar(120),
        add column if not exists length_mm numeric(12,3),
        add column if not exists width_mm numeric(12,3),
        add column if not exists height_mm numeric(12,3),
        add column if not exists diameter_mm numeric(12,3),
        add column if not exists currency varchar(8),
        add column if not exists discount numeric(18,2),
        add column if not exists mould_price numeric(18,2),
        add column if not exists mould_qty integer,
        add column if not exists shipping_cost numeric(18,2),
        add column if not exists forwarder varchar(150),
        add column if not exists reorder_code varchar(120),
        add column if not exists verification_status varchar(32),
        add column if not exists design_link text
    `)

    await this.schema.raw(`
      alter table purchasing_capture_measurements
        add column if not exists method varchar(32) not null default 'reference'
    `)

    await this.schema.raw(`
      create index if not exists purchasing_capture_visits_supplier_id_index
        on purchasing_capture_visits (supplier_id);
      create index if not exists purchasing_capture_visits_purchase_batch_id_index
        on purchasing_capture_visits (purchase_batch_id);
      create index if not exists purchasing_capture_items_variant_group_index
        on purchasing_capture_items (variant_group);
      create index if not exists purchasing_capture_items_type_id_index
        on purchasing_capture_items (type_id);
    `)
  }

  async down() {
    // Shared capture data: rolling this migration back must not drop columns
    // that may already contain field data.
  }
}
