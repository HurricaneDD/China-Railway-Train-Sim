/**
 * 界面主题（深色 / 浅色）的模式解析与 DOM 应用。
 *
 * 设置里保存的是用户偏好：
 * - `system`：跟随操作系统外观，默认值；
 * - `light` / `dark`：固定浅色或深色。
 *
 * 设计令牌位于 src/theme.css，由 `<html data-theme="light|dark">` 切换。
 * 本模块只处理偏好与解析结果，不包含任何具体配色，便于单元测试。
 */

export type ThemeMode = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export interface ThemeModeOption {
  id: ThemeMode;
  name: string;
  detail: string;
}

/** 设置面板中的显示顺序与文案。 */
export const THEME_MODES: readonly ThemeModeOption[] = [
  { id: 'system', name: '跟随系统', detail: '根据操作系统外观自动切换深色或浅色' },
  { id: 'light', name: '浅色', detail: '浅色面板与深色文字' },
  { id: 'dark', name: '深色', detail: '深色面板与浅色文字' },
];

export const SYSTEM_DARK_QUERY = '(prefers-color-scheme: dark)';

/** 深色主题对应的浏览器地址栏/状态栏颜色，与 theme.css 的 --bg 一致。 */
export const THEME_META_COLORS: Readonly<Record<ResolvedTheme, string>> = {
  dark: '#101210',
  light: '#ffffff',
};

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'system' || value === 'light' || value === 'dark';
}

/** 把用户偏好解析为实际主题；system 模式读取系统是否偏好深色。 */
export function resolveTheme(mode: ThemeMode, systemPrefersDark: boolean): ResolvedTheme {
  if (mode === 'light') return 'light';
  if (mode === 'dark') return 'dark';
  return systemPrefersDark ? 'dark' : 'light';
}

export function themeMetaColor(theme: ResolvedTheme): string {
  return THEME_META_COLORS[theme];
}

/** 系统当前是否偏好深色；无 matchMedia（测试/旧环境）时按深色处理。 */
export function systemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return window.matchMedia(SYSTEM_DARK_QUERY).matches;
}

/**
 * 把解析后的主题写入 DOM：`data-theme` 驱动 theme.css 的令牌覆盖，
 * `color-scheme` 让原生控件（滚动条、表单、日期控件）一并切换。
 */
export function applyTheme(theme: ResolvedTheme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themeMetaColor(theme));
}

/** 解析并应用设置中的主题偏好，返回实际生效的主题。 */
export function applyThemeMode(mode: ThemeMode, prefersDark = systemPrefersDark()): ResolvedTheme {
  const theme = resolveTheme(mode, prefersDark);
  applyTheme(theme);
  return theme;
}
