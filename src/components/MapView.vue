<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { CesiumMap } from '../map/CesiumMap';
import type { GameSession } from '../core/session';
import type { MapTileId } from '../map/basemap';

const props = defineProps<{ session: GameSession; hideLoadingStatus?: boolean; mapTiles: MapTileId }>();
const emit = defineEmits<{ ready: [map: CesiumMap]; error: [message: string]; status: [message: string] }>();
const container = ref<HTMLDivElement>();
const warning = ref('');
const fatal = ref(false);
const retrying = ref(false);
const showStatus = computed(() =>
  !!warning.value && (!props.hideLoadingStatus || fatal.value || !warning.value.startsWith('正在加载')),
);
let map = new CesiumMap();
let disposed = false;
let resizeObserver: ResizeObserver | undefined;

async function initialize(): Promise<void> {
  try {
    map.attachSession(props.session);
    map.setMapTiles(props.mapTiles);
    map.onStatus = message => { warning.value = message; emit('status', message); };
    map.onError = message => { warning.value = message; emit('error', message); };
    await map.initialize(container.value!);
    if (disposed) return;
    fatal.value = false;
    emit('ready', map);
  } catch (error) {
    if (disposed) return;
    map.destroy();
    fatal.value = true;
    warning.value = error instanceof Error ? `三维地图初始化失败：${error.message}` : '三维地图初始化失败';
    emit('error', warning.value);
  }
}

async function retry(): Promise<void> {
  if (retrying.value) return;
  retrying.value = true;
  try {
    if (fatal.value) { map = new CesiumMap(); await initialize(); }
    else await map.retryServices();
  } finally {
    retrying.value = false;
  }
}

defineExpose({ retry });
watch(() => props.mapTiles, (tiles) => map.setMapTiles(tiles));
onMounted(() => {
  // 分栏/驾驶布局只改变容器 CSS 尺寸，Cesium 需要显式 resize。
  if (container.value && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => map.resize());
    resizeObserver.observe(container.value);
  }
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
onBeforeUnmount(() => { disposed = true; resizeObserver?.disconnect(); map.destroy(); });
</script>

<template>
  <div ref="container" class="map-canvas" aria-label="三维铁路地图" />
  <div v-if="showStatus" class="map-service-status" role="status">
    <span>{{ warning }}</span>
    <button :disabled="retrying" @click="retry">{{ retrying ? '重试中…' : '重试地图' }}</button>
    <button v-if="!fatal" aria-label="收起地图提示" @click="warning = ''">×</button>
  </div>
</template>

<style scoped>
.map-service-status { position: fixed; left: 50%; bottom: 10px; transform: translateX(-50%); z-index: 12; display: flex; align-items: center; gap: 10px; max-width: min(92vw, 720px); padding: 10px 14px; background: var(--service-status-bg); border: 1px solid var(--service-status-border); color: var(--service-status-text); font-size: 12px; }
.map-service-status button { flex-shrink: 0; padding: 5px 8px; border: 1px solid var(--service-status-button-border); color: var(--accent); background: transparent; cursor: pointer; }
</style>
