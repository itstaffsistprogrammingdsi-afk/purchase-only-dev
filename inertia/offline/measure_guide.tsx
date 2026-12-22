import { useEffect, useRef, useState } from 'react'
import { Pause, Play, X } from 'lucide-react'
import { useDialogFocus } from './dialog_focus'

const screens = [
  {
    title: 'Pilih target dan foto',
    text: 'Tentukan Barang, Kemasan, atau Bagian set. Ambil foto sesuai bentuk; kartu boleh potret atau mendatar.',
    label: 'Diagram target barang, kemasan, kartu potret, dan kartu mendatar',
  },
  {
    title: 'Letakkan kartu sejajar & sejauh barang',
    text: 'Letakkan kartu pada bidang yang sama dengan sisi barang yang diukur: sejajar dengan sisi itu dan sama jauh dari kamera. Kartu boleh mendatar atau dipegang tegak selama sejajar dengan sisi yang diukur. Jangan letakkan kartu di depan atau di belakang barang. Arahkan kamera tegak lurus.',
    label: 'Animasi HP ditegakkan dengan garis level dan kartu sejajar dengan sisi barang',
  },
  {
    title: 'Tarik garis acuan lalu garis barang',
    text: 'Untuk tiap dimensi, tarik satu garis pada sisi kartu, pilih sisi panjang atau pendek yang benar, lalu garis ujung ke ujung barang. Perbesar foto (zoom) dan geser dengan dua jari atau tombol Geser foto agar ujung garis tepat.',
    label: 'Animasi garis kuning pada kartu lalu garis hijau pada barang',
  },
  {
    title: 'Cek estimasi, lalu pilih set',
    text: 'Hasil garis berstatus estimasi. Pilih ukuran yang dipakai untuk barang; set target lain tetap tersimpan sebagai bukti.',
    label: 'Animasi angka estimasi mengisi kolom barang',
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
          'Pilih Barang, Kemasan, atau Bagian set',
          'Kartu boleh potret atau mendatar',
          'Saran foto: balok = Atas + sisi tegak',
        ]
      : step === 1
        ? [
            'Kartu sejajar dengan sisi barang',
            'Sama jauh dari kamera (bukan di depan/belakang barang)',
            'Kartu boleh mendatar atau tegak asal sejajar',
            'Pegang HP tegak lurus',
          ]
        : step === 2
          ? [
              'Tarik garis pada sisi kartu (kuning)',
              'Pilih sisi panjang atau pendek dengan benar',
              'Perbesar/zoom untuk menempatkan ujung garis presisi',
              'Tarik garis ujung ke ujung barang (hijau)',
            ]
          : ['Hasil garis adalah estimasi', 'Edit angka bila perlu', 'Pilih ukuran untuk barang']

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
        <rect x="14" y="34" width="72" height="66" rx="8" className="guide-box" />
        <rect x="28" y="52" width="38" height="30" rx="4" className="guide-card guide-card--good" />
        <text x="16" y="138" className="guide-caption">
          Barang
        </text>
        <rect
          x="108"
          y="48"
          width="62"
          height="39"
          rx="5"
          className="guide-card guide-card--good"
        />
        <line x1="112" y1="67" x2="164" y2="67" className="guide-level" />
        <rect
          x="182"
          y="30"
          width="38"
          height="58"
          rx="5"
          className="guide-card guide-card--good"
        />
        <line x1="202" y1="36" x2="202" y2="82" className="guide-level" />
        <text x="108" y="126" className="guide-caption">
          Kartu potret
        </text>
        <text x="108" y="141" className="guide-caption">
          atau mendatar
        </text>
        <rect x="262" y="38" width="46" height="62" rx="5" className="guide-box" />
        <line x1="285" y1="48" x2="285" y2="92" className="guide-level" />
        <text x="260" y="138" className="guide-caption">
          Target
        </text>
      </svg>
    )
  }

  if (step === 1) {
    return (
      <svg
        viewBox="0 0 320 160"
        role="img"
        aria-label="Contoh kartu sejajar dengan sisi barang yang benar dan kartu beda bidang yang salah"
      >
        <rect x="18" y="30" width="132" height="94" rx="10" className="guide-box" />
        <rect x="52" y="54" width="92" height="50" rx="6" className="guide-card guide-card--good" />
        <path d="M100 87 l9 9 l17 -19" className="guide-check" />
        <text x="28" y="140" className="guide-caption">
          BENAR: sejajar &amp; sama jauh
        </text>
        <rect x="180" y="58" width="122" height="66" rx="10" className="guide-box" />
        <rect x="156" y="26" width="20" height="70" rx="4" className="guide-card guide-card--bad" />
        <path d="M246 82 l22 22 M268 82 l-22 22" className="guide-cross" />
        <text x="164" y="146" className="guide-caption">
          SALAH: beda bidang / jarak
        </text>
      </svg>
    )
  }

  if (step === 2) {
    return (
      <svg viewBox="0 0 320 160" role="img" aria-label={screens[2].label}>
        <rect x="20" y="30" width="100" height="100" rx="8" className="guide-box" />
        <rect x="36" y="52" width="52" height="34" rx="4" className="guide-card guide-card--good" />
        <line x1="42" y1="70" x2="82" y2="70" className="guide-level" />
        <rect x="180" y="30" width="120" height="100" rx="8" className="guide-box" />
        <line x1="196" y1="72" x2="284" y2="72" className="guide-drag guide-drag--object" />
        <text x="24" y="148" className="guide-caption">
          Garis kartu kuning, garis barang hijau
        </text>
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 320 160" role="img" aria-label={screens[3].label}>
      <text x="24" y="60" className="guide-numbers">
        Estimasi 20 cm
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
  const modalRef = useRef<HTMLDivElement>(null)
  useDialogFocus(modalRef, () => onClose(true))

  return (
    <div
      ref={modalRef}
      className={`measure-guide${paused ? ' is-paused' : ''}${reduced ? ' is-static' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Panduan mengukur dari foto"
      tabIndex={-1}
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
