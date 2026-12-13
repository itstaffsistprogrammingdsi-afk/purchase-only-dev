import type { MultipartFile } from '@adonisjs/core/bodyparser'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import Location from '#models/location'
import PurchaseDetail from '#models/purchase_detail'
import PurchaseDetailMovement from '#models/purchase_detail_movement'
import PurchaseTrackingError from '#services/purchase_tracking_error'
import PurchaseAuditService from '#services/purchase_audit_service'
import ImageService from '#services/image_service'
import type User from '#models/user'

export const MAX_MOVEMENT_IMAGES = 8
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type PurchaseTrackingFilters = {
  search?: string
  batch?: string
  locationId?: string
  limit?: number
}

export type CreateMovementInput = {
  purchaseDetailId: string
  locationId: string
  date: string
}

export type UpdateMovementInput = {
  locationId: string
  date: string
  keepImageIds?: string[]
}

export type PurchaseTrackingMovement = {
  id: string
  purchaseDetailId: string
  locationId: string
  date: string | null
  location: { id: string; name: string; type: string } | null
}

export type PurchaseTrackingRow = {
  id: string
  purchaseId: string | null
  supplierPurchaseId: string | null
  purchaseDetailNumber: number | null
  code: string | null
  qty: number
  purchase: {
    id: string
    purchaseNumber: string
    batchNumber: string | null
    exchangeRate: string | null
  } | null
  product: {
    id: string
    name: string
    code: string
    unit: { name: string } | null
  } | null
  supplier: { id: string; name: string } | null
  movements: PurchaseTrackingMovement[]
  latestLocation: { id: string; name: string; type: string } | null
  nominalIdr: number
}

export type PurchaseTrackingResult = {
  data: PurchaseTrackingRow[]
  meta: { total: number; page: number; perPage: number; lastPage: number }
  summary: {
    totalProducts: number
    totalQuantity: number
    totalNominal: number
    totalLocations: number
  }
  locations: { id: string; name: string; type: string }[]
}

const latestLocationExpression = (detailAlias: string) => `(
  SELECT pdm.location_id
  FROM purchase_detail_movements pdm
  WHERE pdm.purchase_detail_id = ${detailAlias}.id
  ORDER BY pdm.date DESC NULLS LAST, pdm.created_at DESC, pdm.id DESC
  LIMIT 1
)`

const nominalExpression = `
  CASE
    WHEN COALESCE(
      NULLIF(pd.total_price, 0),
      NULLIF(pd.total_unit_price, 0),
      pd.qty * NULLIF(pd.price_per_unit, 0)
    ) IS NOT NULL
    THEN COALESCE(
      NULLIF(pd.total_price, 0),
      NULLIF(pd.total_unit_price, 0),
      pd.qty * NULLIF(pd.price_per_unit, 0)
    ) * CASE
      WHEN UPPER(COALESCE(pd.currency, 'IDR')) = 'IDR' THEN 1
      ELSE COALESCE(pd.exchange_rate, pu.exchange_rate, 1)
    END
    ELSE pd.qty * COALESCE(p.base_price, 0)
  END
`

export default class PurchaseTrackingService {
  static parseDate(value: string) {
    const date = DateTime.fromISO(value)
    if (!date.isValid) {
      throw new PurchaseTrackingError('Tanggal tidak valid')
    }
    return date
  }

  static parseImageIds(value: string) {
    let parsed: unknown

    try {
      parsed = JSON.parse(value)
    } catch {
      throw new PurchaseTrackingError('Daftar gambar tidak valid')
    }

    if (
      !Array.isArray(parsed) ||
      parsed.some((id) => typeof id !== 'string' || !UUID_PATTERN.test(id))
    ) {
      throw new PurchaseTrackingError('Daftar gambar tidak valid')
    }

    return [...new Set(parsed)]
  }

  static assertProofFiles(files: MultipartFile[]) {
    if (files.length < 1) {
      throw new PurchaseTrackingError('Minimal 1 gambar bukti pergerakan')
    }

    if (files.length > MAX_MOVEMENT_IMAGES) {
      throw new PurchaseTrackingError(`Maksimal ${MAX_MOVEMENT_IMAGES} gambar per movement`)
    }

    const invalid = files.find((file) => !file.isValid)
    if (invalid) {
      throw new PurchaseTrackingError(invalid.errors[0]?.message ?? 'File bukti tidak valid')
    }
  }

