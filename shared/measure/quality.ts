import {
  quadAreaPx,
  quadIsConvex,
  scaleMismatch,
  segmentLengthPx,
  type LineSegment,
  type Point,
  type Scale,
} from './geometry.js'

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

export type ImageQuality = {
  quality: Quality
  luminance: number
  contrast: number
  sharpness: number
  reasons: string[]
}

/**
 * Pemeriksaan ringan sebelum pengguna mengandalkan foto: gambar terlalu
 * gelap/terang, kontras datar, atau buram. Dipakai kamera dalam aplikasi agar
 * kegagalan tidak menghasilkan pengukuran otomatis yang tampak pasti.
 */
export function assessImageQuality(input: {
  data: Uint8ClampedArray | Uint8Array | number[]
  width: number
  height: number
  channels?: 1 | 4
}): ImageQuality {
  const { width, height } = input
  if (!(width >= 8) || !(height >= 8)) {
    return {
      quality: 'rejected',
      luminance: 0,
      contrast: 0,
      sharpness: 0,
      reasons: ['Resolusi gambar terlalu kecil.'],
    }
  }
  const channels = input.channels ?? (input.data.length === width * height * 4 ? 4 : 1)
  const gray = new Float32Array(width * height)
  let sum = 0
  for (let index = 0; index < gray.length; index++) {
    let value: number
    if (channels === 4) {
      const offset = index * 4
      value =
        0.299 * Number(input.data[offset] ?? 0) +
        0.587 * Number(input.data[offset + 1] ?? 0) +
        0.114 * Number(input.data[offset + 2] ?? 0)
    } else {
      value = Number(input.data[index] ?? 0)
    }
    gray[index] = value
    sum += value
  }
  const luminance = sum / gray.length
  let varianceSum = 0
  for (const value of gray) {
    const diff = value - luminance
    varianceSum += diff * diff
  }
  const contrast = Math.sqrt(varianceSum / gray.length)

  let lapSum = 0
  let lapSqSum = 0
  let lapCount = 0
  for (let y = 1; y < height - 1; y++) {
    const row = y * width
    for (let x = 1; x < width - 1; x++) {
      const index = row + x
      const lap =
        4 * gray[index] -
        gray[index - 1] -
        gray[index + 1] -
        gray[index - width] -
        gray[index + width]
      lapSum += lap
      lapSqSum += lap * lap
      lapCount += 1
    }
  }
  const lapMean = lapCount > 0 ? lapSum / lapCount : 0
  const sharpness =
    lapCount > 0 ? Math.sqrt(Math.max(0, lapSqSum / lapCount - lapMean * lapMean)) : 0

  const reasons: string[] = []
  let quality: Quality = 'good'
  if (luminance < 28) {
    quality = 'rejected'
    reasons.push('Gambar terlalu gelap. Tambahkan cahaya atau nyalakan lampu lalu ambil ulang.')
  } else if (luminance < 42) {
    quality = worstQuality(quality, 'fair')
    reasons.push('Gambar agak gelap; hasil bisa kurang jelas.')
  }
  if (luminance > 250) {
    quality = 'rejected'
    reasons.push('Gambar terlalu terang. Kurangi silau lalu ambil ulang.')
  }
  if (contrast < 4) {
    quality = 'rejected'
    reasons.push('Gambar tampak datar/kosong. Arahkan kamera ke barang dan kartu acuan.')
  } else if (contrast < 8) {
    quality = worstQuality(quality, 'fair')
    reasons.push('Kontras gambar rendah; pastikan kartu dan barang terlihat jelas.')
  }
  if (sharpness < 10) {
    quality = 'rejected'
    reasons.push('Gambar tampak buram. Tahan kamera lalu ambil ulang.')
  } else if (sharpness < 22) {
    quality = worstQuality(quality, 'fair')
    reasons.push('Gambar agak kurang tajam; periksa hasil sebelum mengukur.')
  }
  return { quality, luminance, contrast, sharpness, reasons }
}

export type LineAssessment = {
  quality: Quality
  reasons: string[]
  cardLengthRatio: number
}

/**
 * Penilaian sederhana untuk alur garis: garis kartu harus cukup panjang dan
 * sejajar sisi kartu; hasil garis selalu berstatus estimasi.
 */
export function assessLineView(input: {
  cardLine: LineSegment
  objectLine: LineSegment
  imageSize: { w: number; h: number }
}): LineAssessment {
  const { cardLine, objectLine, imageSize } = input
  const cardLength = segmentLengthPx(cardLine)
  const objectLength = segmentLengthPx(objectLine)
  const cardLengthRatio = imageSize.w > 0 ? cardLength / imageSize.w : 0

  if (!(objectLength > 0)) {
    return {
      quality: 'rejected',
      reasons: ['Garis barang belum digambar atau terlalu pendek.'],
      cardLengthRatio,
    }
  }

  if (cardLengthRatio < 0.08) {
    return {
      quality: 'rejected',
      reasons: ['Garis kartu terlalu pendek. Dekatkan kamera lalu ambil ulang.'],
      cardLengthRatio,
    }
  }

  const cardDx = Math.abs(cardLine.end.x - cardLine.start.x)
  const cardDy = Math.abs(cardLine.end.y - cardLine.start.y)
  const major = Math.max(cardDx, cardDy)
  const minor = Math.min(cardDx, cardDy)
  if (major > 0 && minor / major > 0.25) {
    return {
      quality: 'fair',
      reasons: ['Garis acuan sebaiknya sejajar sisi kartu (mendatar atau tegak).'],
      cardLengthRatio,
    }
  }

  return { quality: 'estimate', reasons: [], cardLengthRatio }
}
