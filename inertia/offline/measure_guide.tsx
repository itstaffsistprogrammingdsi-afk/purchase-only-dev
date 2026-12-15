import { useEffect, useState } from 'react'
import { Pause, Play, X } from 'lucide-react'

const screens = [
  {
    title: 'Tempel kartu di sisi barang',
    text: 'Kartu harus menempel di sisi yang difoto, bukan tergeletak di meja.',
    label: 'Animasi kartu menempel pada sisi barang',
  },
  {
    title: 'Foto lurus dari depan',
    text: 'Tegakkan HP dan arahkan lurus ke sisi barang. Jarak sekitar 3x tebal barang.',
    label: 'Animasi HP miring lalu ditegakkan dengan garis level',
  },
  {
    title: 'Geser kotak ke kartu, lalu ke barang',
    text: 'Kotak kuning mengikuti tepi kartu. Kotak hijau memuat seluruh barang.',
    label: 'Animasi dua kotak mengikuti kartu lalu barang',
  },
  {
    title: 'Cek hasilnya, lalu Terapkan',
    text: 'Angka bisa diedit sebelum masuk ke kolom item.',
    label: 'Animasi angka dimensi mengisi kolom item',
  },
]

function useReducedMotion() {
  const [reduced, setReduced] = useState(
    () =>
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReduced(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])

  return reduced
}

function StaticSteps({ step }: { step: number }) {
  const items =
    step === 0
      ? [
          'Tempel kartu rata di sisi barang',
          'Jangan biarkan kartu di meja',
          'Pastikan seluruh kartu terlihat',
        ]
      : step === 1
        ? [
            'Pegang HP tegak lurus',
            'Sejajarkan dengan sisi barang',
            'Jarak sekitar 3x tebal barang',
          ]
        : step === 2
          ? [
              'Geser kotak kuning ke tepi kartu',
              'Geser kotak hijau memuat barang',
              'Periksa kedua kotak',
            ]
          : ['Periksa angka lebar dan tinggi', 'Edit bila perlu', 'Tekan Terapkan ke item']

  return (
    <ol className="measure-guide__steps">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ol>
  )
}

