import { useEffect, useState } from 'react'
import { ImageIcon } from 'lucide-react'
import { API_BASE, NATIVE_APP, readToken } from './runtime'

/**
 * URL media server: `/uploads/...` publik atau `/api/purchasing/...` untuk
 * foto capture. Di APK origin aset lokal, jadi path harus absolut ke server
 * dan route capture dipetakan ke prefix mobile.
 */
export function resolveMediaUrl(path: string | null | undefined) {
  if (!path) return ''
  if (/^(https?:|data:|blob:)/i.test(path)) return path
  let normalized = path.startsWith('/') ? path : `/${path}`
  if (NATIVE_APP && normalized.startsWith('/api/purchasing/')) {
    normalized = normalized.replace('/api/purchasing/', '/api/mobile/')
  }
  return `${API_BASE}${normalized}`
}

function isProtectedMediaPath(path: string) {
  return path.startsWith('/api/')
}

type ProtectedMediaState = {
  src: string
  url?: string
  failed?: boolean
}

export default function ProductThumb({
  src,
  alt,
  className,
}: {
  src?: string | null
  alt?: string
  className?: string
}) {
  const [failedSrc, setFailedSrc] = useState('')
  const [protectedMedia, setProtectedMedia] = useState<ProtectedMediaState>({ src: '' })

  useEffect(() => {
    if (!src || !isProtectedMediaPath(src)) return
    let active = true
    let objectUrl = ''
    const headers: Record<string, string> = { Accept: 'image/*' }
    if (NATIVE_APP) {
      const token = readToken()
      if (token) headers.Authorization = `Bearer ${token}`
    }
    fetch(resolveMediaUrl(src), {
      headers,
      credentials: NATIVE_APP ? 'omit' : 'same-origin',
    })
      .then((response) => {
        if (!response.ok) throw new Error('Gagal memuat gambar')
        return response.blob()
      })
      .then((blob) => {
        if (!active) return
        objectUrl = URL.createObjectURL(blob)
        setProtectedMedia({ src, url: objectUrl })
      })
      .catch(() => {
        if (active) setProtectedMedia({ src, failed: true })
      })

    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [src])

  const classes = `product-thumb${className ? ` ${className}` : ''}`
  const protectedMediaReady =
    Boolean(src) && isProtectedMediaPath(src ?? '') && protectedMedia.src === src
  const imageUrl = !src
    ? ''
    : isProtectedMediaPath(src)
      ? protectedMediaReady
        ? (protectedMedia.url ?? '')
        : ''
      : resolveMediaUrl(src)
  const failed = !src || failedSrc === src || (protectedMediaReady && protectedMedia.failed)

  if (failed || !imageUrl) {
    return (
      <span
        className={`${classes} product-thumb--empty`}
        role="img"
        aria-label={alt ? `Foto ${alt} belum tersedia` : 'Foto belum tersedia'}
      >
        <ImageIcon size={16} strokeWidth={1.6} aria-hidden="true" />
      </span>
    )
  }

  return (
    <img
      className={classes}
      src={imageUrl}
      alt={alt ? `Foto ${alt}` : ''}
      loading="lazy"
      onError={() => setFailedSrc(src ?? '')}
    />
  )
}
