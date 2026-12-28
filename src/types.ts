import type { RailwayDataSource } from './config';
import type { CnrailLineClass } from './data/cnrailLines';

export interface LonLat {
  lon: number;
  lat: number;
}

/** 沿线相邻车站；来自 cnrail 连接数据的 adj。 */
export interface StationNeighbour {
  id?: string;
  name?: string;
}

/** 线路某一方向的终点；status=END 表示该方向即线路端点。 */
export interface StationDestination extends StationNeighbour {
  status?: string;
}

export interface StationConnectionDirection {
  adjacent?: StationNeighbour | null;
  destination?: StationDestination | null;
}

/**
 * cnrail 2.0 车站连接：prev/next 分别表示线路序列中向线路起点/终点方向
 * 的相邻站与终点，保留原始站点关系；不把数据推断成“上行/下行”。
 */
export interface StationConnection {
  lineId?: string;
  lineName?: string;
  lineApiName?: string;
  lineColor?: string;
  lineRailType?: string;
  lineClass?: CnrailLineClass;
  tracks?: 1 | 2 | null;
  prev: StationConnectionDirection[];
  next: StationConnectionDirection[];
  previousTerminus?: StationNeighbour;
  nextTerminus?: StationNeighbour;
}

export interface Station extends LonLat {
  /** cnrail 车站 POI 主键（kid）；旧版正式数据没有该字段，仍使用电报码作为键。 */
  id?: string;
  telecode: string;
  name: string;
  full_name: string;
  province: string;
  city: string;
  city_raw: string;
  address: string | null;
  longitude: number;
  latitude: number;
  longitude_gcj02?: number;
  latitude_gcj02?: number;
  name_alt?: string;
  province_inferred?: boolean;
  city_inferred?: boolean;
  /** cnrail 2.0 车站类别（station0…stationf5、marshaling_yard1/2、signal_station、facility…）。 */
  category?: string;
  categoryLabel?: string;
  /** cnrail 地图图层中的原始 type/icon/level；用于追溯和后续筛选。 */
  siteType?: string;
  siteIcon?: string;
  siteLevel?: number;
  /** 是否有旅客列车服务（来自 cnrail trainservice 字段）。 */
  isPassenger?: boolean;
  /** 是否为铁路车站/线路所等站类点位；动车整备场、货场等设施为 false。 */
  isStation?: boolean;
  district?: string;
  /** cnrail 的原始行政区字符串，例如“中国 北京市 丰台区”。 */
  location?: string;
  operatingBureau?: string;
  operatorLogos?: string[];
  operators?: string[];
  trainservice?: string[];
  layout?: string;
  firstOp?: string;
  status?: string;
  source?: 'cnrail';
  /** 经过该站的 cnrail 线路 ID；完整的前后站/终点方向在 cnrail/station_connections.json。 */
  lineIds?: string[];
  /** 车站所在线路的正线连接与终点方向；当前运行时不会加载，预留给后续调用。 */
  connections?: StationConnection[];
}

export interface PendingStation {
  id?: string;
  telecode: string;
  name: string;
  pending: true;
  /** cnrail 待补坐标站点的可选元数据。 */
  category?: string;
  categoryLabel?: string;
  province?: string;
  city?: string;
}

export type StationResult = (Station & { pending?: false }) | PendingStation;

export interface ProvinceInfo {
  adcode: string;
  province: string;
  short_name: string;
  type: string;
  file: string;
  feature_count: number;
  point_count: number;
  size_bytes: number;
  /** 新版数据（data/enriched/）加载失败时回退的正式文件路径，仅索引合并阶段写入。 */
  fallbackFile?: string;
}

export interface RailProperties {
  province: string;
  osmId: string;
  code?: number;
  fclass?: string;
  name: string;
  layer: number;
  bridge: boolean;
  tunnel: boolean;
  /** 以下为可选新版数据（data/enriched/）带来的原始 OSM 标签，旧版数据不含这些键。 */
  maxspeed?: string;
  electrified?: string;
  /** OSM 把接触网电压/频率拆成独立键（如 voltage=25000, frequency=50），与 electrified 配合显示。 */
  voltage?: string;
  frequency?: string;
  gauge?: string;
  usage?: string;
  service?: string;
  tracks?: string;
  'railway:ref'?: string;
  /** 以下为 cnrail 2.0 线路属性（data/cnrail/geojson）；旧数据不含这些键。 */
  cnrailClass?: CnrailLineClass;
  cnrailTracks?: 1 | 2;
  cnrailId?: string;
  cnrailName?: string;
  cnrailRailType?: string;
  cnrailDesignSpeed?: string;
  cnrailElectrification?: string;
  cnrailSource?: string;
  cnrailTileType?: string;
  cnrailColor?: string;
}

