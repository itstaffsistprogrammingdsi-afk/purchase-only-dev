import { theme as antdTheme, type ThemeConfig } from 'antd'
import { designTokens, fontMono, fontSans, type ThemeMode } from './design_tokens'

export type AppTheme = ThemeMode

/**
 * Satu palet dari design_tokens.ts dipakai Ant Design, shell, dan field CSS.
 * Tidak ada nilai warna yang ditulis ulang di sini.
 */
export function buildTheme(mode: AppTheme): ThemeConfig {
  const dark = mode === 'dark'
  const c = designTokens[mode]

  return {
    algorithm: dark
      ? (token) => {
          const derived = antdTheme.darkAlgorithm(token)
          return {
            ...derived,
            colorPrimary: c.actionBg,
            colorPrimaryHover: c.actionBgHover,
            colorPrimaryActive: c.actionBgHover,
            colorPrimaryText: c.primary,
            colorPrimaryTextHover: c.primaryHover,
            colorPrimaryTextActive: c.primaryHover,
          }
        }
      : antdTheme.defaultAlgorithm,
    token: {
      colorPrimary: c.actionBg,
      colorPrimaryHover: c.actionBgHover,
      colorPrimaryActive: c.primaryHover,
      colorPrimaryBg: c.primarySoft,
      colorPrimaryBgHover: c.primarySoft,
      colorPrimaryBorder: c.primarySoft,
      colorPrimaryBorderHover: c.primary,
      colorInfo: c.info,
      colorSuccess: c.success,
      colorWarning: c.warning,
      colorError: c.danger,
      colorTextBase: c.text,
      colorBgBase: dark ? c.bg : c.surface,
      colorBgLayout: c.bg,
      colorBgContainer: c.surface,
      colorBgElevated: c.surfaceElevated,
      colorBgMask: c.overlay,
      colorBorder: c.border,
      colorBorderSecondary: c.border,
      colorSplit: c.border,
      colorText: c.text,
      colorTextSecondary: c.muted,
      colorTextTertiary: c.subtle,
      colorTextPlaceholder: c.subtle,
      colorTextLightSolid: c.onPrimary,
      colorFillAlter: c.surfaceMuted,
      colorFillSecondary: c.surfaceMuted,
      colorFillTertiary: c.surfaceMuted,
      colorFillQuaternary: c.surfaceMuted,
      borderRadius: 8,
      borderRadiusLG: 12,
      borderRadiusSM: 6,
      controlHeight: 44,
      controlHeightLG: 48,
      controlHeightSM: 44,
      fontFamily: fontSans,
      fontFamilyCode: fontMono,
      fontSize: 15,
      fontSizeSM: 13,
      fontSizeLG: 16,
      lineHeight: 1.55,
      boxShadow: c.shadow,
      boxShadowSecondary: c.shadowSoft,
      wireframe: false,
    },
    components: {
      Layout: {
        bodyBg: c.bg,
        headerBg: c.surface,
        siderBg: c.sidebar,
      },
      Menu: {
        itemBg: 'transparent',
        itemColor: c.sidebarText,
        itemHoverColor: c.sidebarText,
        itemHoverBg: c.sidebarStrong,
        itemSelectedColor: c.sidebarActiveText,
        itemSelectedBg: c.sidebarActiveBg,
        groupTitleColor: c.sidebarMuted,
        darkItemBg: 'transparent',
        darkSubMenuItemBg: 'transparent',
        darkItemColor: c.sidebarText,
        darkItemHoverColor: c.sidebarText,
        darkItemHoverBg: c.sidebarStrong,
        darkItemSelectedColor: c.sidebarActiveText,
        darkItemSelectedBg: c.sidebarActiveBg,
        darkGroupTitleColor: c.sidebarMuted,
        itemHeight: 44,
        itemBorderRadius: 8,
        itemMarginInline: 8,
        itemMarginBlock: 2,
        iconSize: 18,
        collapsedIconSize: 18,
      },
      Button: {
        controlHeight: 44,
        fontWeight: 600,
        contentFontSize: 15,
        primaryShadow: 'none',
        defaultShadow: 'none',
        dangerShadow: 'none',
        primaryColor: c.actionText,
        defaultColor: c.text,
        defaultBorderColor: c.border,
      },
      Input: {
        controlHeight: 44,
        activeShadow: `0 0 0 3px ${c.focusRing}`,
      },
      InputNumber: { controlHeight: 44 },
      Select: { controlHeight: 44, optionSelectedBg: c.primarySoft },
      DatePicker: { controlHeight: 44 },
      Table: {
        headerBg: c.surfaceMuted,
        headerColor: c.muted,
        headerSplitColor: 'transparent',
        rowHoverBg: c.surfaceMuted,
        borderColor: c.border,
        cellPaddingBlock: 14,
        cellPaddingInline: 16,
        footerBg: 'transparent',
        stickyScrollBarBg: c.borderStrong,
      },
      Card: {
        paddingLG: 20,
        borderRadiusLG: 12,
        headerBg: 'transparent',
        colorBgContainer: c.surface,
      },
      Modal: {
        borderRadiusLG: 14,
        paddingContentHorizontalLG: 24,
        contentBg: c.surface,
        headerBg: c.surface,
        footerBg: c.surface,
      },
      Drawer: { paddingLG: 24 },
      Tabs: {
        itemSelectedColor: c.text,
        inkBarColor: c.primary,
        itemHoverColor: c.text,
        horizontalItemGutter: 28,
      },
      Tag: {
        defaultBg: c.surfaceMuted,
        defaultColor: c.muted,
      },
      Pagination: { itemActiveBg: c.primarySoft },
      Alert: { borderRadiusLG: 12 },
      Descriptions: { labelBg: c.surfaceMuted },
    },
  }
}
