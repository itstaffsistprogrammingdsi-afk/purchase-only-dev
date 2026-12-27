import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import { Camera, Image as ImageIcon, RefreshCw, X } from 'lucide-react'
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

type CameraResizeMode = 'none' | 'crop-and-scale'
type CameraVideoConstraints = MediaTrackConstraints & {
  resizeMode?: { ideal?: CameraResizeMode } | { exact?: CameraResizeMode }
}

type CameraStageStyle = CSSProperties & {
  '--camera-guide-top': string
  '--camera-guide-bottom': string
}

function requestCameraStream(
  video: CameraVideoConstraints,
  timeoutMs: number
): Promise<MediaStream> {
  return new Promise((resolve, reject) => {
    let settled = false
    const timer = window.setTimeout(() => {
      if (settled) return
      settled = true
      const timeout = new Error('Kamera lambat merespons.')
      timeout.name = 'CameraTimeoutError'
      reject(timeout)
    }, timeoutMs)

    navigator.mediaDevices
      .getUserMedia({ audio: false, video })
      .then((stream) => {
        if (settled) {
          for (const track of stream.getTracks()) track.stop()
          return
        }
        settled = true
        window.clearTimeout(timer)
        resolve(stream)
      })
      .catch((caught) => {
        if (settled) return
        settled = true
        window.clearTimeout(timer)
        reject(caught)
      })
  })
}

async function cameraTimeoutMs() {
  try {
    const permission = await navigator.permissions?.query({
      name: 'camera' as PermissionName,
    })
    // Saat izin pertama kali diminta, beri waktu pengguna menjawab dialog.
    return permission?.state === 'prompt' ? 12000 : 4500
  } catch {
    return 7000
  }
}

function waitForVideoMetadata(video: HTMLVideoElement) {
  if (video.readyState >= 1 && video.videoWidth > 0) return Promise.resolve()
  return new Promise<void>((resolve) => {
    let settled = false
    let timer = 0
    const finish = () => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      video.removeEventListener('loadedmetadata', finish)
      video.removeEventListener('playing', finish)
      resolve()
    }
    timer = window.setTimeout(finish, 2000)
    video.addEventListener('loadedmetadata', finish, { once: true })
    video.addEventListener('playing', finish, { once: true })
    void video.play().catch(finish)
  })
}

async function openCameraStream() {
  const timeoutMs = await cameraTimeoutMs()
  const candidates: CameraVideoConstraints[] = [
    {
      facingMode: { ideal: 'environment' },
      width: { ideal: 1280 },
      height: { ideal: 960 },
      resizeMode: { ideal: 'none' },
    },
    { facingMode: { ideal: 'environment' } },
    {},
  ]
  let lastError: unknown
  for (const [index, video] of candidates.entries()) {
    try {
      const stream = await requestCameraStream(video, index === 0 ? timeoutMs : 2500)
      const track = stream.getVideoTracks()[0]
      const settings = track?.getSettings?.() as { resizeMode?: string } | undefined
      // Coba hilangkan crop-and-scale tanpa menutup/membuka kamera ulang.
      if (index === 0 && settings?.resizeMode === 'crop-and-scale') {
        void track
          .applyConstraints({ resizeMode: { ideal: 'none' } } as MediaTrackConstraints)
          .catch(() => undefined)
      }
      return stream
    } catch (caught) {
      lastError = caught
      const name = caught instanceof DOMException ? caught.name : ''
      const errorName = caught instanceof Error ? caught.name : ''
      if (errorName === 'CameraTimeoutError') break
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
  if (caught instanceof Error && caught.name === 'CameraTimeoutError') {
    return 'Kamera lambat merespons. Coba lagi atau pakai kamera sistem / pilih foto.'
  }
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
  onCapture,
  onFallback,
  onClose,
}: {
  sideLabel: string
  onCapture: (image: CapturedImage) => void
  onFallback: () => void
  onClose: () => void
}) {
  const sideKey = sideLabel.trim().toLowerCase()
  const [status, setStatus] = useState<CameraStatus>('starting')
  const [error, setError] = useState<string | null>(null)
  const [captured, setCaptured] = useState<CapturedPhoto | null>(null)
  const [capturing, setCapturing] = useState(false)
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
        await waitForVideoMetadata(video)
        if (captureAttempt.current !== attempt) {
          stopStream()
          return
        }
        syncFrameAspect()
      }
      if (captureAttempt.current !== attempt) return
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
  const guideHint = sideKey.includes('penggaris')
    ? 'Letakkan penggaris di samping barang agar skala terlihat. Foto bersifat opsional; pengukuran resmi dilakukan di gudang.'
    : 'Pastikan barang terlihat jelas, terang, dan tidak terpotong. Foto bersifat opsional dan tidak ada format yang wajib.'

  return (
    <div
      ref={modalRef}
      className="camera-modal"
      role="dialog"
      aria-modal="true"
      aria-label={`Kamera foto ${sideLabel}`}
      tabIndex={-1}
    >
      <header ref={headRef} className="camera-modal__head">
        <div className="camera-modal__title">
          <span className="field-eyebrow">Kamera foto</span>
          <strong>{`Foto ${sideLabel}`}</strong>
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
          {status === 'ready' && (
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
          {status === 'ready' && (
            <div className="camera-guide">
              <div className="camera-guide__object">
                <span>{`Area foto ${sideLabel}`}</span>
              </div>
              <p className="camera-guide__hint">{guideHint}</p>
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
        {status === 'starting' && (
          <div className="camera-preview__status">Membuka kamera… Izinkan kamera bila diminta.</div>
        )}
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
          {status === 'error' && (
            <button
              type="button"
              className="field-button field-button--primary"
              onClick={() => void startCamera()}
            >
              <RefreshCw size={15} /> Coba lagi
            </button>
          )}
          <button type="button" className="field-button" onClick={fallback}>
            <ImageIcon size={16} /> Kamera sistem / pilih foto
          </button>
        </div>
      </div>
    </div>
  )
}
