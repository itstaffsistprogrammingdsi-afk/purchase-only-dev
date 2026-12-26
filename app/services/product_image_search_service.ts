import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import db from '@adonisjs/lucid/services/db'
import ImageService from '#services/image_service'
import CapturePhotoService from '#services/capture_photo_service'

type EmbeddingProvider = {
  name: string
  embed(content: Buffer): Promise<number[] | null>
}

type ImageCandidate = {
  productId: string
  code: string | null
  name: string
  imageId: string
  path: string
  contentSha256?: string | null
  perceptualHash?: string | null
  embedding?: unknown
  embeddingProvider?: string | null
  source: 'product_image' | 'capture_photo'
}

export type ProductImageMatch = {
  productId: string
  code: string | null
  name: string
  imageUrl: string
  score: number
  matchType: 'exact' | 'near' | 'visual'
  source: ImageCandidate['source']
  imageId: string
}

function matchImageUrl(candidate: ImageCandidate) {
  if (candidate.source === 'product_image') {
    const file = candidate.path.split('/').pop() ?? ''
    return `/uploads/products/${file}`
  }
  return `/api/purchasing/capture/photos/${candidate.imageId}`
}

export default class ProductImageSearchService {
  static async search(content: Buffer, limit = 20) {
    const inputHash = createHash('sha256').update(content).digest('hex')
    const inputFingerprint = ImageService.fingerprint(content)
    const provider = this.provider()
    const inputEmbedding = provider ? await provider.embed(content) : null
    const nearDistance = this.configuredNearDistance()
    const visualThreshold = this.configuredVisualThreshold()

    const [productImages, capturePhotos] = await Promise.all([
      db
        .from('images as i')
        .join('products as p', 'p.id', 'i.owner_id')
        .where('i.owner_type', 'product')
        .select(
          'i.id as image_id',
          'i.path',
          'i.content_sha256',
          'i.perceptual_hash',
          'i.embedding',
          'i.embedding_provider',
          'p.id as product_id',
          'p.code',
          'p.name'
        )
        .limit(5000),
      db
        .from('purchasing_capture_photos as cp')
        .join('purchasing_capture_items as ci', 'ci.id', 'cp.item_id')
        .join('products as p', 'p.id', 'ci.product_id')
        .select(
          'cp.id as image_id',
          'cp.path',
          'cp.sha256 as content_sha256',
          'p.id as product_id',
          'p.code',
          'p.name'
        )
        .whereNotNull('ci.product_id')
        .limit(5000),
    ])

    const candidates: ImageCandidate[] = [
      ...productImages.map((row) => ({
        productId: String(row.product_id),
        code: row.code ? String(row.code) : null,
        name: String(row.name),
        imageId: String(row.image_id),
        path: String(row.path),
        contentSha256: row.content_sha256 ? String(row.content_sha256) : null,
        perceptualHash: row.perceptual_hash ? String(row.perceptual_hash) : null,
        embedding: row.embedding,
        embeddingProvider: row.embedding_provider ? String(row.embedding_provider) : null,
        source: 'product_image' as const,
      })),
      ...capturePhotos.map((row) => ({
        productId: String(row.product_id),
        code: row.code ? String(row.code) : null,
        name: String(row.name),
        imageId: String(row.image_id),
        path: String(row.path),
        contentSha256: row.content_sha256 ? String(row.content_sha256) : null,
        source: 'capture_photo' as const,
      })),
    ]

    const matches: ProductImageMatch[] = []
    for (const candidate of candidates) {
      const imageUrl = matchImageUrl(candidate)
      if (candidate.contentSha256 === inputHash) {
        matches.push({ ...candidate, imageUrl, score: 1, matchType: 'exact' })
        continue
      }

      if (candidate.perceptualHash) {
        const distance = hammingDistance(inputFingerprint, candidate.perceptualHash)
        if (distance <= nearDistance) {
          matches.push({
            ...candidate,
            imageUrl,
            score: Math.max(0.7, 1 - distance / 64),
            matchType: 'near',
          })
          continue
        }
      }

      const storedEmbedding =
        candidate.embedding && Array.isArray(candidate.embedding)
          ? (candidate.embedding as number[])
          : null
      if (inputEmbedding && storedEmbedding) {
        const score = cosineSimilarity(inputEmbedding, storedEmbedding)
        if (score >= visualThreshold) {
          matches.push({ ...candidate, imageUrl, score, matchType: 'visual' })
          continue
        }
      }

      // File hanya dibaca bila metadata hash/fingerprint belum lengkap, atau
      // provider embedding aktif dan gambar produk belum punya embedding.
      const needsContent =
        !candidate.contentSha256 ||
        !candidate.perceptualHash ||
        (Boolean(provider) && candidate.source === 'product_image' && !storedEmbedding)
      if (!needsContent) continue

      const candidateContent = await this.readCandidate(candidate)
      if (!candidateContent) continue

      const candidateHash =
        candidate.contentSha256 ?? createHash('sha256').update(candidateContent).digest('hex')
      const candidateFingerprint =
        candidate.perceptualHash ?? ImageService.fingerprint(candidateContent)

      if (
        candidate.source === 'product_image' &&
        (!candidate.contentSha256 || !candidate.perceptualHash)
      ) {
        await db.from('images').where('id', candidate.imageId).update({
          content_sha256: candidateHash,
          perceptual_hash: candidateFingerprint,
        })
      }

      if (candidateHash === inputHash) {
        matches.push({ ...candidate, imageUrl, score: 1, matchType: 'exact' })
        continue
      }

      const distance = hammingDistance(inputFingerprint, candidateFingerprint)
      if (distance <= nearDistance) {
        matches.push({
          ...candidate,
          imageUrl,
          score: Math.max(0.7, 1 - distance / 64),
          matchType: 'near',
        })
        continue
      }

      if (!inputEmbedding) continue
      const candidateEmbedding =
        storedEmbedding ?? (provider ? await provider.embed(candidateContent) : null)
      if (candidateEmbedding) {
        const score = cosineSimilarity(inputEmbedding, candidateEmbedding)
        if (
          provider &&
          candidate.source === 'product_image' &&
          (!candidate.embedding || !candidate.embeddingProvider)
        ) {
          await db
            .from('images')
            .where('id', candidate.imageId)
            .update({
              embedding: JSON.stringify(candidateEmbedding),
              embedding_provider: provider.name,
            })
        }
        if (score >= visualThreshold) {
          matches.push({ ...candidate, imageUrl, score, matchType: 'visual' })
        }
      }
    }

    const bestByProduct = new Map<string, ProductImageMatch>()
    for (const match of matches) {
      const current = bestByProduct.get(match.productId)
      if (!current || match.score > current.score) bestByProduct.set(match.productId, match)
    }

    return {
      provider: provider?.name ?? null,
      matches: [...bestByProduct.values()]
        .sort((left, right) => right.score - left.score)
        .slice(0, Math.max(1, Math.min(limit, 100))),
    }
  }

