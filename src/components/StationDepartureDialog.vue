<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { StationDeparture, StationDepartureLine } from '../types';
import { lineBearing } from '../data/stationDeparture';
import { cnrailLineClassInfo, cnrailLineClassName } from '../data/cnrailLines';
import { stationDisplayLabel, stationKey, stationRegionLabel } from '../data/stations';
import type { DialogMapTileId } from '../map/basemap';
import { compassDirection } from '../utils/geo';
import StationDepartureMap from './StationDepartureMap.vue';

const props = defineProps<{ departure: StationDeparture; busy?: boolean; tiles?: DialogMapTileId }>();
const emit = defineEmits<{ close: []; depart: [payload: { line: StationDepartureLine; direction: 1 | -1 }] }>();

const selected = ref<string>();
const direction = ref<0 | 1 | -1>(0);
const active = computed(() => props.departure.lines.find(line => line.segmentId === selected.value));
const nearest = computed(() => props.departure.lines[0]);
const stationMeta = computed(() => {
  const station = props.departure.station;
  return [station.categoryLabel, station.operatingBureau].filter(Boolean).join(' · ');
});
const lineClassLegend = computed(() => [...new Set(props.departure.lines.map(line => line.lineClass).filter((id): id is NonNullable<typeof id> => !!id))]
  .map(id => cnrailLineClassInfo(id))
  .filter((item): item is NonNullable<typeof item> => !!item));

function displayName(line: StationDepartureLine): string {
  return line.name === '未命名铁路' ? '未命名线路' : line.name;
}

function bearingOf(line: StationDepartureLine, sign: 1 | -1): number {
  return lineBearing(line, sign);
}

function directionText(sign: 1 | -1): string {
  return active.value ? `向${compassDirection(bearingOf(active.value, sign))}` : (sign > 0 ? '方向一' : '方向二');
}

function selectLine(segmentId: string): void {
  selected.value = segmentId;
  direction.value = 0;
}

function confirm(): void {
  if (!active.value || direction.value === 0 || props.busy) return;
  emit('depart', { line: active.value, direction: direction.value });
}

function quickStart(sign: 1 | -1): void {
  if (!nearest.value || props.busy) return;
  emit('depart', { line: nearest.value, direction: sign });
}

function onKeydown(event: KeyboardEvent): void {
  if (event.code === 'Escape') {
    event.stopPropagation();
    emit('close');
  }
}

watch(() => stationKey(props.departure.station), () => { selected.value = undefined; direction.value = 0; });

onMounted(() => window.addEventListener('keydown', onKeydown));
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown));
</script>

