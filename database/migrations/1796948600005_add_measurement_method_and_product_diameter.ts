import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Dukungan mode ukur manual + foto dokumentasi tanpa kartu, serta bentuk dan
 * diameter produk master hasil pengajuan lapangan. Semua perubahan aditif dan
 * menjaga data capture yang sudah berjalan.
 */
export default class extends BaseSchema {
  async up() {
    if (await this.schema.hasTable('products')) {
      await this.schema.raw(`
        alter table products
          add column if not exists diameter_cm numeric(10,2) default 0
      `)
    }

    if (await this.schema.hasTable('purchasing_capture_items')) {
      await this.schema.raw(`
        alter table purchasing_capture_items
          add column if not exists shape varchar(16),
          add column if not exists measure_method varchar(16) not null default 'photo'
      `)
      await this.schema.raw(`
        do $$
        begin
          if not exists (
            select 1
            from pg_constraint
            where conrelid = 'purchasing_capture_items'::regclass
              and conname = 'purchasing_capture_items_measure_method_check'
          ) then
            alter table purchasing_capture_items
              add constraint purchasing_capture_items_measure_method_check
              check (measure_method in ('photo', 'manual'));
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
            execute format(
              'alter table purchasing_capture_photos drop constraint %I',
              constraint_row.conname
            );
          end loop;

          alter table purchasing_capture_photos
            add constraint purchasing_capture_photos_side_check
            check (
              side in (
                'front',
                'back',
                'left',
                'right',
                'top',
                'bottom',
                'documentation'
              )
            );
        end $$;
      `)
    }
  }

  async down() {
    // Kolom dan constraint menyimpan data lapangan; rollback otomatis tidak
    // boleh menghapus data yang mungkin sudah tersinkron.
  }
}
