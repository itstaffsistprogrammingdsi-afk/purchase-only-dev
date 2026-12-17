import { useCallback, useEffect, useRef, useState } from 'react'
import { Camera, Image as ImageIcon, RefreshCw, X } from 'lucide-react'
import { assessImageQuality, type ImageQuality } from '@shared/measure/quality'

type CameraStatus = 'starting' | 'ready' | 'review' | 'error'

type CapturedPhoto = {
  file: File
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
  onCapture,
  onFallback,
  onClose,
}: {
  sideLabel: string
  onCapture: (file: File, quality: ImageQuality) => void
  onFallback: () => void
  onClose: () => void
}) {
  const [status, setStatus] = useState<CameraStatus>('starting')
  const [error, setError] = useState<string | null>(null)
  const [captured, setCaptured] = useState<CapturedPhoto | null>(null)
  const [capturing, setCapturing] = useState(false)
  const [cardOrientation, setCardOrientation] = useState<'landscape' | 'portrait'>('landscape')
  const previewRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const captureAttempt = useRef(0)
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

  const startCamera = useCallback(async () => {
    captureAttempt.current += 1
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
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1600 },
          height: { ideal: 1200 },
        },
      })
      if (captureAttempt.current !== attempt) {
        for (const track of stream.getTracks()) track.stop()
        return
      }
      streamRef.current = stream
      const video = videoRef.current
      if (video) {
        video.srcObject = stream
        await video.play().catch(() => undefined)
      }
      setStatus('ready')
    } catch (caught) {
      if (captureAttempt.current !== attempt) return
      stopStream()
      setStatus('error')
      setError(cameraErrorMessage(caught))
    }
  }, [stopStream, releasePreview])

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
    if (status !== 'ready') return
    const preview = previewRef.current
    const frame = frameRef.current
    if (!preview || !frame) return
    const aspect = cardOrientation === 'portrait' ? 53.98 / 85.6 : 85.6 / 53.98
    const update = () => {
      const rect = preview.getBoundingClientRect()
      if (!(rect.width > 0) || !(rect.height > 0)) return
      const maxWidth = rect.width * 0.44
      const maxHeight = rect.height * 0.34
      let width = maxWidth
      let height = width / aspect
      if (height > maxHeight) {
        height = maxHeight
        width = height * aspect
      }
      frame.style.width = `${Math.round(width)}px`
      frame.style.height = `${Math.round(height)}px`
    }
    update()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null
    observer?.observe(preview)
    window.addEventListener('resize', update)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [cardOrientation, status])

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

  async function capture() {
    const video = videoRef.current
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) {
      setError('Pratinjau kamera belum siap. Tunggu sebentar lalu coba lagi.')
      return
    }
    setCapturing(true)
    setError(null)
    try {
      const canvas = document.createElement('canvas')
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Kamera tidak dapat menyiapkan gambar di perangkat ini.')
      context.drawImage(video, 0, 0, canvas.width, canvas.height)

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (result) => (result ? resolve(result) : reject(new Error('Foto gagal diproses.'))),
          'image/jpeg',
          0.9
        )
      })
      const file = new File([blob], `kamera-${Date.now()}.jpg`, {
        type: 'image/jpeg',
        lastModified: Date.now(),
      })

      const qualityCanvas = document.createElement('canvas')
      const scale = Math.min(1, 256 / Math.max(canvas.width, canvas.height))
      qualityCanvas.width = Math.max(1, Math.round(canvas.width * scale))
      qualityCanvas.height = Math.max(1, Math.round(canvas.height * scale))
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

      if (quality.quality === 'rejected') {
        stopStream()
        releasePreview()
        const previewUrl = URL.createObjectURL(blob)
        previewUrlRef.current = previewUrl
        setCaptured({ file, previewUrl, quality })
        setStatus('review')
      } else {
        stopStream()
        onCapture(file, quality)
      }
    } catch (caught) {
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
    onCapture(current.file, current.quality)
  }

  return (
    <div
      className="camera-modal"
      role="dialog"
      aria-modal="true"
      aria-label={`Kamera foto ${sideLabel}`}
    >
      <header className="camera-modal__head">
        <div className="camera-modal__title">
          <span className="field-eyebrow">Kamera dalam aplikasi</span>
          <strong>Foto {sideLabel}</strong>
        </div>
      </header>

      <div className="camera-preview" ref={previewRef}>
        <video
          ref={videoRef}
          className={`camera-preview__video${status === 'review' ? ' is-hidden' : ''}`}
          playsInline
          muted
          autoPlay
        />
        {status === 'ready' && (
          <div className="camera-guide" aria-hidden="true">
            <div className="camera-guide__object">
              <span>Area barang yang diukur</span>
            </div>
            <div
              ref={frameRef}
              className={`camera-guide__card${
                cardOrientation === 'portrait' ? ' is-portrait' : ''
              }`}
            >
              <span>Kartu acuan</span>
            </div>
            <p className="camera-guide__hint">
              Kartu dan sisi barang harus sebidang — sama jauh dari kamera.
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

      <div className="camera-controls">
        <div className="camera-controls__top">
          {status === 'ready' ? (
            <div className="camera-orientation" role="group" aria-label="Orientasi bingkai kartu">
              <button
                type="button"
                className={`camera-orientation__button${
                  cardOrientation === 'landscape' ? ' is-active' : ''
                }`}
                onClick={() => setCardOrientation('landscape')}
                aria-pressed={cardOrientation === 'landscape'}
              >
                Mendatar
              </button>
              <button
                type="button"
                className={`camera-orientation__button${
                  cardOrientation === 'portrait' ? ' is-active' : ''
                }`}
                onClick={() => setCardOrientation('portrait')}
                aria-pressed={cardOrientation === 'portrait'}
              >
                Potret
              </button>
            </div>
          ) : (
            <span />
          )}
          <button
            type="button"
            className="camera-modal__close"
            onClick={close}
            aria-label="Tutup kamera"
          >
            <X size={20} />
          </button>
        </div>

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
