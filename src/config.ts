import type { ThemeMode } from './core/theme';
import { DEFAULT_DIALOG_MAP_TILES, DEFAULT_JUNCTION_MAP_TILES, DEFAULT_MAP_TILES, type DialogMapTileId, type MapTileId } from './map/basemap';

export const APP_CONFIG = {
  cesiumIonToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJqdGkiOiJlNzJjNDgxMS0wNGIxLTQwMmYtODYzMy03ODQ3Njg4Y2FlYzQiLCJpZCI6Mzk3MjkzLCJpYXQiOjE3NzI1NDc1NDN9.MTjRT7M805SQ81Q0dNgYhenCD-I4SOl3nAbFJOz0Dpg',
  data: {
    stationSnapDistance: 2500,
    mapSnapDistance: 5000,
    endpointTolerance: 2,
    spatialCellSize: 0.025,
    maxCachedProvinces: 4,
    renderRadius: 6500,
    maxRenderSegments: 900,
  },
  stationDeparture: {
    /** Nearby original segments offered as selectable starting lines. */
    radius: 1500,
    /** Displayed length of each line around the station, in both directions. */
    windowMeters: 900,
    maxLines: 240,
  },
  stationLabels: {
    /**
     * 驾驶时只在列车周围这个半径内创建车站实体。它是“渲染距离”，
     * 限制 Cesium 实体和图元数量；真正的站名显示距离更短。
     */
    renderDistance: 20_000,
    /** 站名和圆点离镜头超过此距离后完全隐藏；只影响显示，不删除周边实体池。 */
    displayDistance: 14_000,
    /** 列车移动超过此距离才重新计算周边车站，避免 50× 下频繁增删实体。 */
    refreshDistance: 2_000,
    /** 周边实体上限，防止大型枢纽一次创建过多车站。 */
    maxDrivingStations: 120,
    /** 同屏站名上限；重叠时按优先级只保留可读的标签。 */
    maxVisibleLabels: 60,
    /** 标签防重叠重算间隔，单位毫秒。 */
    labelUpdateIntervalMs: 200,
    fontSize: 16,
    labelHeight: 26,
    /**
     * 低级别灰色小型站只在相机高度不超过此值（约市级缩放）时显示；
     * 省级概览/全国视角隐藏其图标和站名，避免大量灰点遮挡线路。
     */
    detailMaxCameraHeight: 35_000,
    labelOffsetY: 12,
    /** 站点显示高度（米，相对地形表面）；同时供标签屏幕投影使用。 */
    markerHeight: 30,
  },
  track: {
    gauge: 1.435,
    sleeperSpacing: 12,
    sleeperLength: 2.6,
    heightOffset: 1.2,
    elevationSampleSpacing: 120,
  },
  scenery: {
    chunkLength: 250,
    radius: 1100,
    refreshDistance: 120,
    maxChunks: 48,
    sleeperSpacing: 0.72,
    sampleSpacing: 8,
    retryMs: 5000,
  },
  train: {
    locomotive: { length: 20, width: 3.3, height: 4.7, mass: 138_000 },
    cars: [
      { length: 25, width: 3.1, height: 3.8, mass: 52_000 },
      { length: 25, width: 3.1, height: 3.8, mass: 52_000 },
      { length: 25, width: 3.1, height: 3.8, mass: 52_000 },
      { length: 25, width: 3.1, height: 3.8, mass: 52_000 },
    ],
    couplingGap: 1.5,
    maxTractionForce: 320_000,
    tractionFadeSpeed: 12,
    maxBrakeForce: 520_000,
    resistance: { a: 5_200, b: 155, c: 8.2 },
    baseAdhesion: 0.2,
    sandAdhesionBonus: 0.12,
    sandDuration: 8,
    throttleStep: 1,
    keyRepeatMs: 55,
    brakeApplySeconds: 4,
    brakeReleaseSeconds: 4,
    reverseThresholdKmh: 0.5,
    steepGradeAssist: {
      enabled: true,
      minSlope: 0.06,
      minThrottle: 80,
      maxBrakeActual: 0.1,
      activationSpeedKmh: 8,
      taperStartKmh: 12,
      crawlSpeedKmh: 15,
      targetAcceleration: 0.15,
      // 4,000 kN 高于当前 346 t 编组的整列重力（约 3.39 MN），因此坡道力本身
      // 永远不会先撞上这个上限；它仍作为异常输入时的数值保护。
      maxTotalForce: 4_000_000,
      exitSeconds: 1,
    },
  },
  simulation: {
    fixedStep: 1 / 60,
    maxFrameDelta: 0.1,
    speedOptions: [1, 2, 5, 10, 20, 30, 50],
    maxStepsPerFrame: 300,
    junctionPreviewDistance: 120,
    junctionStopDistance: 35,
    junctionMaxTurnDegrees: 150,
    junctionTransitionMaxTurnDegrees: 35,
    junctionTransitionMaxGap: 0.25,
    junctionExactMaxGap: 0.01,
    junctionInteriorMaxGap: 0.01,
    junctionPathPreviewMeters: 2000,
    junctionPathMaxBoundaries: 80,
    junctionContextRadius: 2000,
    junctionContextMaxSegments: 320,
    junctionApproachMeters: 500,
    routeHistoryLength: 2500,
    autosaveSeconds: 30,
  },
  time: {
    /** 手动昼夜更替速度：游戏内一整天对应的真实秒数。默认 60×（24 分钟一天）。 */
    dayNightCycleSeconds: 24 * 60,
    /** 时钟显示和 Cesium 光照刷新间隔，单位毫秒。 */
    updateIntervalMs: 250,
    /** 时间设置允许的年份范围。 */
    minYear: 1900,
    maxYear: 2100,
  },
  performanceMonitor: {
    /** 内存与网络流量速度的采样间隔。 */
    sampleIntervalMs: 1000,
    /** 网络延迟探测间隔。 */
    latencyProbeIntervalMs: 5000,
    /** 网络延迟探测超时，超时后显示“超时”。 */
    latencyProbeTimeoutMs: 4000,
    /** 延迟探测的查询参数名；流量统计会排除这些探测请求。 */
    latencyProbeParam: '__crts_perf_probe',
  },
  camera: {
    cabEyeHeight: 2.15,
    cabSeatOffset: -0.55,
    cabForwardOffset: 7,
    cabPitch: -Math.atan(4 / 60),
    cabVerticalFovDegrees: 55,
    cabNear: 0.15,
    cabHeadingSmoothing: 6,
    heading: 0,
    pitch: -0.42,
    range: 150,
    minRange: 35,
    maxRange: 900,
    smoothing: 5,
    // “第三人称后方/前方”：默认后方或前方 30°、高于车头 150 m、俯角 -10°；前方朝向与车头相反。
    // 左键/单指拖动只转动镜头朝向，不移动相机；滚轮/双指捏合调整相对车头高度并同步改变位置。
    // 车头位于视轴下方 20°，因此该视角使用 50° 竖直视场，避免列车落到画面外。
    fixedView: {
      elevationDegrees: 30,
      height: 150,
      minHeight: 20,
      maxHeight: 1500,
      dragDegreesPerPixel: 0.2,
      zoomSensitivity: 0.0015,
      pitchDegrees: -10,
      verticalFovDegrees: 50,
    },
  },
} as const;

