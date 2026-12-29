<script setup lang="ts">
import { isRailwayDataSource, RAILWAY_DATA_SOURCE_OPTIONS, type GameSettings } from '../config';
import { isThemeMode, THEME_MODES } from '../core/theme';
import { DEFAULT_DIALOG_MAP_TILES, DEFAULT_JUNCTION_MAP_TILES, DEFAULT_MAP_TILES, DIALOG_MAP_TILE_OPTIONS, isDialogMapTileId, isMapTileId, MAP_TILE_OPTIONS } from '../map/basemap';

const props = defineProps<{ settings: GameSettings }>();
const emit = defineEmits<{ close: []; change: [settings: GameSettings] }>();

function changeRailwayData(event: Event): void {
  const value = (event.target as HTMLSelectElement).value;
  if (isRailwayDataSource(value)) emit('change', { ...props.settings, railwayData: value });
}

function changeMapTiles(event: Event): void {
  const value = (event.target as HTMLSelectElement).value;
  if (isMapTileId(value)) emit('change', { ...props.settings, mapTiles: value });
}

function changeDepartureMapTiles(event: Event): void {
  const value = (event.target as HTMLSelectElement).value;
  if (isDialogMapTileId(value)) emit('change', { ...props.settings, departureMapTiles: value });
}

function changeJunctionMapTiles(event: Event): void {
  const value = (event.target as HTMLSelectElement).value;
  if (isDialogMapTileId(value)) emit('change', { ...props.settings, junctionMapTiles: value });
}

function changeTheme(event: Event): void {
  const value = (event.target as HTMLSelectElement).value;
  if (isThemeMode(value)) emit('change', { ...props.settings, theme: value });
}
</script>

