/**
 * 性能监测的读取与格式化工具。
 *
 * 浏览器没有统一的“标签页内存/网络流量”接口：内存来自 Chromium 的
 * performance.memory（JS 堆占用）；网络流量来自 Resource Timing 的 transferSize，
 * 需要资源响应允许 Timing-Allow-Origin。拿不到时显示“不可用”或按 0 处理，
 * 不凭空估算。
 */

interface MemoryPerformance {
  memory?: { usedJSHeapSize?: unknown };
}

/** 浏览器报告的当前标签页 JS 堆已用字节数；不支持时返回 null。 */
export function readTabMemoryBytes(target: Performance = performance): number | null {
  try {
    const used = (target as unknown as MemoryPerformance).memory?.usedJSHeapSize;
    return typeof used === 'number' && Number.isFinite(used) && used >= 0 ? used : null;
  } catch {
    return null;
  }
}

/** 将字节数格式化为内存占用的短文本；与项目其他位置一致使用 1024 进位。 */
export function formatMemoryUsage(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return '不可用';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/** 将每秒网络字节数格式化为流量速度；负值/非数值按 0 处理。 */
export function formatThroughput(bytesPerSecond: number): string {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return '0 B/s';
  if (bytesPerSecond < 1024) return `${Math.round(bytesPerSecond)} B/s`;
  if (bytesPerSecond < 1024 * 1024) return `${(bytesPerSecond / 1024).toFixed(1)} KB/s`;
  return `${(bytesPerSecond / (1024 * 1024)).toFixed(2)} MB/s`;
}

/** 延迟文本：小于 1 ms 时显示“<1 ms”，避免把本地回环显示为 0 ms。 */
export function formatLatency(milliseconds: number): string {
  if (!Number.isFinite(milliseconds) || milliseconds < 0) return '不可用';
  if (milliseconds < 1) return '<1 ms';
  if (milliseconds < 1000) return `${Math.round(milliseconds)} ms`;
  return `${(milliseconds / 1000).toFixed(2)} s`;
}

/** 将 rAF 统计值格式化为帧率文本；无有效样本时显示破折号。 */
export function formatFrameRate(fps: number | null): string {
  if (fps === null || !Number.isFinite(fps) || fps < 0) return '—';
  return `${Math.round(fps)} FPS`;
}

type TransferResource = Pick<PerformanceResourceTiming, 'name' | 'transferSize'>;

/**
 * 汇总一组 Resource Timing 条目的网络传输字节数。
 * 延迟探测请求本身会持续产生少量流量，传入 excludedUrlPart 可将其排除。
 */
export function sumResourceTransferBytes(
  entries: readonly TransferResource[],
  excludedUrlPart?: string,
): number {
  let total = 0;
  for (const entry of entries) {
    if (excludedUrlPart && entry.name.includes(excludedUrlPart)) continue;
    if (typeof entry.transferSize === 'number' && Number.isFinite(entry.transferSize) && entry.transferSize > 0) {
      total += entry.transferSize;
    }
  }
  return total;
}