  static async list(input: PurchaseTrackingFilters = {}): Promise<PurchaseTrackingResult> {
    const search = input.search?.trim() ?? ''
    const batch = input.batch?.trim() ?? ''
    const locationId = input.locationId?.trim() ?? ''
    const limit = Math.min(Math.max(Number(input.limit ?? 500) || 500, 1), 500)

    const query = PurchaseDetail.query()
      .preload('purchase')
      .preload('product', (productQuery) => productQuery.preload('unit'))
      .preload('supplier')
      .preload('movements', (movementQuery) => {
        movementQuery.preload('location').orderByRaw('date ASC NULLS FIRST, created_at ASC, id ASC')
      })
      .orderBy('createdAt', 'desc')
      .limit(limit)

    if (search) {
      query.whereHas('product', (productQuery) => {
        productQuery.whereILike('name', `%${search}%`)
      })
    }

    if (batch) {
      query.whereHas('purchase', (purchaseQuery) => {
        purchaseQuery.whereILike('batchNumber', `%${batch}%`)
      })
    }

    if (locationId) {
      query.whereRaw(`${latestLocationExpression('purchase_details')} = ?`, [locationId])
    }

    const summaryQuery = db
      .from('purchase_details as pd')
      .leftJoin('products as p', 'p.id', 'pd.product_id')
      .leftJoin('purchases as pu', 'pu.id', 'pd.purchase_id')
      .select(
        db.raw('COUNT(DISTINCT pd.product_id) as total_products'),
        db.raw('COALESCE(SUM(pd.qty), 0) as total_quantity'),
        db.raw(`COALESCE(SUM(${nominalExpression}), 0) as total_nominal`),
        db.raw(`COUNT(DISTINCT ${latestLocationExpression('pd')}) as total_locations`)
      )

    if (search) summaryQuery.whereILike('p.name', `%${search}%`)
    if (batch) summaryQuery.whereILike('pu.batch_number', `%${batch}%`)
    if (locationId) summaryQuery.whereRaw(`${latestLocationExpression('pd')} = ?`, [locationId])

    const [details, summaryRow, locations] = await Promise.all([
      query,
      summaryQuery.first(),
      Location.query().orderBy('sortOrder', 'asc').orderBy('name', 'asc'),
    ])

    const data = details.map((detail) => {
      const movements: PurchaseTrackingMovement[] = detail.movements.map((movement) => ({
        id: movement.id,
        purchaseDetailId: movement.purchaseDetailId,
        locationId: movement.locationId,
        date: movement.date?.toISODate() ?? null,
        location: movement.location
          ? {
              id: movement.location.id,
              name: movement.location.name,
              type: movement.location.type,
            }
          : null,
      }))

      const purchaseNominal =
        Number(detail.totalPrice ?? 0) ||
        Number(detail.totalUnitPrice ?? 0) ||
        Number(detail.qty ?? 0) * Number(detail.pricePerUnit ?? 0)
      const exchangeRate =
        (detail.currency ?? 'IDR').toUpperCase() === 'IDR'
          ? 1
          : Number(detail.exchangeRate ?? detail.purchase?.exchangeRate ?? 1)
      const nominalIdr = purchaseNominal
        ? purchaseNominal * exchangeRate
        : Number(detail.qty ?? 0) * Number(detail.product?.basePrice ?? 0)

      const latest = movements[movements.length - 1]?.location ?? null

      return {
        id: detail.id,
        purchaseId: detail.purchaseId,
        supplierPurchaseId: detail.supplierPurchaseId,
        purchaseDetailNumber: detail.purchaseDetailNumber,
        code: detail.code,
        qty: Number(detail.qty ?? 0),
        purchase: detail.purchase
          ? {
              id: detail.purchase.id,
              purchaseNumber: detail.purchase.purchaseNumber,
              batchNumber: detail.purchase.batchNumber,
              exchangeRate: detail.purchase.exchangeRate,
            }
          : null,
        product: detail.product
          ? {
              id: detail.product.id,
              name: detail.product.name,
              code: detail.product.code,
              unit: detail.product.unit ? { name: detail.product.unit.name } : null,
            }
          : null,
        supplier: detail.supplier ? { id: detail.supplier.id, name: detail.supplier.name } : null,
        movements,
        latestLocation: latest,
        nominalIdr,
      }
    })

    const summary = summaryRow as {
      total_products?: string | number
      total_quantity?: string | number
      total_nominal?: string | number
      total_locations?: string | number
    } | null

    return {
      data,
      meta: { total: data.length, page: 1, perPage: limit, lastPage: 1 },
      summary: {
        totalProducts: Number(summary?.total_products ?? 0),
        totalQuantity: Number(summary?.total_quantity ?? 0),
        totalNominal: Number(summary?.total_nominal ?? 0),
        totalLocations: Number(summary?.total_locations ?? 0),
      },
      locations: locations.map((location) => ({
        id: location.id,
        name: location.name,
        type: location.type,
      })),
    }
  }

  static async create(actor: User, input: CreateMovementInput, files: MultipartFile[]) {
    const date = this.parseDate(input.date)
    this.assertProofFiles(files)

    const savedPaths: string[] = []
    let movement: PurchaseDetailMovement

    try {
      movement = await db.transaction(async (trx) => {
        const detail = await PurchaseDetail.query({ client: trx })
          .where('id', input.purchaseDetailId)
          .preload('product')
          .first()

        if (!detail) throw new PurchaseTrackingError('Detail pembelian tidak ditemukan', 404)

        const location = await Location.query({ client: trx }).where('id', input.locationId).first()
        if (!location) throw new PurchaseTrackingError('Lokasi tidak ditemukan', 404)

        const created = await PurchaseDetailMovement.create(
          {
            purchaseDetailId: detail.id,
            locationId: location.id,
            date,
            createdBy: actor.id,
          },
          { client: trx }
        )

        for (const file of files) {
          const image = await ImageService.save(file, created.id, trx)
          savedPaths.push(ImageService.absolutePath(image))
        }

        await PurchaseAuditService.record(
          {
            actorUserId: actor.id,
            action: 'purchase_tracking.movement_created',
            resourceType: 'purchase_detail',
            resourceId: detail.id,
            newValues: {
              purchaseId: detail.purchaseId,
              productId: detail.productId,
              locationId: location.id,
              locationName: location.name,
              date: date.toISODate(),
              imageCount: files.length,
            },
          },
          trx
        )

        return created
      })
    } catch (error) {
      await ImageService.unlinkPaths(savedPaths)
      throw error
    }

    await movement.load('location')
    return movement
  }

