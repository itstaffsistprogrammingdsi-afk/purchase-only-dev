import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Extra columns required to sync the field-capture PWA into the dormant
 * purchasing_capture_* tables. The legacy tables already existed in shared
 * databases, so every operation is guarded and additive.
 */
export default class extends BaseSchema {
  async up() {
    if (!(await this.schema.hasTable('purchasing_capture_visits'))) return

    await this.schema.raw(`
      alter table purchasing_capture_visits
        add column if not exists device_id uuid,
        add column if not exists app_version varchar(32),
        add column if not exists due_date date,
        add column if not exists purchase_type varchar(16),
        add column if not exists countries varchar(3)[],
        add column if not exists departure_date date,
        add column if not exists target_cbm numeric(18,6)
    `)

    await this.schema.raw(`
      alter table purchasing_capture_items
        add column if not exists product_ref uuid,
        add column if not exists target_warehouse_id uuid references warehouses(id) on delete set null,
        add column if not exists target_division_id uuid references divisions(id) on delete set null
    `)

    await this.schema.raw(`
      create index if not exists purchasing_capture_items_target_warehouse_id_index
        on purchasing_capture_items (target_warehouse_id);
      create index if not exists purchasing_capture_items_target_division_id_index
        on purchasing_capture_items (target_division_id);
    `)
  }

  async down() {
    // Capture data is shared with the legacy application. Keep the additive
    // columns on rollback to avoid dropping unsynced field data.
  }
}