  private static provider(): EmbeddingProvider | null {
    const endpoint = process.env.PURCHASE_IMAGE_EMBEDDING_URL?.trim()
    if (!endpoint) return null
    const token = process.env.PURCHASE_IMAGE_EMBEDDING_TOKEN
    return {
      name: process.env.PURCHASE_IMAGE_EMBEDDING_PROVIDER?.trim() || 'http',
      embed: async (content) => {
        try {
          const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              ...(token ? { authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({ imageBase64: content.toString('base64') }),
          })
          if (!response.ok) return null
          const payload = (await response.json()) as { embedding?: unknown }
          return Array.isArray(payload.embedding)
            ? payload.embedding.map(Number).filter(Number.isFinite)
            : null
        } catch {
          return null
        }
      },
    }
  }

  private static configuredNearDistance() {
    const configured = Number(process.env.PURCHASE_IMAGE_NEAR_DISTANCE ?? 12)
    return Number.isFinite(configured) ? Math.max(0, Math.min(64, configured)) : 12
  }

  private static configuredVisualThreshold() {
    const configured = Number(process.env.PURCHASE_IMAGE_VISUAL_THRESHOLD ?? 0.78)
    return Number.isFinite(configured) ? Math.max(-1, Math.min(1, configured)) : 0.78
  }

  private static async readCandidate(candidate: ImageCandidate) {
    try {
      const absolutePath =
        candidate.source === 'capture_photo'
          ? CapturePhotoService.absolutePath(candidate.path)
          : ImageService.absolutePath(candidate.path)
      return await readFile(absolutePath)
    } catch {
      return null
    }
  }
}

function hammingDistance(left: string, right: string) {
  const size = Math.min(left.length, right.length)
  let distance = Math.abs(left.length - right.length)
  for (let index = 0; index < size; index += 1) {
    if (left[index] !== right[index]) distance += 1
  }
  return distance
}

function cosineSimilarity(left: number[], right: number[]) {
  const size = Math.min(left.length, right.length)
  if (size === 0) return 0
  let dot = 0
  let leftNorm = 0
  let rightNorm = 0
  for (let index = 0; index < size; index += 1) {
    dot += left[index] * right[index]
    leftNorm += left[index] ** 2
    rightNorm += right[index] ** 2
  }
  if (!leftNorm || !rightNorm) return 0
  return dot / Math.sqrt(leftNorm * rightNorm)
}