  static async update(actor: User, id: string, input: UpdateMovementInput, files: MultipartFile[]) {
    const date = this.parseDate(input.date)

    if (files.length > MAX_MOVEMENT_IMAGES) {
      throw new PurchaseTrackingError(`Maksimal ${MAX_MOVEMENT_IMAGES} gambar per movement`)
    }

    const invalid = files.find((file) => !file.isValid)
    if (invalid) {
      throw new PurchaseTrackingError(invalid.errors[0]?.message ?? 'File bukti tidak valid')
    }

    const savedPaths: string[] = []
    const removedPaths: string[] = []
    let movement: PurchaseDetailMovement

    try {
      movement = await db.transaction(async (trx) => {
        const current = await PurchaseDetailMovement.query({ client: trx })
          .where('id', id)
          .preload('purchaseDetail')
          .forUpdate()
          .first()

        if (!current) throw new PurchaseTrackingError('Pergerakan tidak ditemukan', 404)

        const images = await ImageService.list(id, trx)
        const existingIds = new Set(images.map((image) => image.id))
        const keepIds = [...new Set(input.keepImageIds ?? images.map((image) => image.id))]

        for (const imageId of keepIds) {
          if (!existingIds.has(imageId)) {
            throw new PurchaseTrackingError('Gambar tidak ditemukan pada pergerakan ini')
          }
        }

        const kept = images.filter((image) => keepIds.includes(image.id))
        const removed = images.filter((image) => !keepIds.includes(image.id))
        const totalImages = kept.length + files.length

        if (totalImages < 1) {
          throw new PurchaseTrackingError('Minimal 1 gambar bukti pergerakan')
        }
        if (totalImages > MAX_MOVEMENT_IMAGES) {
          throw new PurchaseTrackingError(`Maksimal ${MAX_MOVEMENT_IMAGES} gambar per movement`)
        }

        const location = await Location.query({ client: trx }).where('id', input.locationId).first()
        if (!location) throw new PurchaseTrackingError('Lokasi tidak ditemukan', 404)

        const oldValues = {
          locationId: current.locationId,
          date: current.date?.toISODate() ?? null,
          imageCount: images.length,
        }

        current.useTransaction(trx)
        current.locationId = location.id
        current.date = date
        await current.save()

        for (const image of removed) {
          removedPaths.push(ImageService.absolutePath(image))
          image.useTransaction(trx)
          await image.delete()
        }

        for (const file of files) {
          const image = await ImageService.save(file, current.id, trx)
          savedPaths.push(ImageService.absolutePath(image))
        }

        await PurchaseAuditService.record(
          {
            actorUserId: actor.id,
            action: 'purchase_tracking.movement_updated',
            resourceType: 'purchase_detail',
            resourceId: current.purchaseDetailId,
            oldValues,
            newValues: {
              purchaseId: current.purchaseDetail?.purchaseId ?? null,
              productId: current.purchaseDetail?.productId ?? null,
              locationId: location.id,
              locationName: location.name,
              date: date.toISODate(),
              imageCount: totalImages,
            },
          },
          trx
        )

        return current
      })
    } catch (error) {
      await ImageService.unlinkPaths(savedPaths)
      throw error
    }

    await ImageService.unlinkPaths(removedPaths)
    await movement.load('location')
    return movement
  }

  static async destroy(actor: User, id: string) {
    const removedPaths: string[] = []

    await db.transaction(async (trx) => {
      const movement = await PurchaseDetailMovement.query({ client: trx })
        .where('id', id)
        .preload('purchaseDetail')
        .forUpdate()
        .first()

      if (!movement) throw new PurchaseTrackingError('Pergerakan tidak ditemukan', 404)

      const images = await ImageService.list(id, trx)
      for (const image of images) {
        removedPaths.push(ImageService.absolutePath(image))
        image.useTransaction(trx)
        await image.delete()
      }

      movement.useTransaction(trx)
      await movement.delete()

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'purchase_tracking.movement_deleted',
          resourceType: 'purchase_detail',
          resourceId: movement.purchaseDetailId,
          oldValues: {
            purchaseId: movement.purchaseDetail?.purchaseId ?? null,
            productId: movement.purchaseDetail?.productId ?? null,
            locationId: movement.locationId,
            date: movement.date?.toISODate() ?? null,
            imageCount: images.length,
          },
        },
        trx
      )
    })

    await ImageService.unlinkPaths(removedPaths)
  }
}