export type SimulationSpeed = (typeof APP_CONFIG.simulation.speedOptions)[number];

/**
 * 线路与车站数据版本（“铁路数据版本”）：
 * - `formal`：正式分省 GeoJSON（`data/geojson/`），即 0.1 demo；
 * - `enriched`：OSM 标签增强数据（`data/enriched/`），优先 FlatGeobuf，失败逐级回退；
 * - `cnrail`：2.0 仅车站设施（`data/cnrail/`），沿用原分省 OSM 线路几何，追加 cnrail 线路分类/双线单线，
 *   并把省界选站与驾驶周边车站切换到 cnrail 车站/设施数据集；
 * - `cnrailFull`：2.0 (cnrail)（`data/cnrail-full/`），在 `cnrail` 基础上增量补齐 cnrail 缺失线路几何，
 *   同样使用 cnrail 车站/设施数据集。
 * - `osm3`：3.0（`data/osm3/`，默认），用更新版本的 OSM 全量分省几何整体替换线路几何，再继承 cnrail 分类/车站
 *   并保留仍缺失的 2.0 cnrail 增量线路；区段 ID 与 0.1 demo/2.0 不同，旧存档需切回 0.1 demo/2.0。
 * formal/enriched 的几何与要素顺序完全一致；cnrail 保留原几何，cnrailFull 只追加缺失线路；
 * osm3 使用新的 OSM 基础几何和顺序。
 */
export type RailwayDataSource = 'formal' | 'enriched' | 'cnrail' | 'cnrailFull' | 'osm3';

