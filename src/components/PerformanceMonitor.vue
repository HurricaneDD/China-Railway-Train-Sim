<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { APP_CONFIG } from '../config';
import {
  formatFrameRate,
  formatLatency,
  formatMemoryUsage,
  formatThroughput,
  readTabMemoryBytes,
  sumResourceTransferBytes,
} from '../core/performance';

type LatencyState = 'measuring' | 'ok' | 'offline' | 'timeout' | 'unavailable';

const { sampleIntervalMs, latencyProbeIntervalMs, latencyProbeTimeoutMs, latencyProbeParam } = APP_CONFIG.performanceMonitor;

const initialMemory = readTabMemoryBytes();
const memoryBytes = ref<number | null>(initialMemory);
const memorySupported = ref(initialMemory !== null);
const frameRate = ref<number | null>(null);
const latencyMs = ref<number | null>(null);
const latencyState = ref<LatencyState>('measuring');
const throughputBytesPerSecond = ref(0);
const trafficSupported = ref(true);

const memoryText = computed(() => memorySupported.value ? formatMemoryUsage(memoryBytes.value) : '不可用');
const frameRateText = computed(() => formatFrameRate(frameRate.value));
const latencyText = computed(() => {
  if (latencyState.value === 'offline') return '离线';
  if (latencyState.value === 'timeout') return '超时';
  if (latencyState.value === 'unavailable') return '不可用';
  return latencyMs.value === null ? '测速中…' : formatLatency(latencyMs.value);
});
const throughputText = computed(() => trafficSupported.value ? formatThroughput(throughputBytesPerSecond.value) : '不可用');

let disposed = false;
let sampleTimer = 0;
let frameRequest = 0;
let frameCount = 0;
let frameWindowStart = 0;
let trafficBytes = 0;
let trafficWindowStart = 0;
let trafficCursor = 0;
let trafficObserver: PerformanceObserver | null = null;
let latencyTimer = 0;
let latencyAbort: AbortController | null = null;
let latencyInFlight = false;

/** 每秒采样标签页内存，并按同一时间窗折算 Resource Timing 记录的下载流量。 */
function sampleMetrics(): void {
  if (disposed || document.hidden) return;
  const now = performance.now();

  const currentMemory = readTabMemoryBytes();
  memorySupported.value = currentMemory !== null;
  memoryBytes.value = currentMemory;

  const elapsed = now - trafficWindowStart;
  if (elapsed <= 0) return;
  // 不支持 PerformanceObserver 时退回轮询 Resource Timing；两者都不可用时由界面显示“不可用”。
  if (!trafficObserver) collectRecentTraffic(now);
  throughputBytesPerSecond.value = trafficBytes * 1000 / elapsed;
  trafficBytes = 0;
  trafficWindowStart = now;
}

function collectRecentTraffic(now: number): void {
  if (typeof performance.getEntriesByType !== 'function') return;
  const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
  const recent = entries.filter((entry) => entry.responseEnd > trafficCursor && entry.responseEnd <= now);
  trafficBytes += sumResourceTransferBytes(recent, latencyProbeParam);
  trafficCursor = now;
}

function startTrafficObserver(): void {
  if (typeof PerformanceObserver === 'undefined') {
    trafficSupported.value = typeof performance.getEntriesByType === 'function';
    return;
  }
  const observer = new PerformanceObserver((list) => {
    trafficBytes += sumResourceTransferBytes(list.getEntries() as PerformanceResourceTiming[], latencyProbeParam);
  });
  trafficObserver = observer;
  try {
    observer.observe({ type: 'resource', buffered: false });
  } catch {
    try {
      observer.observe({ entryTypes: ['resource'] });
    } catch {
      observer.disconnect();
      trafficObserver = null;
      trafficSupported.value = typeof performance.getEntriesByType === 'function';
    }
  }
}

/** rAF 间隔统计：第一个回调只建立窗口起点，之后按真实经过时间折算 FPS。 */
function updateFrameRate(now: number): void {
  if (disposed) return;
  if (document.hidden) {
    frameWindowStart = 0;
    frameCount = 0;
  } else if (frameWindowStart === 0) {
    frameWindowStart = now;
    frameCount = 0;
  } else {
    frameCount++;
    const elapsed = now - frameWindowStart;
    if (elapsed >= 1000) {
      frameRate.value = frameCount * 1000 / elapsed;
      frameCount = 0;
      frameWindowStart = now;
    }
  }
  frameRequest = requestAnimationFrame(updateFrameRate);
}

