/**
 * 地图/地形诊断日志。
 *
 * 仅保存在当前页面的内存中，用于地图服务或 Cesium 渲染出错时一键复制给开发者排查。
 * 输出前会隐藏 URL 查询参数中的访问令牌与 JWT；不使用 Token 作为日志标识。
 */
export type DiagnosticLevel = 'info' | 'warn' | 'error';

export interface DiagnosticEntry {
  /** Unix epoch milliseconds. */
  at: number;
  level: DiagnosticLevel;
  source: string;
  message: string;
  detail?: string;
}

const MAX_ENTRIES = 160;
const MAX_MESSAGE_LENGTH = 1000;
const MAX_DETAIL_LENGTH = 6000;
const entries: DiagnosticEntry[] = [];
const listeners = new Set<() => void>();
let captureInstalled = false;

function clip(value: string, maximum: number): string {
  return value.length > maximum ? `${value.slice(0, maximum)}\n…（已截断）` : value;
}

/** 隐藏可能随请求 URL 或错误文本一起进入日志的访问令牌。 */
export function redactDiagnosticText(value: string): string {
  return value
    .replace(/([?&](?:access_token|token|api_key|key|signature|sig|auth)=)[^&\s"'<>#]+/gi, '$1***')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, 'jwt-***')
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1***');
}

function stringifySafely(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return String(value);
  if (typeof value !== 'object') return String(value);
  const seen = new WeakSet<object>();
  try {
    return JSON.stringify(value, (_key, item: unknown) => {
      if (typeof item === 'object' && item !== null) {
        if (seen.has(item)) return '[Circular]';
        seen.add(item);
      }
      return item instanceof Error
        ? `${item.name}: ${item.message}${item.stack ? `\n${item.stack}` : ''}`
        : item;
    }, 2) ?? String(value);
  } catch {
    return Object.prototype.toString.call(value);
  }
}

/** 将 Error、Cesium 的 RequestErrorEvent 或普通对象转为可读详情。 */
export function describeDiagnosticError(value: unknown): string {
  if (value instanceof Error) {
    return `${value.name}: ${value.message}${value.stack ? `\n${value.stack}` : ''}`;
  }
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const name = typeof record.name === 'string' ? record.name : '';
    const message = typeof record.message === 'string' ? record.message : '';
    const lines: string[] = [];
    if (message) lines.push(name && !message.startsWith(`${name}:`) ? `${name}: ${message}` : message);
    else if (name) lines.push(name);
    for (const field of ['statusCode', 'status'] as const) {
      if (typeof record[field] === 'number') lines.push(`HTTP ${record[field]}`);
    }
    if (typeof record.response === 'string' && record.response.trim()) {
      lines.push(`响应: ${record.response.slice(0, 1000)}`);
    }
    if (lines.length) {
      if (typeof record.stack === 'string' && record.stack.trim()) lines.push(record.stack);
      else if (message) lines.push(stringifySafely(record).slice(0, 2000));
      return lines.join('\n');
    }
    const constructorName = typeof (value as { constructor?: { name?: unknown } }).constructor?.name === 'string'
      ? (value as { constructor: { name: string } }).constructor.name
      : '';
    const fallback = stringifySafely(value);
    // 例如 Cesium RequestErrorEvent：字段可能都是 undefined，但 toString() 仍有“Request has failed.”。
    if (fallback === '{}' || fallback === '[object Object]') {
      const asString = String(value);
      if (asString && asString !== '[object Object]') {
        return constructorName && constructorName !== 'Object' ? `${constructorName}: ${asString}` : asString;
      }
      if (constructorName && constructorName !== 'Object') return `${constructorName}: 请求失败（无更多信息）`;
    }
    return fallback;
  }
  return stringifySafely(value);
}

/** 追加一条诊断事件；最多保留最近 160 条。detail 可以是 Error。 */
export function addDiagnostic(level: DiagnosticLevel, source: string, message: string, detail?: unknown): void {
  const entry: DiagnosticEntry = {
    at: Date.now(),
    level,
    source,
    message: clip(redactDiagnosticText(String(message)), MAX_MESSAGE_LENGTH),
  };
  if (detail !== undefined) {
    const text = typeof detail === 'string' ? detail : describeDiagnosticError(detail);
    if (text) entry.detail = clip(redactDiagnosticText(text), MAX_DETAIL_LENGTH);
  }
  entries.push(entry);
  if (entries.length > MAX_ENTRIES) entries.splice(0, entries.length - MAX_ENTRIES);
  for (const listener of listeners) {
    try { listener(); } catch { /* 诊断监听不能中断业务 */ }
  }
}

export function getDiagnosticEntries(): readonly DiagnosticEntry[] {
  return entries.map((entry) => ({ ...entry }));
}

export function clearDiagnostics(): void {
  entries.length = 0;
  for (const listener of listeners) {
    try { listener(); } catch { /* ignore */ }
  }
}

/** 地图状态栏打开日志时订阅新增事件；回调异常不会影响地图。 */
export function subscribeDiagnostics(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function environmentLines(): string[] {
  const lines: string[] = [];
  lines.push(`生成时间: ${new Date().toISOString()}`);
  if (typeof location !== 'undefined') lines.push(`页面: ${redactDiagnosticText(location.href)}`);
  if (typeof navigator !== 'undefined') {
    lines.push(`网络: ${navigator.onLine === false ? '离线' : '在线'}`);
    lines.push(`语言: ${navigator.language || '未知'}`);
    if (navigator.userAgent) lines.push(`浏览器: ${navigator.userAgent}`);
  }
  if (typeof window !== 'undefined') {
    lines.push(`视口: ${window.innerWidth}×${window.innerHeight}，DPR ${window.devicePixelRatio}`);
    if (typeof document !== 'undefined') lines.push(`页面可见性: ${document.visibilityState}`);
  }
  try {
    lines.push(`时区: ${Intl.DateTimeFormat().resolvedOptions().timeZone}`);
  } catch {
    /* 环境不提供时区时省略。 */
  }
  lines.push(`运行模式: ${import.meta.env.MODE}`);
  return lines;
}

/** 生成可直接粘贴到问题反馈中的纯文本日志。 */
export function formatDiagnosticText(): string {
  const lines = [
    '国铁列车驾驶模拟器 · 地图诊断日志',
    ...environmentLines(),
    '',
    '== 最近事件 ==',
  ];
  if (!entries.length) lines.push('（暂无地图事件）');
  for (const entry of entries) {
    lines.push(`[${new Date(entry.at).toISOString()}] [${entry.level.toUpperCase()}] [${entry.source}] ${entry.message}`);
    if (entry.detail) {
      for (const detailLine of entry.detail.split(/\r?\n/)) lines.push(`  ${detailLine}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

/** 一键复制诊断日志；Clipboard API 不可用时退回隐藏 textarea。 */
export async function copyDiagnosticsText(): Promise<boolean> {
  const text = formatDiagnosticText();
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* 非安全上下文或权限被拒，尝试 execCommand 回退。 */
  }
  if (typeof document === 'undefined' || typeof document.execCommand !== 'function' || !document.body) return false;
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.top = '0';
  area.style.left = '-9999px';
  document.body.appendChild(area);
  area.focus();
  area.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  area.remove();
  return copied;
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if ('url' in input) return input.url;
  return input.href;
}

/** 只记录地图/地形相关的网络错误；普通业务请求失败仍由各自代码处理。 */
function isMapNetworkUrl(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl, typeof location === 'undefined' ? undefined : location.href);
    if (/(^|\.)cesium\.com$/i.test(url.hostname)) return true;
    return url.hostname === 'elevation3d.arcgis.com' && url.pathname.includes('WorldElevation3D');
  } catch {
    return /cesium\.com/i.test(rawUrl);
  }
}

/** 安装页面级错误与网络事件采集；重复调用无副作用。 */
export function installDiagnosticCapture(): void {
  if (captureInstalled || typeof window === 'undefined') return;
  captureInstalled = true;
  window.addEventListener('error', (event) => {
    const sourceLocation = event.filename ? `\n${event.filename}:${event.lineno}:${event.colno}` : '';
    addDiagnostic('error', 'window', event.message || '未捕获的脚本错误', `${describeDiagnosticError(event.error)}${sourceLocation}`);
  });
  window.addEventListener('unhandledrejection', (event) => {
    addDiagnostic('error', 'promise', '未处理的 Promise 拒绝', describeDiagnosticError(event.reason));
  });
  window.addEventListener('online', () => addDiagnostic('info', 'network', '浏览器恢复在线'));
  window.addEventListener('offline', () => addDiagnostic('warn', 'network', '浏览器离线'));
  // Cesium 的影像/地形请求失败时常只留下字段为空的 RequestErrorEvent，单独记录 URL 与 HTTP 状态。
  let networkFailures = 0;
  const noteNetworkFailure = (level: DiagnosticLevel, message: string, detail: string): void => {
    networkFailures++;
    if (networkFailures <= 30) addDiagnostic(level, 'network', message, detail);
    else if (networkFailures === 31) addDiagnostic('warn', 'network', '更多地图网络失败日志已省略');
  };
  if (typeof window.fetch === 'function') {
    const originalFetch = window.fetch;
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = requestUrl(input);
      const related = isMapNetworkUrl(url);
      const started = performance.now();
      try {
        const response = await originalFetch.call(window, input, init);
        if (related && !response.ok) {
          noteNetworkFailure('warn', `地图网络请求失败：HTTP ${response.status}`, `${url}\n耗时 ${Math.round(performance.now() - started)} ms`);
        }
        return response;
      } catch (error) {
        if (related) {
          noteNetworkFailure('error', '地图网络请求失败', `${url}\n耗时 ${Math.round(performance.now() - started)} ms\n${describeDiagnosticError(error)}`);
        }
        throw error;
      }
    };
  }
  // Cesium 1.127 的 Resource 在浏览器中优先使用 XMLHttpRequest；fetch 包装覆盖不到它。
  if (typeof XMLHttpRequest !== 'undefined') {
    const openedUrls = new WeakMap<XMLHttpRequest, string>();
    const originalOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, ...args: unknown[]): void {
      const url = args[1];
      if (typeof url === 'string') openedUrls.set(this, url);
      else if (typeof URL !== 'undefined' && url instanceof URL) openedUrls.set(this, url.href);
      (originalOpen as (...openArgs: unknown[]) => void).apply(this, args);
    } as typeof XMLHttpRequest.prototype.open;
    const originalSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null): void {
      const url = openedUrls.get(this);
      if (url && isMapNetworkUrl(url)) {
        const started = performance.now();
        let reported = false;
        const report = (level: DiagnosticLevel, message: string, detail: string): void => {
          if (reported) return;
          reported = true;
          noteNetworkFailure(level, message, `${url}\n耗时 ${Math.round(performance.now() - started)} ms\n${detail}`);
        };
        this.addEventListener('error', () => report('error', '地图网络请求失败', 'XHR 网络错误'), { once: true });
        this.addEventListener('timeout', () => report('error', '地图网络请求超时', 'XHR timeout'), { once: true });
        this.addEventListener('loadend', () => {
          if (this.status >= 400) {
            report('warn', `地图网络请求失败：HTTP ${this.status}`, this.statusText?.trim() || 'XHR HTTP 错误');
          }
        }, { once: true });
      }
      originalSend.call(this, body);
    } as typeof XMLHttpRequest.prototype.send;
  }
  if (typeof location !== 'undefined') addDiagnostic('info', 'app', '应用启动', location.href);
}
