import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { App as AntApp, ConfigProvider } from 'antd'
import idID from 'antd/locale/id_ID'
import { applyDesignTokens } from '~/lib/design_tokens'
import { buildTheme, type AppTheme } from '~/lib/theme'

type ThemeContextValue = {
  mode: AppTheme
  setMode: (mode: AppTheme) => void
  toggle: () => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)
const THEME_COOKIE = 'app_theme'
const ONE_YEAR = 60 * 60 * 24 * 365

function initialTheme(): AppTheme {
  if (typeof document === 'undefined') return 'light'
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<AppTheme>(initialTheme)

  useEffect(() => {
    document.documentElement.dataset.theme = mode
    document.documentElement.style.colorScheme = mode
    applyDesignTokens(mode)
    document.cookie = `${THEME_COOKIE}=${mode}; path=/; max-age=${ONE_YEAR}; samesite=lax`
  }, [mode])

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      setMode: setModeState,
      toggle: () => setModeState((current) => (current === 'dark' ? 'light' : 'dark')),
    }),
    [mode]
  )

  return (
    <ThemeContext.Provider value={value}>
      <ConfigProvider locale={idID} theme={buildTheme(mode)}>
        <AntApp>{children}</AntApp>
      </ConfigProvider>
    </ThemeContext.Provider>
  )
}

export function useAppTheme() {
  const context = useContext(ThemeContext)
  if (!context) throw new Error('useAppTheme must be used inside ThemeProvider')
  return context
}
