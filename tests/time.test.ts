import { describe, expect, it } from 'vitest';
import {
  dateFromParts, dayNightMultiplier, formatClock, formatDateTime, GameTime,
  normalizeTimeOptions, partsFromDate, toggleTimeOption,
} from '../src/core/time';

describe('时间设置联动', () => {
  it('使用现实时间时自动开启昼夜更替', () => {
    const next = normalizeTimeOptions({ useRealTime: true, dayNight: false, value: 1000 });
    expect(next.useRealTime).toBe(true);
    expect(next.dayNight).toBe(true);
  });

  it('昼夜更替关闭时使用现实时间必须关闭', () => {
    const next = normalizeTimeOptions({ useRealTime: true, dayNight: false, value: 1000 }, 5000);
    expect(next.useRealTime).toBe(true);
    expect(next.dayNight).toBe(true);

    const toggled = toggleTimeOption(next, 'dayNight');
    expect(toggled.dayNight).toBe(false);
    expect(toggled.useRealTime).toBe(false);
  });

  it('从菜单切换现实时间会同时打开昼夜更替', () => {
    const toggled = toggleTimeOption({ useRealTime: false, dayNight: false, value: 1000 }, 'useRealTime');
    expect(toggled).toMatchObject({ useRealTime: true, dayNight: true });
  });

  it('只开启昼夜更替不会强制使用现实时间', () => {
    const toggled = toggleTimeOption({ useRealTime: false, dayNight: false, value: 1000 }, 'dayNight');
    expect(toggled).toMatchObject({ useRealTime: false, dayNight: true });
  });

  it('关闭使用现实时间时保留昼夜更替状态', () => {
    const toggled = toggleTimeOption({ useRealTime: true, dayNight: true, value: 1000 }, 'useRealTime');
    expect(toggled).toMatchObject({ useRealTime: false, dayNight: true });
  });
});

describe('世界时钟', () => {
  it('现实时间严格跟随系统时钟', () => {
    const clock = new GameTime({ useRealTime: true, dayNight: true, value: 1000 }, 10_000);
    expect(clock.value).toBe(10_000);
    expect(clock.tick(25_000)).toBe(25_000);
  });

  it('手动昼夜更替按 60× 前进', () => {
    expect(dayNightMultiplier()).toBe(60);
    const clock = new GameTime({ useRealTime: false, dayNight: true, value: 1000 }, 10_000);
    expect(clock.tick(11_000)).toBe(1000 + 1000 * 60);
  });

  it('关闭昼夜更替后时间冻结', () => {
    const clock = new GameTime({ useRealTime: false, dayNight: false, value: 1000 }, 10_000);
    expect(clock.tick(99_000)).toBe(1000);
    clock.setMode(false, true, 99_000);
    expect(clock.tick(100_000)).toBe(1000 + 1000 * 60);
  });

  it('关闭现实时间后从当前时刻继续，可手动拨钟', () => {
    const clock = new GameTime({ useRealTime: true, dayNight: true, value: 0 }, 10_000);
    clock.tick(12_000);
    clock.setMode(false, true, 12_500);
    clock.setManualTime(50_000, 12_500);
    expect(clock.value).toBe(50_000);
    expect(clock.tick(13_500)).toBe(50_000 + 1000 * 60);
  });
});

describe('年月日时分秒', () => {
  it('校验闰年与非法日期', () => {
    expect(dateFromParts({ year: 2024, month: 2, day: 29, hour: 12, minute: 0, second: 0 })).toBeInstanceOf(Date);
    expect(dateFromParts({ year: 2023, month: 2, day: 29, hour: 12, minute: 0, second: 0 })).toBeUndefined();
    expect(dateFromParts({ year: 2026, month: 4, day: 31, hour: 0, minute: 0, second: 0 })).toBeUndefined();
    expect(dateFromParts({ year: 2026, month: 1, day: 1, hour: 24, minute: 0, second: 0 })).toBeUndefined();
  });

  it('格式化输出本地时间', () => {
    const date = new Date(2026, 10, 29, 8, 5, 7);
    expect(partsFromDate(date)).toEqual({ year: 2026, month: 11, day: 29, hour: 8, minute: 5, second: 7 });
    expect(formatClock(date.getTime(), false)).toBe('08:05');
    expect(formatClock(date.getTime())).toBe('08:05:07');
    expect(formatDateTime(date.getTime())).toBe('2026-11-29 08:05:07');
  });
});
