import { theme as antdTheme, type ThemeConfig } from 'antd'

export type AppTheme = 'light' | 'dark'

/**
 * One neutral ramp, one teal stamp accent, and toned-down semantic colours.
 * Kept in a single module so Ant Design, the shell, and the login page all
 * speak the same visual language.
 */
export function buildTheme(mode: AppTheme): ThemeConfig {
  const dark = mode === 'dark'

  return {
    algorithm: dark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
    token: {
      colorPrimary: dark ? '#5bc0a8' : '#176b5b',
      colorInfo: dark ? '#5bc0a8' : '#176b5b',
      colorSuccess: dark ? '#62c694' : '#177a52',
      colorWarning: dark ? '#e5a44c' : '#a85a08',
      colorError: dark ? '#f08b80' : '#b42318',
      colorTextBase: dark ? '#e8ede8' : '#1b211f',
      colorBgBase: dark ? '#0c1110' : '#ffffff',
      colorBgLayout: dark ? '#0e1412' : '#f4f4ef',
      colorBgContainer: dark ? '#151c19' : '#ffffff',
      colorBgElevated: dark ? '#19211d' : '#ffffff',
      colorBorder: dark ? '#2a342f' : '#dfe2dc',
      colorBorderSecondary: dark ? '#222b27' : '#eceee9',
      colorTextSecondary: dark ? '#a8b2ab' : '#5b655f',
      colorTextTertiary: dark ? '#7e8982' : '#7f8881',
      colorTextPlaceholder: dark ? '#8d998f' : '#6e7771',
      colorTextLightSolid: dark ? '#0b1512' : '#ffffff',
      colorFillAlter: dark ? '#111815' : '#f7f7f2',
      colorFillSecondary: dark ? '#1d2622' : '#f1f2ed',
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
        : '0 1px 2px rgba(20, 30, 25, 0.04), 0 16px 40px -28px rgba(20, 30, 25, 0.28)',
      boxShadowSecondary: dark
        ? '0 12px 32px -20px rgba(0,0,0,0.9)'
        : '0 12px 32px -20px rgba(20, 30, 25, 0.24)',
      wireframe: false,
    },
    components: {
      Layout: {
        bodyBg: dark ? '#0e1412' : '#f4f4ef',
        headerBg: dark ? '#111815' : '#ffffff',
        siderBg: dark ? '#080d0b' : '#12221d',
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
        activeShadow: `0 0 0 3px ${dark ? 'rgba(91,192,168,0.18)' : 'rgba(23,107,91,0.14)'}`,
      },
      InputNumber: { controlHeight: 40 },
      Select: { controlHeight: 40, optionSelectedBg: dark ? '#1d2e28' : '#e8f2ee' },
      DatePicker: { controlHeight: 40 },
      Table: {
        headerBg: dark ? '#111815' : '#f7f7f2',
        headerColor: dark ? '#a8b2ab' : '#5b655f',
        headerSplitColor: 'transparent',
        rowHoverBg: dark ? '#18211d' : '#f7f8f4',
        borderColor: dark ? '#222b27' : '#eceee9',
        cellPaddingBlock: 14,
        cellPaddingInline: 16,
        footerBg: 'transparent',
        stickyScrollBarBg: dark ? '#2a342f' : '#d9ddd6',
      },
      Card: {
        paddingLG: 20,
        borderRadiusLG: 14,
        headerBg: 'transparent',
      },
      Modal: { borderRadiusLG: 16, paddingContentHorizontalLG: 24 },
      Drawer: { paddingLG: 24 },
      Tabs: {
        itemSelectedColor: dark ? '#e8ede8' : '#1b211f',
        inkBarColor: dark ? '#5bc0a8' : '#176b5b',
        itemHoverColor: dark ? '#ffffff' : '#1b211f',
        horizontalItemGutter: 28,
      },
      Tag: {
        defaultBg: dark ? '#1d2622' : '#f1f2ed',
        defaultColor: dark ? '#a8b2ab' : '#4c5650',
      },
      Pagination: { itemActiveBg: dark ? '#1d2e28' : '#e8f2ee' },
      Alert: { borderRadiusLG: 12 },
      Descriptions: { labelBg: dark ? '#111815' : '#f7f7f2' },
    },
  }
}