function scheduleLatency(delay: number): void {
  window.clearTimeout(latencyTimer);
  if (disposed || document.hidden) return;
  latencyTimer = window.setTimeout(() => { void measureLatency(); }, delay);
}

/**
 * 向当前页面地址发送 HEAD 请求，以响应返回的耗时作为同源网络延迟。
 * 使用不缓存的独立查询参数，避免命中缓存后显示虚假的 0 ms；流量统计会排除该探测。
 */
async function measureLatency(): Promise<void> {
  if (disposed || document.hidden || latencyInFlight) return;
  if (!navigator.onLine) {
    latencyMs.value = null;
    latencyState.value = 'offline';
    return;
  }
  if (latencyMs.value === null) latencyState.value = 'measuring';
  latencyInFlight = true;
  const controller = new AbortController();
  latencyAbort = controller;
  let timedOut = false;
  const timeout = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, latencyProbeTimeoutMs);
  const startedAt = performance.now();
  try {
    const url = new URL(window.location.href);
    url.searchParams.set(latencyProbeParam, Date.now().toString(36));
    const response = await fetch(url.href, {
      method: 'HEAD',
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`性能探测失败：HTTP ${response.status}`);
    latencyMs.value = performance.now() - startedAt;
    latencyState.value = 'ok';
  } catch {
    latencyMs.value = null;
    latencyState.value = timedOut ? 'timeout' : navigator.onLine ? 'unavailable' : 'offline';
  } finally {
    window.clearTimeout(timeout);
    if (latencyAbort === controller) latencyAbort = null;
    latencyInFlight = false;
    if (!disposed && !document.hidden && navigator.onLine) scheduleLatency(latencyProbeIntervalMs);
  }
}

function handleVisibilityChange(): void {
  if (disposed) return;
  if (document.hidden) {
    window.clearTimeout(latencyTimer);
    latencyAbort?.abort();
    frameWindowStart = 0;
    frameCount = 0;
    trafficBytes = 0;
    return;
  }
  trafficWindowStart = performance.now();
  trafficCursor = trafficWindowStart;
  scheduleLatency(0);
}

function handleOnline(): void {
  if (!disposed && !document.hidden) scheduleLatency(0);
}

function handleOffline(): void {
  window.clearTimeout(latencyTimer);
  latencyAbort?.abort();
  latencyMs.value = null;
  latencyState.value = 'offline';
}

onMounted(() => {
  trafficWindowStart = performance.now();
  trafficCursor = trafficWindowStart;
  startTrafficObserver();
  sampleTimer = window.setInterval(sampleMetrics, sampleIntervalMs);
  frameRequest = requestAnimationFrame(updateFrameRate);
  if (!navigator.onLine) latencyState.value = 'offline';
  else scheduleLatency(0);
  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);
});

onBeforeUnmount(() => {
  disposed = true;
  window.clearInterval(sampleTimer);
  window.clearTimeout(latencyTimer);
  cancelAnimationFrame(frameRequest);
  latencyAbort?.abort();
  trafficObserver?.disconnect();
  document.removeEventListener('visibilitychange', handleVisibilityChange);
  window.removeEventListener('online', handleOnline);
  window.removeEventListener('offline', handleOffline);
});
</script>

<template>
  <aside class="performance-monitor" aria-label="性能监测">
    <dl class="performance-list">
      <dt>标签页内存</dt><dd>{{ memoryText }}</dd>
      <dt>游戏帧率</dt><dd>{{ frameRateText }}</dd>
      <dt>网络延迟</dt><dd>{{ latencyText }}</dd>
      <dt>网络流量速度</dt><dd>{{ throughputText }}</dd>
    </dl>
  </aside>
</template>

<style scoped>
/* 直接叠在三维画面上，固定使用灰白色小字与深色文字阴影，不随界面主题反色。 */
.performance-monitor {
  position: absolute;
  top: 12px;
  right: 14px;
  z-index: 5;
  color: var(--performance-value);
  font-size: 10px;
  line-height: 1.55;
  letter-spacing: .2px;
  font-variant-numeric: tabular-nums;
  text-shadow: var(--performance-shadow);
  pointer-events: none;
  user-select: none;
}
.performance-list { display: grid; grid-template-columns: auto auto; gap: 1px 14px; margin: 0; padding: 0; }
.performance-list dt { color: var(--performance-label); font-weight: 400; white-space: nowrap; }
.performance-list dd { margin: 0; color: var(--performance-value); font-weight: 500; text-align: right; white-space: nowrap; }
@media (max-width: 640px) {
  .performance-monitor { top: 8px; right: 10px; font-size: 9px; }
  .performance-list { gap: 0 10px; }
}
</style>
