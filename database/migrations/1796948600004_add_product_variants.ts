import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Master varian produk untuk pembelian lapangan. Varian dipakai sebagai
 * referensi opsional; item transaksi tetap menyimpan snapshot nama/kode di
 * kolom variant_* yang sudah ada pada tabel capture.
 *
 * Semua perubahan aditif dan menjaga data capture yang sudah berjalan.
 */
export default class extends BaseSchema {
  async up() {
    if (!(await this.schema.hasTable('product_variants'))) {
      await this.schema.createTable('product_variants', (table) => {
        table.uuid('id').primary()
        table
          .uuid('product_id')
          .notNullable()
          .references('id')
          .inTable('products')
          .onDelete('CASCADE')
        table.string('name', 120).notNullable()
        table.string('code', 120)
        table.timestamps(true, true)
        table.unique(['product_id', 'name'])
        table.index(['product_id'])
      })
    }

    if (await this.schema.hasTable('purchasing_capture_items')) {
      await this.schema.raw(`
        alter table purchasing_capture_items
          add column if not exists variant_id uuid
      `)
      await this.schema.raw(`
        alter table purchasing_capture_items
          drop constraint if exists purchasing_capture_items_variant_id_foreign
      `)
      await this.schema.raw(`
        alter table purchasing_capture_items
          add constraint purchasing_capture_items_variant_id_foreign
          foreign key (variant_id) references product_variants(id) on delete set null
      `)
      await this.schema.raw(`
        create index if not exists purchasing_capture_items_variant_id_index
          on purchasing_capture_items (variant_id)
      `)
    }
  }

  async down() {
    // Kolom dan tabel varian menyimpan data capture; rollback otomatis tidak
    // boleh menghapus data lapangan yang mungkin sudah tersinkron.
  }
}