export const RAILWAY_DATA_SOURCE_OPTIONS = [
  { id: 'formal', name: '0.1 demo', description: '正式分省线路与 12306 车站资料' },
  { id: 'enriched', name: '1.0 OSM增强', description: 'OSM 标签增强线路（限速/电气化），车站资料不变' },
  { id: 'cnrail', name: '2.0 仅车站设施', description: '原有分省线路几何 + cnrail 车站/设施资料' },
  { id: 'cnrailFull', name: '2.0 (cnrail)', description: '增量补齐 cnrail 线路后的完整线路 + cnrail 车站/设施资料' },
  { id: 'osm3', name: '3.0', description: '默认：更新 OSM 全量分省几何 + cnrail 分类/车站（区段 ID 与 0.1 demo/2.0 不兼容）' },
] as const satisfies ReadonlyArray<{ id: RailwayDataSource; name: string; description: string }>;

export function isRailwayDataSource(value: unknown): value is RailwayDataSource {
  return value === 'formal' || value === 'enriched' || value === 'cnrail' || value === 'cnrailFull' || value === 'osm3';
}

/** 2.0 两种类型和 3.0 都使用 cnrail 车站/设施数据集与 cnrail 线路分类。 */
export function isCnrailDataSource(source: RailwayDataSource): boolean {
  return source === 'cnrail' || source === 'cnrailFull' || source === 'osm3';
}

/** 3.0 使用全新 OSM 区段 ID/顺序，和其他版本的旧区段 ID 不通用。 */
export function isOsm3DataSource(source: RailwayDataSource): boolean {
  return source === 'osm3';
}

/**
 * 存档与当前线路数据版本是否可安全互读。
 * formal/enriched/cnrail/cnrailFull 共用原几何/区段 ID（cnrailFull 只追加末尾要素），旧存档可跨它们读取；
 * 3.0 整体替换了几何与顺序，只能与同为 3.0 的存档互读。
 * 缺少来源字段的旧存档视为旧区段 ID 家族，在 3.0 下拒绝读取，避免同序号解析到错误区段。
 */
export function railwaySaveSourceCompatible(
  saved: RailwayDataSource | undefined,
  current: RailwayDataSource,
): boolean {
  if (saved === undefined) return current !== 'osm3';
  if (saved === current) return true;
  return !isOsm3DataSource(saved) && !isOsm3DataSource(current);
}

export function railwayDataSourceName(source: RailwayDataSource): string {
  return RAILWAY_DATA_SOURCE_OPTIONS.find((option) => option.id === source)?.name ?? source;
}

export const SETTINGS_VERSION = 2;

export interface GameSettings {
  sound: boolean;
  autosave: boolean;
  cameraRange: number;
  renderRadius: number;
  mapTiles: MapTileId;
  /** 选站界面瓦片：同时用于“选择出发位置”三维页与“选择始发线路与方向”二维弹窗。 */
  departureMapTiles: DialogMapTileId;
  /** 道岔界面瓦片：仅用于“过道岔选择方向”二维弹窗。 */
  junctionMapTiles: DialogMapTileId;
  /** 线路与车站数据版本；默认 3.0，其他版本需对应数据已部署。 */
  railwayData: RailwayDataSource;
  /** 界面主题：默认跟随系统，也可固定浅色/深色。 */
  theme: ThemeMode;
  /** 开发者选项：驾驶界面右上角显示性能监测；默认关闭。 */
  performanceMonitor: boolean;
  /** 本地设置结构版本；2 起默认同步现实时间并开启昼夜更替。 */
  settingsVersion: number;
  /** 时钟跟随现实时间；开启时 timeDayNight 必须同时为 true。 */
  timeUseRealTime: boolean;
  /** 昼夜更替（时间自动前进）；关闭后时钟冻结，使用现实时间也会关闭。 */
  timeDayNight: boolean;
  /** 手动时间（Unix 毫秒），现实时间关闭时使用。 */
  timeValue: number;
}

export const DEFAULT_SETTINGS: GameSettings = {
  sound: true,
  autosave: true,
  cameraRange: APP_CONFIG.camera.range,
  renderRadius: APP_CONFIG.data.renderRadius,
  mapTiles: DEFAULT_MAP_TILES,
  departureMapTiles: DEFAULT_DIALOG_MAP_TILES,
  junctionMapTiles: DEFAULT_JUNCTION_MAP_TILES,
  // 3.0 是新的默认线路数据；旧版与 2.0 仍保留，可手动切换。
  railwayData: 'osm3',
  theme: 'system',
  performanceMonitor: false,
  settingsVersion: SETTINGS_VERSION,
  // 直接进入游戏即跟随设备现实时间，并自动开启昼夜更替；用户仍可在“时间”菜单关闭。
  timeUseRealTime: true,
  timeDayNight: true,
  timeValue: Date.now(),
};
