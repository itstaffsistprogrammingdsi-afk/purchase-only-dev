import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Adds the additive fields needed by the direct-purchase, SKU/variant, and
 * deferred warehouse-measurement flows. Existing capture and transaction rows
 * remain valid with nullable variant references and pending measurements.
 */
export default class extends BaseSchema {
  async up() {
    if (await this.schema.hasTable('purchase_request_items')) {
      await this.schema.raw(`
        alter table purchase_request_items
          add column if not exists variant_id uuid
      `)
      await this.schema.raw(`
        do $$
        begin
          if not exists (
            select 1 from pg_constraint
            where conrelid = 'purchase_request_items'::regclass
              and conname = 'purchase_request_items_variant_id_foreign'
          ) then
            alter table purchase_request_items
              add constraint purchase_request_items_variant_id_foreign
              foreign key (variant_id) references product_variants(id) on delete set null;
          end if;
        end $$;
      `)
      await this.schema.raw(`
        create index if not exists purchase_request_items_variant_id_index
          on purchase_request_items (variant_id)
      `)
    }

    if (await this.schema.hasTable('supplier_purchase_items')) {
      await this.schema.raw(`
        alter table supplier_purchase_items
          add column if not exists variant_id uuid,
          add column if not exists variant_name varchar(120),
          add column if not exists variant_code varchar(120)
      `)
      await this.schema.raw(`
        do $$
        begin
          if not exists (
            select 1 from pg_constraint
            where conrelid = 'supplier_purchase_items'::regclass
              and conname = 'supplier_purchase_items_variant_id_foreign'
          ) then
            alter table supplier_purchase_items
              add constraint supplier_purchase_items_variant_id_foreign
              foreign key (variant_id) references product_variants(id) on delete set null;
          end if;
        end $$;
      `)
      await this.schema.raw(`
        create index if not exists supplier_purchase_items_variant_id_index
          on supplier_purchase_items (variant_id)
      `)
    }

    if (await this.schema.hasTable('purchase_details')) {
      await this.schema.raw(`
        alter table purchase_details
          add column if not exists variant_id uuid,
          add column if not exists variant_name varchar(120),
          add column if not exists variant_code varchar(120),
          add column if not exists measurement_status varchar(16) not null default 'pending'
      `)
      await this.schema.raw(`
        do $$
        begin
          if not exists (
            select 1 from pg_constraint
            where conrelid = 'purchase_details'::regclass
              and conname = 'purchase_details_variant_id_foreign'
          ) then
            alter table purchase_details
              add constraint purchase_details_variant_id_foreign
              foreign key (variant_id) references product_variants(id) on delete set null;
          end if;
          if not exists (
            select 1 from pg_constraint
            where conrelid = 'purchase_details'::regclass
              and conname = 'purchase_details_measurement_status_check'
          ) then
            alter table purchase_details
              add constraint purchase_details_measurement_status_check
              check (measurement_status in ('pending', 'completed', 'not_required'));
          end if;
        end $$;
      `)
      await this.schema.raw(`
        create index if not exists purchase_details_variant_id_index
          on purchase_details (variant_id)
      `)
    }

    if (await this.schema.hasTable('purchasing_capture_items')) {
      await this.schema.raw(`
        alter table purchasing_capture_items
          add column if not exists measurement_status varchar(16) not null default 'pending'
      `)
      await this.schema.raw(`
        do $$
        begin
          if not exists (
            select 1 from pg_constraint
            where conrelid = 'purchasing_capture_items'::regclass
              and conname = 'purchasing_capture_items_measurement_status_check'
          ) then
            alter table purchasing_capture_items
              add constraint purchasing_capture_items_measurement_status_check
              check (measurement_status in ('pending', 'completed', 'not_required'));
          end if;
        end $$;
      `)
    }

    if (await this.schema.hasTable('purchasing_capture_photos')) {
      await this.schema.raw(`
        do $$
        declare
          constraint_row record;
        begin
          for constraint_row in
            select conname
            from pg_constraint
            where conrelid = 'purchasing_capture_photos'::regclass
              and contype = 'c'
              and pg_get_constraintdef(oid) ilike '%side%'
          loop
            execute format('alter table purchasing_capture_photos drop constraint %I', constraint_row.conname);
          end loop;

          alter table purchasing_capture_photos
            add constraint purchasing_capture_photos_side_check
            check (side in (
              'front', 'back', 'left', 'right', 'top', 'bottom',
              'documentation', 'ruler'
            ));
        end $$;
      `)
    }

    if (!(await this.schema.hasTable('purchase_detail_measurements'))) {
      await this.schema.createTable('purchase_detail_measurements', (table) => {
        table.uuid('id').primary().defaultTo(this.raw('uuid_generate_v4()'))
        table
          .uuid('purchase_detail_id')
          .notNullable()
          .references('id')
          .inTable('purchase_details')
          .onDelete('CASCADE')
        table.decimal('length_mm', 12, 3)
        table.decimal('width_mm', 12, 3)
        table.decimal('height_mm', 12, 3)
        table.decimal('diameter_mm', 12, 3)
        table.decimal('cbm_per_unit', 18, 6)
        table.string('method', 32).notNullable().defaultTo('warehouse')
        table.string('source', 32).notNullable().defaultTo('warehouse')
        table.uuid('measured_by').references('id').inTable('users').onDelete('SET NULL')
        table.timestamp('measured_at', { useTz: true })
        table.text('notes')
        table.timestamps(true, true)
        table.unique(['purchase_detail_id'])
        table.index(['measured_at'])
      })
    }
  }

  async down() {
    // Shared purchase and capture data are forward-compatible by design.
  }
}
