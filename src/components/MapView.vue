<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { CesiumMap } from '../map/CesiumMap';
import type { GameSession } from '../core/session';
import {
  addDiagnostic,
  copyDiagnosticsText,
  formatDiagnosticText,
  subscribeDiagnostics,
} from '../core/diagnostics';
import type { MapTileId } from '../map/basemap';

const props = defineProps<{ session: GameSession; hideLoadingStatus?: boolean; mapTiles: MapTileId }>();
const emit = defineEmits<{ ready: [map: CesiumMap]; error: [message: string]; status: [message: string] }>();
const container = ref<HTMLDivElement>();
const warning = ref('');
/** Cesium 渲染错误与地图初始化失败。不会被后续地形加载状态覆盖。 */
const mapError = ref('');
const fatal = ref(false);
const retrying = ref(false);
const diagnosticsOpen = ref(false);
const diagnosticsText = ref('');
const copyLabel = ref('复制日志');
const statusMessage = computed(() => mapError.value || warning.value);
const showStatus = computed(() =>
  !!statusMessage.value && (!props.hideLoadingStatus || fatal.value || !!mapError.value || !statusMessage.value.startsWith('正在加载')),
);
let map = new CesiumMap();
let disposed = false;
let resizeObserver: ResizeObserver | undefined;
let unsubscribeDiagnostics: (() => void) | undefined;
let copyTimer = 0;

async function initialize(): Promise<void> {
  mapError.value = '';
  addDiagnostic('info', 'map', '开始初始化 Cesium 地图');
  try {
    map.attachSession(props.session);
    map.setMapTiles(props.mapTiles);
    map.onStatus = message => { warning.value = message; emit('status', message); };
    map.onError = message => {
      // 独立于临时服务状态保存，避免后续“地形加载完成/失败”把渲染错误提示冲掉。
      mapError.value = message;
      warning.value = message;
      emit('error', message);
    };
    await map.initialize(container.value!);
    if (disposed) return;
    fatal.value = false;
    addDiagnostic('info', 'map', 'Cesium 地图初始化完成');
    emit('ready', map);
  } catch (error) {
    if (disposed) return;
    map.destroy();
    fatal.value = true;
    const message = error instanceof Error ? `三维地图初始化失败：${error.message}` : '三维地图初始化失败';
    addDiagnostic('error', 'map', 'Cesium 地图初始化失败', error);
    mapError.value = message;
    warning.value = message;
    emit('error', message);
  }
}

async function retry(): Promise<void> {
  if (retrying.value) return;
  retrying.value = true;
  addDiagnostic('info', 'map', '请求重试地图服务');
  mapError.value = '';
  try {
    if (fatal.value) { map = new CesiumMap(); await initialize(); }
    else await map.retryServices();
  } finally {
    retrying.value = false;
  }
}

function toggleDiagnostics(): void {
  diagnosticsOpen.value = !diagnosticsOpen.value;
  if (diagnosticsOpen.value) diagnosticsText.value = formatDiagnosticText();
}

async function copyLog(): Promise<void> {
  const copied = await copyDiagnosticsText();
  copyLabel.value = copied ? '已复制' : '复制失败';
  if (!copied) {
    // 剪贴板被拒时展开日志，让用户仍可手动选中复制。
    diagnosticsOpen.value = true;
    diagnosticsText.value = formatDiagnosticText();
  }
  window.clearTimeout(copyTimer);
  copyTimer = window.setTimeout(() => { copyLabel.value = '复制日志'; }, 2000);
}

function closeStatus(): void {
  warning.value = '';
  mapError.value = '';
  diagnosticsOpen.value = false;
}

function refreshDiagnostics(): void {
  if (diagnosticsOpen.value) diagnosticsText.value = formatDiagnosticText();
}

defineExpose({ retry });
watch(() => props.mapTiles, (tiles) => map.setMapTiles(tiles));
onMounted(() => {
  // 分栏/驾驶布局只改变容器 CSS 尺寸，Cesium 需要显式 resize。
  if (container.value && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => map.resize());
    resizeObserver.observe(container.value);
  }
  unsubscribeDiagnostics = subscribeDiagnostics(refreshDiagnostics);
  void initializeAfterPaint();
});

/**
 * 先让省份选择/驾驶界面完成一帧绘制，再同步创建 Viewer。
 * Cesium Viewer 构造（WebGL 上下文、着色器编译）是主线程重活，在同一帧内执行仍会阻塞绘制；
 * 连续两帧可保证至少一次绘制已经发生。
 */
async function initializeAfterPaint(): Promise<void> {
  await nextTick();
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  if (!disposed) await initialize();
}
onBeforeUnmount(() => {
  disposed = true;
  unsubscribeDiagnostics?.();
  window.clearTimeout(copyTimer);
  resizeObserver?.disconnect();
  map.destroy();
});
</script>

<template>
  <div ref="container" class="map-canvas" aria-label="三维铁路地图" />
  <div v-if="showStatus" class="map-service-status">
    <div class="map-service-row" role="status">
      <span>{{ statusMessage }}</span>
      <div class="map-service-actions">
        <button type="button" :disabled="retrying" @click="retry">{{ retrying ? '重试中…' : '重试地图' }}</button>
        <button type="button" @click="copyLog">{{ copyLabel }}</button>
        <button type="button" :aria-expanded="diagnosticsOpen" @click="toggleDiagnostics">{{ diagnosticsOpen ? '收起日志' : '诊断日志' }}</button>
        <button v-if="!fatal" type="button" aria-label="收起地图提示" @click="closeStatus">×</button>
      </div>
    </div>
    <section v-if="diagnosticsOpen" class="map-diagnostics" aria-label="地图诊断日志">
      <div class="map-diagnostics-head"><strong>地图诊断日志</strong><span>最近的地图 / 地形事件</span></div>
      <textarea class="map-diagnostics-text" readonly spellcheck="false" :value="diagnosticsText" aria-label="地图诊断日志内容" />
    </section>
  </div>
</template>

<style scoped>
.map-service-status { position: fixed; left: 50%; bottom: 10px; transform: translateX(-50%); z-index: 12; display: flex; flex-direction: column-reverse; gap: 8px; max-width: min(92vw, 720px); padding: 10px 14px; background: var(--service-status-bg); border: 1px solid var(--service-status-border); color: var(--service-status-text); font-size: 12px; }
.map-service-row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.map-service-row > span { min-width: 0; }
.map-service-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-left: auto; }
.map-service-status button { flex-shrink: 0; padding: 5px 8px; border: 1px solid var(--service-status-button-border); color: var(--accent); background: transparent; cursor: pointer; }
.map-service-status button:disabled { cursor: default; opacity: .6; }
.map-diagnostics { display: flex; flex-direction: column; gap: 6px; padding-bottom: 8px; border-bottom: 1px solid var(--service-status-border); }
.map-diagnostics-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
.map-diagnostics-head strong { font-size: 11px; font-weight: 600; }
.map-diagnostics-head span { color: var(--muted); font-size: 10px; }
.map-diagnostics-text { width: min(80vw, 640px); max-width: 100%; min-height: 120px; max-height: 34vh; padding: 8px; border: 1px solid var(--service-status-button-border); color: var(--service-status-text); background: var(--surface-3); font-family: 'Barlow Condensed', ui-monospace, monospace; font-size: 10px; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; resize: vertical; }
</style>
