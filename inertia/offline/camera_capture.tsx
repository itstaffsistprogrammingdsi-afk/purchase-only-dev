import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import { AlertTriangle, Camera, CheckCircle2, Image as ImageIcon, RefreshCw, X } from 'lucide-react'
import { detectCardQuad } from '@shared/measure/card_detection'
import { assessCardQuadPlacement, type PlacementCheck } from '@shared/measure/placement'
import { assessImageQuality, type ImageQuality } from '@shared/measure/quality'
import { MAX_PHOTO_DIMENSION, PHOTO_JPEG_QUALITY } from './photos'
import { useDialogFocus } from './dialog_focus'

type CameraStatus = 'starting' | 'ready' | 'review' | 'error'

export type CapturedImage = {
  blob: Blob
  width: number
  height: number
  size: number
}

type LiveCardCheck = {
  state: 'searching' | 'pass' | 'warn' | 'fail'
  corners: { x: number; y: number }[] | null
  frameWidth: number
  frameHeight: number
  checks: PlacementCheck[]
}

const LIVE_CARD_INITIAL: LiveCardCheck = {
  state: 'searching',
  corners: null,
  frameWidth: 0,
  frameHeight: 0,
  checks: [],
}

const CAMERA_CARD_ASPECT = 85.6 / 53.98

type CameraResizeMode = 'none' | 'crop-and-scale'
type CameraVideoConstraints = MediaTrackConstraints & {
  resizeMode?: { ideal?: CameraResizeMode } | { exact?: CameraResizeMode }
}

type CameraStageStyle = CSSProperties & {
  '--camera-guide-top': string
  '--camera-guide-bottom': string
}

async function openCameraStream() {
  const preferred: CameraVideoConstraints = {
    facingMode: { ideal: 'environment' },
    width: { ideal: 1600 },
    height: { ideal: 1200 },
    aspectRatio: { ideal: 4 / 3 },
    // Hindari crop-and-scale WebView yang mempersempit bidang pandang kamera.
    resizeMode: { ideal: 'none' },
  }
  const candidates: CameraVideoConstraints[] = [
    preferred,
    {
      facingMode: { ideal: 'environment' },
      width: { ideal: 1600 },
      height: { ideal: 1200 },
      aspectRatio: { ideal: 4 / 3 },
    },
    { facingMode: { ideal: 'environment' }, width: { ideal: 1600 }, height: { ideal: 1200 } },
    { facingMode: { ideal: 'environment' } },
  ]
  let lastError: unknown
  for (const video of candidates) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video })
      const settings = (stream.getVideoTracks()[0]?.getSettings?.() ?? {}) as {
        resizeMode?: string
      }
      if (video === preferred && settings.resizeMode === 'crop-and-scale') {
        for (const track of stream.getTracks()) track.stop()
        try {
          const strict: CameraVideoConstraints = {
            ...preferred,
            resizeMode: { exact: 'none' },
          }
          return await navigator.mediaDevices.getUserMedia({ audio: false, video: strict })
        } catch {
          // Coba kandidat berikutnya bila resizeMode exact tidak didukung.
        }
        continue
      }
      return stream
    } catch (caught) {
      lastError = caught
      const name = caught instanceof DOMException ? caught.name : ''
      const retryable =
        name === 'OverconstrainedError' ||
        name === 'ConstraintNotSatisfiedError' ||
        name === 'NotSupportedError' ||
        caught instanceof TypeError
      if (!retryable) throw caught
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('Kamera dalam aplikasi tidak dapat dibuka. Pakai kamera sistem / pilih foto.')
}

type CapturedPhoto = {
  image: CapturedImage
  previewUrl: string
  quality: ImageQuality
}

function cameraErrorMessage(caught: unknown) {
  const name = caught instanceof DOMException ? caught.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Izin kamera ditolak. Beri izin kamera atau pakai kamera sistem / pilih foto.'
  }
  if (name === 'NotReadableError' || name === 'AbortError') {
    return 'Kamera sedang dipakai aplikasi lain atau tidak dapat dibuka. Tutup aplikasi kamera lain atau pakai kamera sistem.'
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'Kamera belakang tidak ditemukan di perangkat ini. Pakai kamera sistem / pilih foto.'
  }
  return caught instanceof Error && caught.message
    ? caught.message
    : 'Kamera dalam aplikasi tidak dapat dibuka. Pakai kamera sistem / pilih foto.'
}