<template>
  <div class="modal-backdrop departure-backdrop">
    <section class="departure-dialog" role="dialog" aria-modal="true" aria-labelledby="departure-title">
      <header class="departure-header">
        <div class="departure-heading">
          <p class="eyebrow">STATION DEPARTURE · 车站始发</p>
          <div class="departure-title-row">
            <h2 id="departure-title">选择始发线路与方向</h2>
            <p class="departure-station">
              <b>{{ stationDisplayLabel(departure.station) }}</b> <span>{{ departure.station.telecode || '—' }}</span> · {{ stationRegionLabel(departure.station) }}
              <small v-if="stationMeta">{{ stationMeta }}</small>
            </p>
          </div>
        </div>
        <button class="departure-close" aria-label="返回重新选站" @click="$emit('close')">×</button>
      </header>

      <div class="departure-body">
        <section class="departure-map-panel" aria-label="车站周边线路图">
          <StationDepartureMap :departure="departure" :selected="selected" :direction="direction" :tiles="props.tiles" @select="selectLine" />

          <div class="departure-legend" aria-label="地图图例">
            <span><i class="legend-line nearby" />附近线路</span>
            <span><i class="legend-line selected" />已选线路</span>
            <span><i class="legend-node" />车站</span>
            <span><i class="legend-arrow">↑</i>运行方向</span>
          </div>
          <div v-if="lineClassLegend.length" class="departure-line-classes" aria-label="cnrail 线路类别图例">
            <span v-for="item in lineClassLegend" :key="item.id"><i :style="{ background: item.color }" />{{ item.name }}</span>
          </div>
        </section>

        <aside class="departure-choice-panel" aria-label="始发线路与方向">
          <section class="departure-block">
            <div class="departure-section-head">
              <div>
                <h3>已选线路</h3>
                <p>在地图上点击一条线路。</p>
              </div>
            </div>
            <div v-if="active" class="line-summary">
              <strong><i v-if="active.lineClass" class="line-class-dot" :style="{ background: active.lineColor }" />{{ displayName(active) }}<em v-if="active.lineClass">{{ cnrailLineClassName(active.lineClass) }}</em></strong>
              <p>距车站 {{ Math.round(active.distance) }} m · 区段长 {{ Math.round(active.segmentLength) }} m<span v-if="active.lineTracks"> · {{ active.lineTracks === 2 ? '双线' : '单线' }}</span><span v-if="active.bridge"> · 桥</span><span v-if="active.tunnel"> · 隧</span></p>
            </div>
            <p v-else class="empty-selection">尚未选择线路</p>
          </section>

          <section class="departure-block">
            <div class="departure-section-head">
              <div>
                <h3>运行方向</h3>
                <p>选择列车沿该线路的出发方向。</p>
              </div>
            </div>
            <div class="direction-grid" role="radiogroup" aria-label="运行方向">
              <button :class="{ active: direction === 1 }" role="radio" :aria-checked="direction === 1" :disabled="!active" @click="direction = 1">
                <span class="dir-arrow" :style="{ transform: active ? `rotate(${bearingOf(active, 1)}deg)` : 'rotate(0deg)' }" aria-hidden="true">↑</span>
                <span class="dir-copy"><strong>{{ directionText(1) }}</strong><small>{{ active ? `${Math.round(bearingOf(active, 1))}°` : '选择线路后可选' }}</small></span>
              </button>
              <button :class="{ active: direction === -1 }" role="radio" :aria-checked="direction === -1" :disabled="!active" @click="direction = -1">
                <span class="dir-arrow" :style="{ transform: active ? `rotate(${bearingOf(active, -1)}deg)` : 'rotate(0deg)' }" aria-hidden="true">↑</span>
                <span class="dir-copy"><strong>{{ directionText(-1) }}</strong><small>{{ active ? `${Math.round(bearingOf(active, -1))}°` : '选择线路后可选' }}</small></span>
              </button>
            </div>
            <button class="departure-confirm" :disabled="!active || direction === 0 || busy" @click="confirm">
              <span>{{ busy ? '正在进入驾驶…' : '从此线路出发' }}</span>
              <b>→</b>
            </button>
          </section>

          <section class="departure-block quick-block">
            <div class="departure-section-head">
              <div>
                <h3>直接使用最近线路</h3>
                <p v-if="nearest">{{ displayName(nearest) }} · 距车站 {{ Math.round(nearest.distance) }} m</p>
                <p v-else>车站附近没有可用线路</p>
              </div>
            </div>
            <div class="quick-grid">
              <button v-for="sign in ([1, -1] as const)" :key="sign" :disabled="!nearest || busy" @click="quickStart(sign)">
                <span class="dir-arrow" :style="{ transform: nearest ? `rotate(${bearingOf(nearest, sign)}deg)` : 'rotate(0deg)' }" aria-hidden="true">↑</span>
                <span>{{ nearest ? `向${compassDirection(bearingOf(nearest, sign))}出发` : '不可用' }}</span>
              </button>
            </div>
            <p class="departure-note">直接吸附到离车站最近的线路并立即出发。数据不能区分正线与侧线，最近线路不一定是正线。</p>
          </section>
        </aside>
      </div>
    </section>
  </div>
</template>

