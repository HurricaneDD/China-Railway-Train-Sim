import { APP_CONFIG } from '../config';

/** 时间设置：现实时间、昼夜更替和手动时间值（Unix 毫秒）。 */
export interface TimeOptions {
  /** 跟随浏览器所在的现实时钟；开启时必然同时开启昼夜更替。 */
  useRealTime: boolean;
  /** 时间自动前进；关闭后时间冻结在所选值。 */
  dayNight: boolean;
  /** 手动时间（Unix 毫秒）。现实时间开启时仅作为关闭后的回退值。 */
  value: number;
}

export type TimeToggle = 'useRealTime' | 'dayNight';

export interface TimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const DAY_MS = 86_400_000;

/** 手动昼夜更替倍率：游戏内一天在 24 个真实分钟内走完（60×）。 */
export function dayNightMultiplier(): number {
  return DAY_MS / (APP_CONFIG.time.dayNightCycleSeconds * 1000);
}

/**
 * 统一时间设置约束：
 * - 使用现实时间时自动开启昼夜更替；
 * - 昼夜更替关闭时使用现实时间必须同时关闭。
 */
export function normalizeTimeOptions(input: Partial<TimeOptions>, now = Date.now()): TimeOptions {
  const useRealTime = input.useRealTime === true;
  const dayNight = useRealTime ? true : input.dayNight === true;
  const value = typeof input.value === 'number' && Number.isFinite(input.value) ? input.value : now;
  return { useRealTime, dayNight, value };
}

/** 从菜单或设置页切换一个开关，并立即应用上面的联动规则。 */
export function toggleTimeOption(current: TimeOptions, key: TimeToggle): TimeOptions {
  if (key === 'useRealTime') {
    const useRealTime = !current.useRealTime;
    return normalizeTimeOptions({
      ...current,
      useRealTime,
      dayNight: useRealTime ? true : current.dayNight,
    });
  }
  const dayNight = !current.dayNight;
  return normalizeTimeOptions({
    ...current,
    dayNight,
    useRealTime: dayNight ? current.useRealTime : false,
  });
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function partsFromDate(value: number | Date): TimeParts {
  const date = value instanceof Date ? value : new Date(value);
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
    hour: date.getHours(),
    minute: date.getMinutes(),
    second: date.getSeconds(),
  };
}

/** 校验并组合年月日时分秒；非法日期（如 2 月 30 日）返回 undefined。 */
export function dateFromParts(parts: TimeParts): Date | undefined {
  const { year, month, day, hour, minute, second } = parts;
  if (![year, month, day, hour, minute, second].every((part) => Number.isInteger(part))) return undefined;
  if (year < APP_CONFIG.time.minYear || year > APP_CONFIG.time.maxYear) return undefined;
  if (month < 1 || month > 12 || day < 1 || day > 31) return undefined;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) return undefined;
  const date = new Date(year, month - 1, day, hour, minute, second, 0);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return undefined;
  return date;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** 顶部菜单用短时钟：HH:mm 或 HH:mm:ss。 */
export function formatClock(value: number, withSeconds = true): string {
  const parts = partsFromDate(value);
  return withSeconds
    ? `${pad(parts.hour)}:${pad(parts.minute)}:${pad(parts.second)}`
    : `${pad(parts.hour)}:${pad(parts.minute)}`;
}

/** 时间设置弹窗和下拉菜单头部用完整本地时间：YYYY-MM-DD HH:mm:ss。 */
export function formatDateTime(value: number): string {
  const parts = partsFromDate(value);
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)} ${pad(parts.hour)}:${pad(parts.minute)}:${pad(parts.second)}`;
}

/**
 * 应用内的时间轴。与列车物理循环解耦：现实时间始终跟随系统时钟；
 * 手动昼夜更替按固定真实时间倍率前进，暂停驾驶不会冻结世界时钟。
 */
export class GameTime {
  useRealTime: boolean;
  dayNight: boolean;
  private currentValue: number;
  private lastTick: number;

  constructor(options: TimeOptions, now = Date.now()) {
    const normalized = normalizeTimeOptions(options, now);
    this.useRealTime = normalized.useRealTime;
    this.dayNight = normalized.dayNight;
    this.currentValue = normalized.useRealTime ? now : normalized.value;
    this.lastTick = now;
  }

  get value(): number {
    return this.currentValue;
  }

  get date(): Date {
    return new Date(this.currentValue);
  }

  /** 只更新模式，不重置时间；开启现实时间会立即对齐系统时钟。 */
  setMode(useRealTime: boolean, dayNight: boolean, now = Date.now()): void {
    const normalized = normalizeTimeOptions({ useRealTime, dayNight, value: this.currentValue }, now);
    this.useRealTime = normalized.useRealTime;
    this.dayNight = normalized.dayNight;
    if (normalized.useRealTime) this.currentValue = now;
    this.lastTick = now;
  }

  /** 将时钟拨到指定时间；手动模式和昼夜更替都从这里继续。 */
  setManualTime(value: number, now = Date.now()): void {
    if (!Number.isFinite(value)) return;
    this.currentValue = value;
    this.lastTick = now;
  }

  /** 推进世界时钟；关闭昼夜更替且未使用现实时间时保持冻结。 */
  tick(now = Date.now()): number {
    const delta = Math.max(0, now - this.lastTick);
    this.lastTick = now;
    if (this.useRealTime) {
      this.currentValue = now;
    } else if (this.dayNight) {
      this.currentValue += delta * dayNightMultiplier();
    }
    return this.currentValue;
  }

  snapshot(): TimeOptions {
    return { useRealTime: this.useRealTime, dayNight: this.dayNight, value: this.currentValue };
  }
}
