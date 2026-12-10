import { Moon, Sun } from 'lucide-react'
import { useAppTheme } from '~/theme_provider'

export default function ThemeToggle({ compact = true }: { compact?: boolean }) {
  const { mode, toggle } = useAppTheme()
  const isDark = mode === 'dark'

  return (
    <button
      type="button"
      className={`theme-toggle${compact ? ' theme-toggle--compact' : ''}`}
      onClick={toggle}
      aria-label={isDark ? 'Aktifkan tema terang' : 'Aktifkan tema gelap'}
      title={isDark ? 'Tema terang' : 'Tema gelap'}
    >
      {isDark ? <Sun size={17} /> : <Moon size={17} />}
      {!compact && <span>{isDark ? 'Tema terang' : 'Tema gelap'}</span>}
    </button>
  )
}
