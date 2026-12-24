import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/config';
import {
  isThemeMode, resolveTheme, themeMetaColor, THEME_META_COLORS, THEME_MODES,
} from '../src/core/theme';

describe('界面主题模式', () => {
  it('只接受 system / light / dark 三种偏好', () => {
    expect(isThemeMode('system')).toBe(true);
    expect(isThemeMode('light')).toBe(true);
    expect(isThemeMode('dark')).toBe(true);
    expect(isThemeMode('auto')).toBe(false);
    expect(isThemeMode(undefined)).toBe(false);
    expect(isThemeMode(null)).toBe(false);
  });

  it('默认跟随系统外观', () => {
    expect(DEFAULT_SETTINGS.theme).toBe('system');
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
  });

  it('固定浅色/深色时忽略系统外观', () => {
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('light', false)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
    expect(resolveTheme('dark', true)).toBe('dark');
  });

  it('三种偏好都有设置面板文案，且默认项排在最前', () => {
    expect(THEME_MODES.map(mode => mode.id)).toEqual(['system', 'light', 'dark']);
    expect(THEME_MODES.every(mode => mode.name && mode.detail)).toBe(true);
  });

  it('theme-color 与主题令牌背景一致', () => {
    expect(themeMetaColor('dark')).toBe(THEME_META_COLORS.dark);
    expect(themeMetaColor('light')).toBe(THEME_META_COLORS.light);
    expect(themeMetaColor('light')).toBe('#ffffff');
    expect(themeMetaColor('dark')).toBe('#101210');
  });
});
