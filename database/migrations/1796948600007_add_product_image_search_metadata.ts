import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    if (!(await this.schema.hasTable('images'))) return

    await this.schema.raw(`
      alter table images
        add column if not exists content_sha256 varchar(64),
        add column if not exists perceptual_hash varchar(64),
        add column if not exists embedding jsonb,
        add column if not exists embedding_provider varchar(120)
    `)
    await this.schema.raw(`
      create index if not exists images_product_content_sha256_index
        on images (owner_type, content_sha256)
        where owner_type = 'product'
    `)
    await this.schema.raw(`
      create index if not exists images_product_perceptual_hash_index
        on images (owner_type, perceptual_hash)
        where owner_type = 'product'
    `)
  }

  async down() {
    // Search metadata is additive and must remain available for older clients.
  }
}