<style scoped>
.departure-backdrop { z-index: 20; padding: 18px; background: var(--scrim); }
.departure-dialog { display: flex; flex-direction: column; width: min(1180px, calc(100vw - 36px)); height: min(92vh, 960px); max-height: min(97vh, 1040px); overflow: hidden; padding: 0; border: 1px solid var(--accent-line); background: var(--dialog-bg); box-shadow: var(--shadow-dialog); text-align: left; }
.departure-header { display: flex; flex: 0 0 auto; align-items: center; justify-content: space-between; gap: 20px; padding: 12px 22px 11px; border-bottom: 1px solid var(--line); background: var(--dialog-header-bg); }
.departure-heading { min-width: 0; }
.departure-dialog .eyebrow { margin: 0 0 2px; color: var(--accent); font-size: 9px; letter-spacing: 1.8px; }
.departure-dialog h2 { margin: 0; font-size: 22px; font-weight: 600; line-height: 1.15; letter-spacing: -.7px; }
.departure-title-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 16px; min-width: 0; }
.departure-station { min-width: 0; margin: 0; padding-left: 14px; border-left: 1px solid var(--line); color: var(--dialog-station-text); font-size: 17px; line-height: 1.4; }
.departure-station b { color: var(--dialog-station-strong); font-size: 18px; font-weight: 600; }
.departure-station span { margin: 0 5px; color: var(--accent); font-family: 'Barlow Condensed', sans-serif; font-size: 16px; letter-spacing: 1px; }
.departure-station small { display: block; margin-top: 2px !important; color: var(--muted); font-size: 10px; line-height: 1.3; }
.departure-close { width: 34px; height: 34px; flex-shrink: 0; border: 1px solid var(--line); background: transparent; color: var(--muted-strong); font-size: 22px; line-height: 1; }
.departure-close:hover { border-color: var(--accent); color: var(--accent); }
.departure-body { display: grid; flex: 1; grid-template-columns: minmax(0, 2.35fr) minmax(292px, .65fr); min-height: 0; }
.departure-map-panel { display: flex; flex-direction: column; min-width: 0; min-height: 0; padding: 12px 18px 12px; background: var(--dialog-map-bg); }
.departure-choice-panel { display: flex; flex-direction: column; gap: 13px; min-width: 0; min-height: 0; padding: 14px 16px 15px; overflow-y: auto; border-left: 1px solid var(--line); background: var(--dialog-choice-bg); }
.departure-section-head { display: flex; flex: 0 0 auto; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 9px; }
.departure-section-head h3 { margin: 0; color: var(--dialog-section-head); font-size: 13px; font-weight: 600; letter-spacing: .2px; }
.departure-section-head p { margin: 4px 0 0; color: var(--dialog-section-sub); font-size: 9px; line-height: 1.55; }
.departure-map-panel .station-map-host { flex: 1; min-height: 420px; }
.departure-legend { display: flex; flex: 0 0 auto; flex-wrap: wrap; align-items: center; gap: 7px 15px; margin-top: 9px; color: var(--dialog-legend-text); font-size: 9px; }
.departure-legend span { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
.departure-legend i { display: inline-block; flex-shrink: 0; }
.departure-line-classes { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 12px; margin-top: 6px; color: var(--dialog-legend-text); font-size: 9px; }
.departure-line-classes span { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
.departure-line-classes i { display: inline-block; width: 13px; height: 3px; border-radius: 2px; flex-shrink: 0; }
.legend-line { width: 17px; height: 2px; border-radius: 2px; }
.legend-line.nearby { background: var(--legend-line); opacity: .7; }
.legend-line.selected { height: 4px; background: var(--accent-bright); box-shadow: 0 0 7px var(--accent-glow); }
.legend-node { width: 7px; height: 7px; border-radius: 50%; background: var(--legend-node); box-shadow: 0 0 0 2px var(--accent-glow); }
.legend-arrow { color: var(--legend-arrow); font-size: 11px; font-style: normal; line-height: 1; }
.departure-block { flex: 0 0 auto; }
.line-summary { padding: 10px 11px; border: 1px solid var(--accent-line); background: var(--accent-faint); }
.line-summary strong { display: flex; align-items: center; gap: 6px; color: var(--dialog-option-text); font-size: 12px; font-weight: 600; }
.line-summary strong em { margin-left: auto; color: var(--dialog-option-meta); font-size: 9px; font-style: normal; font-weight: 400; }
.line-class-dot { display: inline-block; width: 8px; height: 8px; flex-shrink: 0; border-radius: 50%; }
.line-summary p { margin: 4px 0 0; color: var(--dialog-option-meta); font-size: 9px; }
.empty-selection { margin: 0; padding: 12px; border: 1px dashed var(--line); color: var(--dialog-section-sub); font-size: 10px; text-align: center; }
.direction-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.direction-grid button, .quick-grid button { display: flex; align-items: center; gap: 8px; padding: 9px 10px; border: 1px solid var(--line); background: var(--dialog-option-bg); color: var(--dialog-option-text); text-align: left; transition: border-color .15s, background .15s, box-shadow .15s; }
.direction-grid button:hover:not(:disabled), .quick-grid button:hover:not(:disabled) { border-color: var(--accent-line); background: var(--accent-faint); }
.direction-grid button.active { border-color: var(--accent); background: var(--accent-soft); box-shadow: inset 3px 0 var(--accent); }
.direction-grid button:disabled { opacity: .45; }
.dir-arrow { display: inline-block; flex-shrink: 0; width: 20px; color: var(--accent); font-size: 20px; line-height: 1; text-align: center; transform-origin: center; }
.dir-copy { display: flex; flex-direction: column; min-width: 0; }
.dir-copy strong { font-size: 11px; font-weight: 600; white-space: nowrap; }
.dir-copy small { margin-top: 2px; color: var(--dialog-option-meta); font-family: 'Barlow Condensed', sans-serif; font-size: 9px; letter-spacing: .5px; }
.departure-confirm { display: flex; align-items: center; justify-content: space-between; width: 100%; min-height: 44px; margin-top: 9px; padding: 0 14px; border: 1px solid var(--accent-bright); color: var(--accent-ink); background: var(--accent-bright); font-size: 12px; font-weight: 700; }
.departure-confirm:not(:disabled):hover { background: var(--dialog-confirm-hover); }
.departure-confirm:disabled { color: var(--muted); border-color: var(--line); background: var(--surface-4); opacity: 1; }
.departure-confirm b { font-size: 18px; font-weight: 400; }
.quick-block { padding-top: 12px; border-top: 1px solid var(--line); }
.quick-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.quick-grid button { justify-content: center; color: var(--accent); font-size: 10px; font-weight: 600; }
.quick-grid button:disabled { opacity: .45; }
.quick-grid .dir-arrow { width: auto; font-size: 16px; }
.departure-note { margin: 7px 0 0; color: var(--dialog-note); font-size: 8.5px; line-height: 1.55; }
@media (max-width: 940px) {
  .departure-dialog { width: calc(100vw - 24px); height: auto; max-height: 94vh; overflow-y: auto; }
  .departure-body { display: flex; flex-direction: column; }
  .departure-map-panel { flex: 0 0 auto; padding: 12px 16px 11px; }
  .departure-map-panel .station-map-host { flex: 0 0 460px; height: 460px; min-height: 460px; }
  .departure-choice-panel { flex: 0 0 auto; border-top: 1px solid var(--line); border-left: 0; padding: 14px 16px 16px; }
}
@media (max-width: 620px) {
  .departure-backdrop { padding: 8px; }
  .departure-dialog { width: 100%; max-height: calc(100dvh - 16px); }
  .departure-header { padding: 11px 14px 10px; }
  .departure-dialog h2 { font-size: 19px; }
  .departure-title-row { gap: 10px; }
  .departure-station { padding-left: 10px; }
  .departure-map-panel { padding: 10px 12px 10px; }
  .departure-map-panel .station-map-host { flex-basis: 380px; height: 380px; min-height: 340px; }
  .departure-choice-panel { padding: 12px 12px 14px; }
  .direction-grid { grid-template-columns: 1fr 1fr; }
}
</style>