function ScreenArt({ step }: { step: number }) {
  if (step === 0) {
    return (
      <svg viewBox="0 0 320 160" role="img" aria-label={screens[0].label}>
        <rect x="24" y="30" width="120" height="100" rx="8" className="guide-box" />
        <rect x="44" y="60" width="44" height="28" rx="4" className="guide-card guide-card--good" />
        <text x="44" y="150" className="guide-caption">
          Benar
        </text>
        <path d="M70 74 l10 10 m0 -10 l-10 10" className="guide-check" />
        <rect x="190" y="30" width="60" height="100" rx="8" className="guide-box" />
        <rect
          x="150"
          y="136"
          width="44"
          height="28"
          rx="4"
          className="guide-card guide-card--bad"
        />
        <text x="206" y="150" className="guide-caption">
          Salah
        </text>
        <path d="M160 120 l30 30 m0 -30 l-30 30" className="guide-cross" />
      </svg>
    )
  }

  if (step === 1) {
    return (
      <svg viewBox="0 0 320 160" role="img" aria-label={screens[1].label}>
        <rect x="216" y="20" width="72" height="120" rx="12" className="guide-phone" />
        <rect x="228" y="34" width="48" height="86" rx="6" className="guide-screen" />
        <line x1="24" y1="80" x2="200" y2="80" className="guide-level" />
        <line x1="80" y1="40" x2="220" y2="120" className="guide-tilt" />
        <text x="24" y="140" className="guide-caption">
          Luruskan dengan garis
        </text>
      </svg>
    )
  }

  if (step === 2) {
    return (
      <svg viewBox="0 0 320 160" role="img" aria-label={screens[2].label}>
        <rect x="20" y="30" width="100" height="100" rx="8" className="guide-box" />
        <rect x="36" y="52" width="52" height="34" rx="4" className="guide-card guide-card--good" />
        <rect x="40" y="56" width="64" height="46" rx="3" className="guide-drag guide-drag--card" />
        <rect x="180" y="30" width="120" height="100" rx="8" className="guide-box" />
        <rect
          x="196"
          y="42"
          width="88"
          height="76"
          rx="3"
          className="guide-drag guide-drag--object"
        />
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 320 160" role="img" aria-label={screens[3].label}>
      <text x="24" y="60" className="guide-numbers">
        200 × 120
      </text>
      <line x1="24" y1="90" x2="120" y2="90" className="guide-arrow" />
      <rect x="150" y="30" width="146" height="100" rx="8" className="guide-form" />
      <rect x="162" y="46" width="80" height="10" rx="3" className="guide-line" />
      <rect x="162" y="66" width="120" height="16" rx="4" className="guide-field" />
      <rect
        x="162"
        y="90"
        width="120"
        height="16"
        rx="4"
        className="guide-field guide-field--fill"
      />
    </svg>
  )
}

export default function MeasureGuide({
  initialScreen = 0,
  onClose,
}: {
  initialScreen?: number
  onClose: (skipped: boolean) => void
}) {
  const [screen, setScreen] = useState(Math.min(3, Math.max(0, initialScreen)))
  const [paused, setPaused] = useState(false)
  const reduced = useReducedMotion()
  const last = screen === screens.length - 1

  return (
    <div
      className={`measure-guide${paused ? ' is-paused' : ''}${reduced ? ' is-static' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Panduan mengukur dari foto"
    >
      <header className="measure-guide__head">
        <div>
          <span className="field-eyebrow">Panduan singkat</span>
          <h2>Ukur dari foto</h2>
        </div>
        <div className="measure-guide__head-actions">
          <button
            type="button"
            className="field-link-button"
            onClick={() => setPaused((current) => !current)}
            aria-label={paused ? 'Lanjutkan animasi' : 'Jeda animasi'}
          >
            {paused ? <Play size={16} /> : <Pause size={16} />}
            {paused ? 'Lanjut' : 'Jeda'}
          </button>
          <button
            type="button"
            className="field-link-button"
            onClick={() => onClose(true)}
            aria-label="Tutup panduan"
          >
            <X size={16} />
          </button>
        </div>
      </header>

      <div className="measure-guide__art">
        <ScreenArt step={screen} />
      </div>

      <div className="measure-guide__copy" aria-live="polite">
        <h3>{screens[screen].title}</h3>
        <p>{screens[screen].text}</p>
        {reduced && <StaticSteps step={screen} />}
      </div>

      <div
        className="measure-guide__dots"
        aria-label={`Layar ${screen + 1} dari ${screens.length}`}
      >
        {screens.map((item, index) => (
          <button
            key={item.title}
            type="button"
            className={`measure-guide__dot${index === screen ? ' is-active' : ''}`}
            onClick={() => setScreen(index)}
            aria-label={`Layar ${index + 1}: ${item.title}`}
            aria-current={index === screen ? 'step' : undefined}
          />
        ))}
      </div>

      <div className="measure-guide__actions">
        <button type="button" className="field-button" onClick={() => onClose(true)}>
          Lewati
        </button>
        <button
          type="button"
          className="field-button field-button--primary"
          onClick={() => (last ? onClose(false) : setScreen((current) => current + 1))}
        >
          {last ? 'Selesai' : 'Lanjut'}
        </button>
      </div>
    </div>
  )
}

/** Animasi mini untuk kartu pilihan bentuk barang. */
export function ShapePreview({ shape }: { shape: 'box' | 'cylinder' | 'sphere' | 'irregular' }) {
  if (shape === 'box') {
    return (
      <svg viewBox="0 0 80 56" className="shape-preview" aria-hidden="true">
        <rect x="8" y="10" width="42" height="34" rx="3" className="shape-preview__box" />
        <rect
          x="30"
          y="16"
          width="42"
          height="34"
          rx="3"
          className="shape-preview__box shape-preview__box--side"
        />
      </svg>
    )
  }

  if (shape === 'cylinder') {
    return (
      <svg viewBox="0 0 80 56" className="shape-preview" aria-hidden="true">
        <ellipse cx="40" cy="14" rx="20" ry="6" className="shape-preview__box" />
        <rect x="20" y="14" width="40" height="30" className="shape-preview__box" />
        <rect x="24" y="10" width="34" height="38" rx="2" className="shape-preview__measure" />
      </svg>
    )
  }

  if (shape === 'sphere') {
    return (
      <svg viewBox="0 0 80 56" className="shape-preview" aria-hidden="true">
        <circle cx="40" cy="28" r="18" className="shape-preview__box" />
        <rect x="22" y="10" width="36" height="36" rx="2" className="shape-preview__measure" />
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 80 56" className="shape-preview" aria-hidden="true">
      <path
        d="M28 12 q12 -6 20 2 q10 4 8 14 q10 8 -2 16 q-12 10 -24 4 q-10 -4 -10 -14 q-6 -10 8 -22"
        className="shape-preview__box"
      />
      <rect x="18" y="8" width="48" height="42" rx="2" className="shape-preview__measure" />
    </svg>
  )
}