export interface RailSegment {
  id: string;
  properties: RailProperties;
  points: LonLat[];
  cumulative: number[];
  length: number;
  startNode: string;
  endNode: string;
}

export interface RailNode extends LonLat {
  id: string;
  layer: number;
  bridge: boolean;
  tunnel: boolean;
  segmentIds: string[];
}

export interface SnapResult {
  segmentId: string;
  offset: number;
  position: LonLat;
  distance: number;
}

/** A nearby original rail segment offered as a starting line. */
export interface StationDepartureLine {
  segmentId: string;
  name: string;
  /** cnrail 2.0 线路类别；旧版数据无该字段。 */
  lineClass?: CnrailLineClass;
  lineColor?: string;
  lineTracks?: 1 | 2;
  /** Metres from the station coordinate to the nearest point on this line. */
  distance: number;
  /** Nearest offset along the original segment (the departure point). */
  offset: number;
  segmentLength: number;
  /** Coordinate-ascending tangent at the departure point. */
  heading: number;
  bridge: boolean;
  tunnel: boolean;
  /** Local display polyline around the departure point. */
  points: LonLat[];
}

/** Local, display-only snapshot around a station. No yard or track numbering. */
export interface StationDeparture {
  station: Station;
  center: LonLat;
  radius: number;
  lines: StationDepartureLine[];
  truncated: boolean;
}

export interface RoutePoint extends LonLat {
  height: number;
  heading: number;
  travelled: number;
}

export interface JunctionOption {
  segmentId: string;
  name: string;
  bearing: number;
  direction: string;
  nextStation: string;
  angle: number;
  preview: LonLat[];
  previewLength: number;
  stopReason: string;
  confidence: 'derived' | 'uncertain';
  reason: string;
}

export interface JunctionContextTrack {
  segmentId: string;
  name: string;
  bridge: boolean;
  tunnel: boolean;
  points: LonLat[];
}

/** Static snapshot for the two-dimensional nearby-track map in the junction prompt. */
export interface JunctionContext {
  center: LonLat;
  /** Approach geometry ordered from behind the train toward the junction. */
  incoming: LonLat[];
  tracks: JunctionContextTrack[];
}

export interface JunctionRequest {
  nodeId: string;
  atSegmentEnd: boolean;
  options: JunctionOption[];
  currentName: string;
  incomingBearing: number;
  context: JunctionContext;
  diagnostics: unknown;
}

export type Reverser = -1 | 0 | 1;

/** cab：驾驶室；free：第三人称自由；fixed：第三人称后方；fixed-front：第三人称前方。 */
export type CameraMode = 'cab' | 'free' | 'fixed' | 'fixed-front';

export interface TrainState {
  velocity: number;
  throttle: number;
  brakeCommand: number;
  brakeActual: number;
  brakePipe: number;
  acceleration: number;
  tractionForce: number;
  brakeForce: number;
  resistanceForce: number;
  gradeForce: number;
  slope: number;
  reverser: Reverser;
  sandRemaining: number;
  adhesionLimited: boolean;
}

export interface SavePosition {
  province: string;
  segmentId: string;
  offset: number;
  direction: 1 | -1;
  travelled: number;
}

export interface GameSave {
  id: string;
  name: string;
  version: 1;
  savedAt: string;
  /** 可选：创建存档时使用的线路数据版本；旧存档没有该字段。 */
  railwayData?: RailwayDataSource;
  position: SavePosition;
  train: TrainState;
  elapsed: number;
  routeHistory: RoutePoint[];
  consist: typeof import('./config').APP_CONFIG.train.cars;
}

export interface StoredSettings {
  sound: boolean;
  autosave: boolean;
  cameraRange: number;
  renderRadius: number;
}

export function isStation(station: StationResult): station is Station & { pending?: false } {
  return !station.pending;
}
