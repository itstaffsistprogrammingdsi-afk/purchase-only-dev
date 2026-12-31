export type ThemeMode = 'light' | 'dark'

export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'accent'

export type TonePair = {
  bg: string
  fg: string
}

export type DesignTokenSet = {
  bg: string
  surface: string
  surfaceElevated: string
  surfaceMuted: string
  text: string
  textSecondary: string
  muted: string
  subtle: string
  border: string
  borderStrong: string
  primary: string
  primaryHover: string
  primarySoft: string
  onPrimary: string
  actionBg: string
  actionBgHover: string
  actionText: string
  actionBorder: string
  onDanger: string
  success: string
  warning: string
  danger: string
  info: string
  focusRing: string
  overlay: string
  sidebar: string
  sidebarStrong: string
  sidebarText: string
  sidebarMuted: string
  sidebarActiveBg: string
  sidebarActiveText: string
  shadow: string
  shadowSoft: string
  tones: Record<StatusTone, TonePair>
}

export const fontSans =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Noto Sans', 'Liberation Sans', 'DejaVu Sans', Arial, sans-serif"
export const fontMono =
  "ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Noto Sans Mono', 'Liberation Mono', monospace"
export const designTokens: Record<ThemeMode, DesignTokenSet> = {
  light: {
    bg: '#E7ECE9',
    surface: '#FCFDFB',
    surfaceElevated: '#FFFFFF',
    surfaceMuted: '#DCE5E0',
    text: '#0E1A17',
    textSecondary: '#2F403B',
    muted: '#4F615B',
    subtle: '#566A63',
    border: '#C9D5D0',
    borderStrong: '#ADBDB7',
    primary: '#0B6E62',
    primaryHover: '#08594F',
    primarySoft: '#D3ECE5',
    onPrimary: '#FFFFFF',
    actionBg: '#B4E1D4',
    actionBgHover: '#9FD8C8',
    actionText: '#053B34',
    actionBorder: '#86CBB9',
    onDanger: '#FFFFFF',
    success: '#1C7A49',
    warning: '#9A5B0B',
    danger: '#B42318',
    info: '#1B4F9C',
    focusRing: 'rgba(11, 110, 98, 0.35)',
    overlay: 'rgba(8, 18, 15, 0.55)',
    sidebar: '#FCFDFB',
    sidebarStrong: '#EDF2F0',
    sidebarText: '#2F403B',
    sidebarMuted: '#4F615B',
    sidebarActiveBg: '#D3ECE5',
    sidebarActiveText: '#0B6E62',
    shadow: '0 1px 2px rgba(11, 24, 20, 0.08), 0 14px 30px -24px rgba(11, 24, 20, 0.32)',
    shadowSoft: '0 6px 18px -16px rgba(11, 24, 20, 0.28)',
    tones: {
      neutral: { bg: '#DCE5E0', fg: '#3E4E49' },
      info: { bg: '#D9E6F8', fg: '#1B4F9C' },
      success: { bg: '#D6EFDF', fg: '#14603A' },
      warning: { bg: '#F7E9CF', fg: '#7A4708' },
      danger: { bg: '#F9DDDA', fg: '#8F1D15' },
      accent: { bg: '#D3ECE5', fg: '#0B6459' },
    },
  },
  dark: {
    bg: '#0B1513',
    surface: '#111E1B',
    surfaceElevated: '#162622',
    surfaceMuted: '#172A25',
    text: '#EAF3EF',
    textSecondary: '#C7D6D0',
    muted: '#96ACA5',
    subtle: '#8FA59E',
    border: '#23362F',
    borderStrong: '#334B43',
    primary: '#36D6C0',
    primaryHover: '#5FE5D0',
    primarySoft: '#12332D',
    onPrimary: '#05211C',
    actionBg: '#A8DCCF',
    actionBgHover: '#BCE6DC',
    actionText: '#05211C',
    actionBorder: '#7EC8B8',
    onDanger: '#2B0B08',
    success: '#5BE39B',
    warning: '#F6C451',
    danger: '#FF8A7E',
    info: '#8DB8FF',
    focusRing: 'rgba(54, 214, 192, 0.45)',
    overlay: 'rgba(0, 0, 0, 0.66)',
    sidebar: '#111E1B',
    sidebarStrong: '#172A25',
    sidebarText: '#C7D6D0',
    sidebarMuted: '#96ACA5',
    sidebarActiveBg: '#12332D',
    sidebarActiveText: '#36D6C0',
    shadow: '0 1px 0 rgba(255, 255, 255, 0.02), 0 16px 40px -28px rgba(0, 0, 0, 0.85)',
    shadowSoft: '0 10px 30px -24px rgba(0, 0, 0, 0.8)',
    tones: {
      neutral: { bg: '#1A2C27', fg: '#B6C8C1' },
      info: { bg: '#13213A', fg: '#8DB8FF' },
      success: { bg: '#12281E', fg: '#5BE39B' },
      warning: { bg: '#2B2213', fg: '#F6C451' },
      danger: { bg: '#2E1815', fg: '#FF8A7E' },
      accent: { bg: '#122B25', fg: '#7CEBDD' },
    },
  },
}

/**
 * Nama custom property mengikuti variabel CSS yang sudah dipakai di app.css
 * dan field CSS, sehingga satu palet di atas menjadi sumber untuk keduanya.
 */
export function cssVariables(mode: ThemeMode): Record<string, string> {
  const c = designTokens[mode]
  const t = c.tones
  return {
    '--sans': fontSans,
    '--mono': fontMono,
    '--paper': c.bg,
    '--paper-2': c.surfaceMuted,
    '--card': c.surface,
    '--surface': c.surface,
    '--surface-2': c.surfaceMuted,
    '--ink': c.text,
    '--ink-2': c.textSecondary,
    '--muted': c.muted,
    '--subtle': c.subtle,
    '--line': c.border,
    '--line-2': c.borderStrong,
    '--sidebar': c.sidebar,
    '--sidebar-2': c.sidebarStrong,
    '--sidebar-text': c.sidebarText,
    '--sidebar-muted': c.sidebarMuted,
    '--sidebar-active-bg': c.sidebarActiveBg,
    '--sidebar-active-text': c.sidebarActiveText,
    '--accent': c.primary,
    '--accent-strong': c.primaryHover,
    '--accent-soft': c.primarySoft,
    '--on-accent': c.onPrimary,
    '--action-bg': c.actionBg,
    '--action-bg-hover': c.actionBgHover,
    '--action-text': c.actionText,
    '--action-border': c.actionBorder,
    '--on-danger': c.onDanger,
    '--danger': c.danger,
    '--success': c.success,
    '--warning': c.warning,
    '--info': c.info,
    '--focus': c.focusRing,
    '--overlay': c.overlay,
    '--shadow': c.shadow,
    '--shadow-soft': c.shadowSoft,
    '--tone-neutral-bg': t.neutral.bg,
    '--tone-neutral-fg': t.neutral.fg,
    '--tone-info-bg': t.info.bg,
    '--tone-info-fg': t.info.fg,
    '--tone-success-bg': t.success.bg,
    '--tone-success-fg': t.success.fg,
    '--tone-warning-bg': t.warning.bg,
    '--tone-warning-fg': t.warning.fg,
    '--tone-danger-bg': t.danger.bg,
    '--tone-danger-fg': t.danger.fg,
    '--tone-accent-bg': t.accent.bg,
    '--tone-accent-fg': t.accent.fg,
  }
}