<template>
  <section class="panel settings-panel" role="dialog" aria-modal="true" aria-labelledby="settings-title">
    <header class="panel-header settings-header">
      <button class="icon-button settings-close" type="button" aria-label="关闭游戏设置" title="关闭设置" @click="$emit('close')">×</button>
      <div class="settings-heading"><p class="eyebrow">PREFERENCES</p><h2 id="settings-title">游戏设置</h2></div>
    </header>
    <div class="settings-body">
      <label class="setting-row appearance-setting">
        <div>
          <strong>界面外观</strong>
          <small>默认跟随系统外观自动切换深色/浅色；也可固定为浅色或深色，切换后立即生效。</small>
        </div>
        <select :value="settings.theme" aria-label="界面外观" @change="changeTheme">
          <option v-for="mode in THEME_MODES" :key="mode.id" :value="mode.id" :title="mode.detail">{{ mode.name }}{{ mode.id === 'system' ? '（默认）' : '' }}</option>
        </select>
      </label>
      <label class="setting-row data-source-setting">
        <div>
          <strong>铁路数据版本</strong>
          <small>“0.1 demo”为正式分省数据；“1.0 OSM增强”使用 OSM 标签增强数据（限速、电气化），并优先加载 FlatGeobuf；“2.0 仅车站设施”保留原分省线路几何并使用 cnrail 线路分类与车站/设施资料；“2.0 (cnrail)”在此基础上增量补齐 cnrail 缺失线路；“3.0”为默认，改用更新版本的 OSM 全量分省几何整体替换线路，并继承 cnrail 分类/车站，区段 ID 与 0.1 demo/2.0 不兼容，旧存档需切回 0.1 demo 或 2.0。2.0 系列既有区段编号和存档保持兼容。切换后需返回主菜单或重新进入游戏生效。</small>
        </div>
        <select :value="settings.railwayData" aria-label="铁路数据版本" @change="changeRailwayData">
          <option v-for="option in RAILWAY_DATA_SOURCE_OPTIONS" :key="option.id" :value="option.id" :title="option.description">{{ option.name }}</option>
        </select>
      </label>
      <div class="setting-row"><div><strong>驾驶音效</strong><small>鸣笛与操作反馈</small></div><label class="switch"><input type="checkbox" :checked="settings.sound" @change="$emit('change', { ...settings, sound: ($event.target as HTMLInputElement).checked })" /><span /></label></div>
      <div class="setting-row"><div><strong>自动保存</strong><small>驾驶中每 30 秒保存，切到后台时补充保存</small></div><label class="switch"><input type="checkbox" :checked="settings.autosave" @change="$emit('change', { ...settings, autosave: ($event.target as HTMLInputElement).checked })" /><span /></label></div>
      <label class="range-setting"><span><strong>默认观察距离</strong><b>{{ settings.cameraRange }} m</b></span><input type="range" min="35" max="900" step="5" :value="settings.cameraRange" @input="$emit('change', { ...settings, cameraRange: Number(($event.target as HTMLInputElement).value) })" /></label>
      <label class="range-setting"><span><strong>轨道显示范围</strong><b>{{ (settings.renderRadius / 1000).toFixed(1) }} km</b></span><input type="range" min="2000" max="10000" step="500" :value="settings.renderRadius" @input="$emit('change', { ...settings, renderRadius: Number(($event.target as HTMLInputElement).value) })" /></label>
      <details class="developer-options" open>
        <summary>开发者选项</summary>
        <div class="setting-row performance-monitor-setting">
          <div>
            <strong>性能监测</strong>
            <small>在驾驶界面右上角用灰白色小字显示标签页内存、游戏帧率、网络延迟和网络流量速度，默认关闭。延迟通过向当前页面服务器发送小型 HEAD 探测测量；数据仅在本机显示，不写入存档。</small>
          </div>
          <label class="switch"><input type="checkbox" aria-label="开启性能监测" :checked="settings.performanceMonitor" @change="$emit('change', { ...settings, performanceMonitor: ($event.target as HTMLInputElement).checked })" /><span /></label>
        </div>
        <label class="setting-row map-tile-setting">
          <div>
            <strong>游戏内地景瓦片</strong>
            <small>默认高德卫星；带路网会叠加道路与地名。高德瓦片为 GCJ-02、百度瓦片为 BD-09MC（百度墨卡托），三维显示时都按瓦片反算到 WGS84 后再与铁路、车站叠加；ArcGIS 瓦片本身就是 WGS84。此设置用于主菜单和驾驶中的三维地图；选站界面与道岔界面分别在下方独立选择。</small>
          </div>
          <select :value="settings.mapTiles" aria-label="游戏内地景瓦片" @change="changeMapTiles">
            <option v-for="option in MAP_TILE_OPTIONS" :key="option.id" :value="option.id" :title="option.detail">{{ option.name }}{{ option.id === DEFAULT_MAP_TILES ? '（默认）' : '' }}</option>
          </select>
        </label>
        <label class="setting-row map-tile-setting">
          <div>
            <strong>选站界面瓦片</strong>
            <small>用于“选择出发位置”页面的三维地图与“选择始发线路与方向”弹窗的二维底图：高德卫星（带路网）/矢量街道/卫星、百度街道（BD-09MC 配准）、ArcGIS 街道（WGS84），默认高德卫星带路网。此项独立保存，不影响游戏内地景和道岔界面。</small>
          </div>
          <select :value="settings.departureMapTiles" aria-label="选站界面瓦片" @change="changeDepartureMapTiles">
            <option v-for="option in DIALOG_MAP_TILE_OPTIONS" :key="option.id" :value="option.id" :title="option.detail">{{ option.name }}{{ option.id === DEFAULT_DIALOG_MAP_TILES ? '（默认）' : '' }}</option>
          </select>
        </label>
        <label class="setting-row map-tile-setting">
          <div>
            <strong>道岔界面瓦片</strong>
            <small>仅用于“过道岔选择方向”弹窗的二维底图：高德卫星（带路网）/矢量街道/卫星、百度街道（BD-09MC 配准）、ArcGIS 街道（WGS84），默认高德卫星带路网。此项与选站界面瓦片互相独立。</small>
          </div>
          <select :value="settings.junctionMapTiles" aria-label="道岔界面瓦片" @change="changeJunctionMapTiles">
            <option v-for="option in DIALOG_MAP_TILE_OPTIONS" :key="option.id" :value="option.id" :title="option.detail">{{ option.name }}{{ option.id === DEFAULT_JUNCTION_MAP_TILES ? '（默认）' : '' }}</option>
          </select>
        </label>
      </details>
      <div class="keyboard-guide"><h3>键盘操作</h3><div><span><kbd>Shift</kbd> 增加牵引</span><span><kbd>Ctrl</kbd> 减小牵引</span><span><kbd>Space</kbd> 制动 / 缓解</span><span><kbd>H</kbd> 鸣笛</span><span><kbd>X</kbd> 撒砂</span><span>鼠标拖动 / 滚轮 视角</span></div></div>
      <details class="data-credits"><summary>数据来源与许可</summary><p>车站资料来自 12306 车站地址接口；铁路几何来自 OpenStreetMap 贡献者，遵循 ODbL 1.0。原始数据整理自 CRTrainRoute（MIT License）。车站和线路均使用 WGS84 坐标。</p><p>“1.0 OSM增强”由同一份 OSM 线路按 <code>osm_id</code> 回查 Overpass API 补全限速/电气化等标签，几何与 0.1 demo 完全一致，同样遵循 ODbL 1.0；标签缺失时显示“未配置”，不做推断。</p><p>“2.0 (cnrail)”新增线路按省裁剪使用 <a href="https://github.com/Supeset/China-GeoData" target="_blank" rel="noopener">China-GeoData</a> 的省界数据（MIT License，© 2025 圈集）；该省界只用于数据生成，不作为新的运行时边界来源。</p><p>“3.0”的线路基础几何来自更新的 OSM 全量中国提取（<a href="https://download.openstreetmap.fr/extracts/asia/china-latest.osm.pbf" target="_blank" rel="noopener">OSM France</a>，ODbL 1.0），整体替换 0.1 demo/2.0 的 OSM 几何并重排区段 ID；线路分类与车站资料继承 2.0 cnrail，仍缺失的 cnrail 增量线路继续保留。旧存档只在对应 0.1 demo/2.0 数据下读取，3.0 存档不能与 0.1 demo/2.0 混用。</p><p>“2.0 仅车站设施”的线路分类、双线/单线、设计速度、电气化、线路车站序列与车站等级/运营路局/电报码/正线连接等资料来自<a href="https://cnrail.geogv.org/zhcn/" target="_blank" rel="noopener">中国铁路地图 cnrail</a>（内容按 CC BY-SA 4.0 提供）。其线路几何由 OpenStreetMap 数据派生；“2.0 仅车站设施”为保留现有拓扑与 V1 存档兼容沿用分省 OSM 几何，仅按线路名称叠加 cnrail 分类。“2.0 (cnrail)”则从 cnrail 矢量瓦片增量提取原数据缺失的有名线路，按省裁剪、去重后追加到原有几何末尾，旧区段编号保持不变。车站坐标由 cnrail 地图坐标经仿射校正式转换到 WGS84。选站地图的车站/设施图标与站名配色参考 cnrail 的图例与地图样式。</p><p>游戏内地景瓦片可选高德卫星、高德卫星（带路网）、高德街道、百度卫星、ArcGIS 卫星和 Bing 卫星；选站界面瓦片与道岔界面瓦片分别可选高德卫星（带路网）/高德/百度街道与 ArcGIS 街道。高德底图 © 高德地图，百度底图 © 百度地图，ArcGIS 底图 © Esri。高德影像使用 GCJ-02、百度影像使用 BD-09MC（百度墨卡托投影），本应用只在显示层按瓦片反算到 WGS84，不写回车站、线路、拓扑或存档。</p><p>本应用不包含虚构全国限速。地形坡度来自 Cesium ion，仅用于第一版估算，不等同于真实铁路纵断面。</p><p>线路人工检查（只读开发工具）：<a href="./dev/railway-check/" target="_blank" rel="noopener">打开检查页 ↗</a></p></details>
    </div>
  </section>
</template>

<style scoped>
.appearance-setting select,
.data-source-setting select { flex: 0 0 170px; width: 170px; }
@media (max-width: 600px) {
  .appearance-setting,
  .data-source-setting { flex-direction: column; align-items: flex-start; gap: 10px; }
  .appearance-setting select,
  .data-source-setting select { flex: 0 0 auto; width: 100%; }
}
</style>
