import { quadAreaPx, quadIsConvex, scaleMismatch, type Point, type Scale } from './geometry.js'

export type Quality = 'good' | 'fair' | 'estimate' | 'rejected'

export type ViewAssessment = {
  quality: Quality
  reasons: string[]
  cardWidthRatio: number
  areaRatio: number
  edgeRatio: number
}

const qualityRank: Record<Quality, number> = {
  good: 0,
  fair: 1,
  estimate: 2,
  rejected: 3,
}

export function worstQuality(left: Quality, right: Quality): Quality {
  return qualityRank[left] >= qualityRank[right] ? left : right
}

function edgeLength(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function ratio(a: number, b: number) {
  return Math.max(a, b) / Math.max(0.00001, Math.min(a, b))
}

/**
 * Menilai kelayakan satu foto: kartu harus konveks, cukup besar, dan tidak
 * terlalu miring. Tilt dari sensor (bila ada) memperketat penilaian.
 */
export function assessView(input: {
  referencePx: Point[]
  imageSize: { w: number; h: number }
  tiltDeg?: number | null
  scale?: Scale | null
}): ViewAssessment {
  const { referencePx: points, imageSize, tiltDeg } = input
  const reasons: string[] = []
  const frameArea = imageSize.w * imageSize.h

  if (points.length !== 4 || !(frameArea > 0)) {
    return {
      quality: 'rejected',
      reasons: ['Sudut kartu acuan belum lengkap.'],
      cardWidthRatio: 0,
      areaRatio: 0,
      edgeRatio: 0,
    }
  }

  if (!quadIsConvex(points)) {
    return {
      quality: 'rejected',
      reasons: ['Urutan sudut kartu harus searah dan tidak berpotongan.'],
      cardWidthRatio: 0,
      areaRatio: 0,
      edgeRatio: 0,
    }
  }

  const xs = points.map((point) => point.x)
  const cardWidthRatio = (Math.max(...xs) - Math.min(...xs)) / imageSize.w
  const areaRatio = quadAreaPx(points) / frameArea
  const edgeRatio = Math.max(
    ratio(edgeLength(points[0], points[1]), edgeLength(points[2], points[3])),
    ratio(edgeLength(points[1], points[2]), edgeLength(points[3], points[0]))
  )

  let quality: Quality = 'good'

  if (cardWidthRatio < 0.08) {
    return {
      quality: 'rejected',
      reasons: ['Kartu terlalu kecil di foto. Dekatkan kamera lalu ambil ulang.'],
      cardWidthRatio,
      areaRatio,
      edgeRatio,
    }
  }

  if (typeof tiltDeg === 'number' && Number.isFinite(tiltDeg) && Math.abs(tiltDeg) > 12) {
    return {
      quality: 'rejected',
      reasons: ['Kamera terlalu miring. Tegakkan kamera sejajar sisi barang.'],
      cardWidthRatio,
      areaRatio,
      edgeRatio,
    }
  }

  if (input.scale) {
    const mismatch = scaleMismatch(input.scale)

    if (mismatch > 0.12) {
      return {
        quality: 'rejected',
        reasons: ['Foto terlalu miring. Tegakkan kamera atau pakai mode presisi.'],
        cardWidthRatio,
        areaRatio,
        edgeRatio,
      }
    }

    if (mismatch > 0.05) {
      quality = worstQuality(quality, 'fair')
      reasons.push('Foto agak miring, coba mode presisi.')
    }
  }

  if (cardWidthRatio < 0.12) {
    quality = worstQuality(quality, 'fair')
    reasons.push('Kartu tampak kecil; hasil bisa kurang presisi.')
  }

  if (areaRatio < 0.02) {
    quality = worstQuality(quality, 'fair')
    reasons.push('Bidang kartu sempit di foto.')
  }

  if (edgeRatio > 2.2) {
    quality = worstQuality(quality, 'fair')
    reasons.push('Kartu terlihat miring; pastikan sejajar bidang foto.')
  }

  if (typeof tiltDeg === 'number' && Number.isFinite(tiltDeg) && Math.abs(tiltDeg) > 5) {
    quality = worstQuality(quality, 'fair')
    reasons.push('Kemiringan kamera di atas 5°.')
  }

  return { quality, reasons, cardWidthRatio, areaRatio, edgeRatio }
}
