import { theme as antdTheme, type ThemeConfig } from 'antd'
import { designTokens } from './design_tokens'

export type AppTheme = 'light' | 'dark'

/**
 * One neutral ramp, one ink-blue stamp accent, and toned-down semantic colours.
 * Kept in a single module so Ant Design, the shell, and the login page all
 * speak the same visual language.
 */
export function buildTheme(mode: AppTheme): ThemeConfig {
  const dark = mode === 'dark'
  const c = dark ? designTokens.dark : designTokens.light

  return {
    algorithm: dark
      ? (token) => {
          const derived = antdTheme.darkAlgorithm(token)
          return {
            ...derived,
            colorPrimary: c.primary,
            colorPrimaryHover: c.primaryStrong,
            colorPrimaryActive: c.primaryStrong,
            colorPrimaryText: c.primary,
            colorPrimaryTextHover: c.primaryStrong,
            colorPrimaryTextActive: c.primaryStrong,
          }
        }
      : antdTheme.defaultAlgorithm,
    token: {
      colorPrimary: c.primary,
      colorInfo: c.info,
      colorSuccess: c.success,
      colorWarning: c.warning,
      colorError: c.danger,
      colorTextBase: c.ink,
      colorBgBase: dark ? '#14110f' : c.surface,
      colorBgLayout: c.paper,
      colorBgContainer: c.surface,
      colorBgElevated: dark ? '#25201c' : c.surface,
      colorBorder: c.border,
      colorBorderSecondary: c.borderSecondary,
      colorTextSecondary: c.muted,
      colorTextTertiary: c.subtle,
      colorTextPlaceholder: c.subtle,
      colorTextLightSolid: dark ? '#101823' : c.surface,
      colorFillAlter: dark ? '#181512' : '#f7f3eb',
      colorFillSecondary: dark ? '#25201c' : c.surfaceMuted,
      borderRadius: 10,
      borderRadiusLG: 14,
      borderRadiusSM: 8,
      controlHeight: 40,
      controlHeightLG: 44,
      controlHeightSM: 32,
      fontFamily:
        "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
      fontFamilyCode: "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace",
      fontSize: 14,
      fontSizeSM: 12,
      fontSizeLG: 16,
      lineHeight: 1.55,
      boxShadow: dark
        ? '0 1px 0 rgba(255,255,255,0.02), 0 16px 40px -28px rgba(0,0,0,0.9)'
        : '0 1px 2px rgba(33, 27, 24, 0.04), 0 16px 40px -28px rgba(33, 27, 24, 0.28)',
      boxShadowSecondary: dark
        ? '0 12px 32px -20px rgba(0,0,0,0.9)'
        : '0 12px 32px -20px rgba(33, 27, 24, 0.24)',
      wireframe: false,
    },
    components: {
      Layout: {
        bodyBg: dark ? '#14110f' : '#f4f1e9',
        headerBg: dark ? '#181512' : '#fffdf9',
        siderBg: dark ? '#0b1119' : '#141c27',
      },
      Menu: {
        darkItemBg: 'transparent',
        darkSubMenuItemBg: 'transparent',
        darkItemColor: 'rgba(255,255,255,0.66)',
        darkItemHoverColor: '#ffffff',
        darkItemSelectedColor: '#ffffff',
        darkItemSelectedBg: 'rgba(255,255,255,0.10)',
        darkItemHoverBg: 'rgba(255,255,255,0.06)',
        darkGroupTitleColor: 'rgba(255,255,255,0.38)',
        itemHeight: 40,
        itemBorderRadius: 10,
        itemMarginInline: 8,
        itemMarginBlock: 2,
        iconSize: 18,
        collapsedIconSize: 18,
      },
      Button: {
        controlHeight: 40,
        fontWeight: 500,
        primaryShadow: 'none',
        defaultShadow: 'none',
        dangerShadow: 'none',
      },
      Input: {
        controlHeight: 40,
        activeShadow: `0 0 0 3px ${dark ? 'rgba(167,192,224,0.18)' : 'rgba(47,74,109,0.16)'}`,
      },
      InputNumber: { controlHeight: 40 },
      Select: { controlHeight: 40, optionSelectedBg: dark ? '#1c2a3a' : '#e6edf5' },
      DatePicker: { controlHeight: 40 },
      Table: {
        headerBg: dark ? '#181512' : '#f7f3eb',
        headerColor: dark ? '#a89f96' : '#6b625a',
        headerSplitColor: 'transparent',
        rowHoverBg: dark ? '#25201c' : '#f7f3eb',
        borderColor: dark ? '#302a25' : '#e5ded3',
        cellPaddingBlock: 14,
        cellPaddingInline: 16,
        footerBg: 'transparent',
        stickyScrollBarBg: dark ? '#3b332d' : '#d7cfc2',
      },
      Card: {
        paddingLG: 20,
        borderRadiusLG: 14,
        headerBg: 'transparent',
      },
      Modal: { borderRadiusLG: 16, paddingContentHorizontalLG: 24 },
      Drawer: { paddingLG: 24 },
      Tabs: {
        itemSelectedColor: dark ? '#ece6df' : '#211b18',
        inkBarColor: dark ? '#a7c0e0' : '#2f4a6d',
        itemHoverColor: dark ? '#fffdf9' : '#211b18',
        horizontalItemGutter: 28,
      },
      Tag: {
        defaultBg: dark ? '#25201c' : '#f0ece3',
        defaultColor: dark ? '#b8afa5' : '#5e554d',
      },
      Pagination: { itemActiveBg: dark ? '#1c2a3a' : '#e6edf5' },
      Alert: { borderRadiusLG: 12 },
      Descriptions: { labelBg: dark ? '#181512' : '#f7f3eb' },
    },
  }
}
