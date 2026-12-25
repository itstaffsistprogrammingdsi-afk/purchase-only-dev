import { Link } from '@adonisjs/inertia/react'
import logoMark from '~/assets/brand/logo-mark.png?inline'

export default function Logo({ size = 26, href = '/' }: { size?: number; href?: string }) {
  return (
    <Link
      href={href}
      aria-label="Purchase App"
      className="brand-mark"
      style={{ display: 'inline-flex', color: 'currentColor' }}
    >
      <img
        src={logoMark}
        width={size}
        height={size}
        alt=""
        aria-hidden="true"
        style={{ display: 'block', objectFit: 'contain' }}
      />
    </Link>
  )
}
