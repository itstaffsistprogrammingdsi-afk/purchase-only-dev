import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * The legacy capture UI allowed more than one photo per side. Drop the original
 * unique constraint if it is still present, but keep an ordinary index for the
 * common `(item_id, side)` lookup. The DO block looks the constraint up by
 * columns so it also works when the constraint was created with another name.
 */
export default class extends BaseSchema {
  async up() {
    if (!(await this.schema.hasTable('purchasing_capture_photos'))) return

    await this.schema.raw(`
      DO $$
      DECLARE
        constraint_name text;
      BEGIN
        SELECT conname
        INTO constraint_name
        FROM pg_constraint
        WHERE conrelid = 'purchasing_capture_photos'::regclass
          AND contype = 'u'
          AND conkey = ARRAY[
            (SELECT attnum FROM pg_attribute
              WHERE attrelid = 'purchasing_capture_photos'::regclass AND attname = 'item_id'),
            (SELECT attnum FROM pg_attribute
              WHERE attrelid = 'purchasing_capture_photos'::regclass AND attname = 'side')
          ]::smallint[]
        LIMIT 1;

        IF constraint_name IS NOT NULL THEN
          EXECUTE format(
            'ALTER TABLE purchasing_capture_photos DROP CONSTRAINT %I',
            constraint_name
          );
        END IF;
      END
      $$;
    `)

    await this.schema.raw(`
      create index if not exists purchasing_capture_photos_item_id_side_index
        on purchasing_capture_photos (item_id, side)
    `)
  }

  async down() {
    // Re-adding the unique constraint could fail on existing duplicate photos.
    // Treat the index change as forward-only for shared capture data.
  }
}