export default function CameraCapture({
  sideLabel,
  mode = 'measurement',
  onCapture,
  onFallback,
  onClose,
}: {
  sideLabel: string
  mode?: 'measurement' | 'documentation'
  onCapture: (image: CapturedImage) => void
  onFallback: () => void
  onClose: () => void
}) {
  const documentation = mode === 'documentation'
  const [status, setStatus] = useState<CameraStatus>('starting')
  const [error, setError] = useState<string | null>(null)
  const [captured, setCaptured] = useState<CapturedPhoto | null>(null)
  const [capturing, setCapturing] = useState(false)
  const [liveCard, setLiveCard] = useState<LiveCardCheck>(LIVE_CARD_INITIAL)
  const [frameAspect, setFrameAspect] = useState(3 / 4)
  const [stageBox, setStageBox] = useState({ width: 0, height: 0 })
  const [guideInsets, setGuideInsets] = useState({ top: 10, bottom: 10 })
  const videoRef = useRef<HTMLVideoElement>(null)
  const modalRef = useRef<HTMLDivElement>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  const headRef = useRef<HTMLElement>(null)
  const controlsRef = useRef<HTMLDivElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const captureAttempt = useRef(0)
  const captureBusyRef = useRef(false)
  const previewUrlRef = useRef('')

  const releasePreview = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = ''
    }
  }, [])

  const stopStream = useCallback(() => {
    const stream = streamRef.current
    streamRef.current = null
    if (stream) {
      for (const track of stream.getTracks()) track.stop()
    }
    if (videoRef.current) videoRef.current.srcObject = null
  }, [])

  const syncFrameAspect = useCallback(() => {
    const video = videoRef.current
    if (!video || !(video.videoWidth > 0) || !(video.videoHeight > 0)) return
    setFrameAspect(video.videoWidth / video.videoHeight)
  }, [])

  useEffect(() => {
    const video = videoRef.current
    const sync = () => syncFrameAspect()
    if (video) {
      video.addEventListener('loadedmetadata', sync)
      video.addEventListener('resize', sync)
    }
    window.addEventListener('resize', sync)
    window.addEventListener('orientationchange', sync)
    sync()
    return () => {
      if (video) {
        video.removeEventListener('loadedmetadata', sync)
        video.removeEventListener('resize', sync)
      }
      window.removeEventListener('resize', sync)
      window.removeEventListener('orientationchange', sync)
    }
  }, [syncFrameAspect])

  useLayoutEffect(() => {
    const preview = previewRef.current
    if (!preview) return
    const update = () => {
      const rect = preview.getBoundingClientRect()
      if (!(rect.width > 0) || !(rect.height > 0)) return
      const width = Math.min(rect.width, rect.height * frameAspect)
      const height = width / frameAspect
      setStageBox((previous) =>
        Math.abs(previous.width - width) < 0.5 && Math.abs(previous.height - height) < 0.5
          ? previous
          : { width, height }
      )
    }
    update()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null
    observer?.observe(preview)
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
    }
  }, [frameAspect])

  useLayoutEffect(() => {
    const update = () => {
      const preview = previewRef.current
      const head = headRef.current
      const controls = controlsRef.current
      if (!preview || !head || !controls || !(stageBox.width > 0) || !(stageBox.height > 0)) {
        return
      }
      const previewRect = preview.getBoundingClientRect()
      const stageTop = previewRect.top + (previewRect.height - stageBox.height) / 2
      const stageBottom = stageTop + stageBox.height
      const headBottom = head.getBoundingClientRect().bottom
      const controlsTop = controls.getBoundingClientRect().top
      const top = Math.max(10, Math.ceil(headBottom - stageTop + 8))
      const bottom = Math.max(10, Math.ceil(stageBottom - controlsTop + 8))
      setGuideInsets((previous) =>
        previous.top === top && previous.bottom === bottom ? previous : { top, bottom }
      )
    }
    update()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null
    if (previewRef.current) observer?.observe(previewRef.current)
    if (headRef.current) observer?.observe(headRef.current)
    if (controlsRef.current) observer?.observe(controlsRef.current)
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
    }
  }, [stageBox.width, stageBox.height, status])

  const startCamera = useCallback(async () => {
    captureAttempt.current += 1
    captureBusyRef.current = false
    const attempt = captureAttempt.current
    stopStream()
    releasePreview()
    setCaptured(null)
    setLiveCard(LIVE_CARD_INITIAL)
    setError(null)
    setStatus('starting')

    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('error')
      setError(
        'Kamera dalam aplikasi tidak tersedia di browser ini. Pakai kamera sistem / pilih foto.'
      )
      return
    }

    try {
      const stream = await openCameraStream()
      if (captureAttempt.current !== attempt) {
        for (const track of stream.getTracks()) track.stop()
        return
      }
      streamRef.current = stream
      const video = videoRef.current
      if (video) {
        video.srcObject = stream
        await video.play().catch(() => undefined)
        syncFrameAspect()
      }
      setStatus('ready')
    } catch (caught) {
      if (captureAttempt.current !== attempt) return
      stopStream()
      setStatus('error')
      setError(cameraErrorMessage(caught))
    }
  }, [stopStream, releasePreview, syncFrameAspect])

  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(() => {
      if (!cancelled) void startCamera()
    }, 0)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      captureAttempt.current += 1
      stopStream()
    }
  }, [startCamera, stopStream])

  useEffect(() => {
    return () => releasePreview()
  }, [releasePreview])

  useEffect(() => {
    if (status !== 'ready' || documentation) return
    let cancelled = false
    let timer: number | undefined
    const canvas = document.createElement('canvas')

    const inspectFrame = () => {
      if (cancelled) return
      if (captureBusyRef.current) {
        timer = window.setTimeout(inspectFrame, 200)
        return
      }
      const video = videoRef.current
      if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
        timer = window.setTimeout(inspectFrame, 350)
        return
      }
      try {
        const maxSide = 640
        const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight))
        const width = Math.max(24, Math.round(video.videoWidth * scale))
        const height = Math.max(24, Math.round(video.videoHeight * scale))
        canvas.width = width
        canvas.height = height
        const context = canvas.getContext('2d', { willReadFrequently: true })
        if (!context) return
        context.drawImage(video, 0, 0, width, height)
        const image = context.getImageData(0, 0, width, height)
        const detected = detectCardQuad({
          data: image.data,
          width,
          height,
          channels: 4,
          cardAspect: CAMERA_CARD_ASPECT,
          skipQuality: true,
        })
        if (cancelled) return
        if (!detected) {
          setLiveCard({
            state: 'searching',
            corners: null,
            frameWidth: width,
            frameHeight: height,
            checks: [],
          })
        } else {
          const placement = assessCardQuadPlacement({
            corners: detected.corners,
            cardAspect: CAMERA_CARD_ASPECT,
            imageSize: { width, height },
            pixels: { data: image.data, width, height, channels: 4 },
          })
          const failed = placement.blocking
          const warned = placement.checks.some((check) => check.status === 'warn')
          setLiveCard({
            state: failed ? 'fail' : warned ? 'warn' : 'pass',
            corners: detected.corners,
            frameWidth: width,
            frameHeight: height,
            checks: placement.checks,
          })
        }
      } catch {
        // Pratinjau langsung tidak boleh menghentikan kamera.
      }
      if (!cancelled) timer = window.setTimeout(inspectFrame, 650)
    }

    timer = window.setTimeout(inspectFrame, 250)
    return () => {
      cancelled = true
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [status, documentation])

  const liveFail = liveCard.checks.find((check) => check.status === 'fail')
  const liveWarn = liveCard.checks.find((check) => check.status === 'warn')
  const liveTitle =
    liveCard.state === 'pass'
      ? 'Kartu siap difoto'
      : liveCard.state === 'warn'
        ? 'Kartu terdeteksi — periksa posisi'
        : liveCard.state === 'fail'
          ? 'Posisi kartu belum siap'
          : 'Mencari kartu acuan…'
  const liveDetail =
    liveCard.state === 'pass'
      ? 'Kartu utuh, lurus, dan jelas. Pastikan kartu sejajar dengan sisi barang dan sama jauh dari kamera (boleh mendatar atau tegak).'
      : liveCard.state === 'warn'
        ? (liveWarn?.detail ?? 'Ada peringatan kecil; perbaiki bila bisa sebelum memotret.')
        : liveCard.state === 'fail'
          ? (liveFail?.detail ?? 'Perbaiki posisi kartu terlebih dahulu agar hasil ukur akurat.')
          : 'Kartu boleh di sebelah barang. Dekatkan kartu ke kamera; pastikan terlihat utuh, terang, dan tidak terpotong.'

  function close() {
    captureAttempt.current += 1
    stopStream()
    releasePreview()
    onClose()
  }

  function fallback() {
    captureAttempt.current += 1
    stopStream()
    releasePreview()
    onFallback()
  }

  useDialogFocus(modalRef, close)

  async function capture() {
    const video = videoRef.current
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) {
      setError('Pratinjau kamera belum siap. Tunggu sebentar lalu coba lagi.')
      return
    }
    setCapturing(true)
    captureBusyRef.current = true
    setError(null)
    try {
      // Encode langsung ke ukuran simpan maksimal (1600 px) satu kali saja.
      // Sebelumnya frame penuh di-encode dua kali (kamera lalu kompresi grid).
      const sourceWidth = video.videoWidth
      const sourceHeight = video.videoHeight
      const scale = Math.min(1, MAX_PHOTO_DIMENSION / Math.max(sourceWidth, sourceHeight))
      const width = Math.max(1, Math.round(sourceWidth * scale))
      const height = Math.max(1, Math.round(sourceHeight * scale))

      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Kamera tidak dapat menyiapkan gambar di perangkat ini.')
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, width, height)
      context.drawImage(video, 0, 0, width, height)
      // Frame sudah tersalin ke canvas; lepaskan kamera sebelum encoding JPEG.
      stopStream()

      const blobPromise = new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (result) => (result ? resolve(result) : reject(new Error('Foto gagal diproses.'))),
          'image/jpeg',
          PHOTO_JPEG_QUALITY
        )
      })

      const qualityCanvas = document.createElement('canvas')
      const qualityScale = Math.min(1, 256 / Math.max(width, height))
      qualityCanvas.width = Math.max(1, Math.round(width * qualityScale))
      qualityCanvas.height = Math.max(1, Math.round(height * qualityScale))
      const qualityContext = qualityCanvas.getContext('2d')
      let quality: ImageQuality = {
        quality: 'fair',
        luminance: 0,
        contrast: 0,
        sharpness: 0,
        reasons: [],
      }
      if (qualityContext) {
        qualityContext.drawImage(canvas, 0, 0, qualityCanvas.width, qualityCanvas.height)
        const pixels = qualityContext.getImageData(0, 0, qualityCanvas.width, qualityCanvas.height)
        quality = assessImageQuality({
          data: pixels.data,
          width: pixels.width,
          height: pixels.height,
          channels: 4,
        })
      }

      const blob = await blobPromise
      const image: CapturedImage = { blob, width, height, size: blob.size }
      if (quality.quality === 'rejected') {
        releasePreview()
        const previewUrl = URL.createObjectURL(blob)
        previewUrlRef.current = previewUrl
        setCaptured({ image, previewUrl, quality })
        setStatus('review')
      } else {
        onCapture(image)
      }
    } catch (caught) {
      captureBusyRef.current = false
      const name = caught instanceof Error ? caught.name : ''
      setError(
        name === 'QuotaExceededError'
          ? 'Memori perangkat penuh. Kosongkan ruang lalu coba lagi atau pakai kamera sistem.'
          : caught instanceof Error
            ? caught.message
            : 'Foto gagal diambil. Coba lagi.'
      )
    } finally {
      setCapturing(false)
    }
  }

  function useCapturedAnyway() {
    if (!captured) return
    const current = captured
    setCaptured(null)
    releasePreview()
    onCapture(current.image)
  }

  const stageStyle: CameraStageStyle = {
    'width': `${stageBox.width}px`,
    'height': `${stageBox.height}px`,
    '--camera-guide-top': `${guideInsets.top}px`,
    '--camera-guide-bottom': `${guideInsets.bottom}px`,
  }
  const compactGuide =
    stageBox.height > 0 && stageBox.height - guideInsets.top - guideInsets.bottom < 250

  return (
    <div
      ref={modalRef}
      className="camera-modal"
      role="dialog"
      aria-modal="true"
      aria-label={documentation ? 'Kamera foto dokumentasi' : `Kamera foto ${sideLabel}`}
      tabIndex={-1}
    >
      <header ref={headRef} className="camera-modal__head">
        <div className="camera-modal__title">
          <span className="field-eyebrow">
            {documentation ? 'Kamera dokumentasi' : 'Kamera dalam aplikasi'}
          </span>
          <strong>{documentation ? 'Foto dokumentasi' : `Foto ${sideLabel}`}</strong>
        </div>
        <button
          type="button"
          className="camera-modal__close"
          onClick={close}
          aria-label="Tutup kamera"
        >
          <X size={20} />
        </button>
      </header>

      <div ref={previewRef} className="camera-preview">
        <div className="camera-stage" style={stageStyle}>
          <video
            ref={videoRef}
            className={`camera-preview__video${status === 'review' ? ' is-hidden' : ''}`}
            playsInline
            muted
            autoPlay
          />
          {status === 'ready' && !documentation && (
            <svg
              className="camera-grid"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <line x1="33.333" y1="0" x2="33.333" y2="100" />
              <line x1="66.667" y1="0" x2="66.667" y2="100" />
              <line x1="0" y1="33.333" x2="100" y2="33.333" />
              <line x1="0" y1="66.667" x2="100" y2="66.667" />
            </svg>
          )}
          {status === 'ready' &&
            !documentation &&
            liveCard.corners &&
            liveCard.frameWidth > 0 &&
            liveCard.frameHeight > 0 && (
              <svg
                className={`camera-card-overlay is-${liveCard.state}`}
                viewBox={`0 0 ${liveCard.frameWidth} ${liveCard.frameHeight}`}
                preserveAspectRatio="xMidYMid meet"
                aria-hidden="true"
              >
                <polygon
                  points={liveCard.corners
                    .map(
                      (point) =>
                        `${point.x * liveCard.frameWidth},${point.y * liveCard.frameHeight}`
                    )
                    .join(' ')}
                />
              </svg>
            )}
          {status === 'ready' && documentation && (
            <div className="camera-guide is-documentation">
              <div className="camera-guide__object">
                <span>Area foto dokumentasi</span>
              </div>
              <p className="camera-guide__hint">
                Foto bersih tanpa kartu acuan. Pastikan barang terlihat jelas, terang, dan tidak
                terpotong agar bisa dipakai untuk promosi atau laporan.
              </p>
            </div>
          )}
          {status === 'ready' && !documentation && (
            <div className={`camera-guide${compactGuide ? ' is-compact' : ''}`}>
              <div className="camera-guide__object">
                <span>Area barang yang diukur</span>
              </div>
              <div
                className={`camera-live-check is-${liveCard.state}`}
                role="status"
                aria-live="polite"
              >
                {liveCard.state === 'pass' ? (
                  <CheckCircle2 size={17} aria-hidden="true" />
                ) : liveCard.state === 'warn' || liveCard.state === 'fail' ? (
                  <AlertTriangle size={17} aria-hidden="true" />
                ) : (
                  <span className="camera-live-check__spinner" aria-hidden="true" />
                )}
                <div>
                  <strong>{liveTitle}</strong>
                  <span>{liveDetail}</span>
                </div>
              </div>
              <p className="camera-guide__hint">
                Letakkan kartu acuan <strong>sejajar/sebidang</strong> dengan sisi barang yang
                diukur — kartu boleh mendatar atau dipegang tegak asal sejajar dan sama jauh dari
                kamera. Jangan taruh kartu di depan atau di belakang barang; kartu dideteksi
                otomatis.
              </p>
            </div>
          )}
          {captured && status === 'review' && (
            <img
              className="camera-preview__still"
              src={captured.previewUrl}
              alt="Pratinjau foto yang baru diambil"
            />
          )}
        </div>
        {status === 'starting' && <div className="camera-preview__status">Membuka kamera…</div>}
        {status === 'error' && (
          <div className="camera-preview__status camera-preview__status--error" role="alert">
            {error}
          </div>
        )}
        {status === 'review' && captured && (
          <div className="camera-review-warning" role="alert">
            <strong>Foto perlu diperiksa</strong>
            <ul>
              {captured.quality.reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {error && status === 'ready' && (
        <div className="field-inline-notice field-inline-notice--error">{error}</div>
      )}

      <div ref={controlsRef} className="camera-controls">
        <div className="camera-actions">
          {status === 'ready' && (
            <button
              type="button"
              className="field-button field-button--primary camera-shutter"
              onClick={() => void capture()}
              disabled={capturing}
            >
              <Camera size={18} /> {capturing ? 'Memproses…' : 'Ambil foto'}
            </button>
          )}
          {status === 'review' && (
            <>
              <button
                type="button"
                className="field-button field-button--primary"
                onClick={useCapturedAnyway}
              >
                Tetap pakai foto ini
              </button>
              <button type="button" className="field-button" onClick={() => void startCamera()}>
                <RefreshCw size={15} /> Ambil ulang
              </button>
            </>
          )}
          <button type="button" className="field-button" onClick={fallback}>
            <ImageIcon size={16} /> Kamera sistem / pilih foto
          </button>
        </div>
      </div>
    </div>
  )
}
