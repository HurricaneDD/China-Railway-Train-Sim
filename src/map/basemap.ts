
export type BasemapId = 'street' | 'satellite' | 'plain' | 'amap-street' | 'amap-satellite' | 'amap-hybrid' | 'baidu-street' | 'baidu-satellite' | 'arcgis-street' | 'arcgis-satellite' | 'none';
export type BasemapCoordinateSystem = 'wgs84' | 'gcj02' | 'bd09';

/** Selectable 3D imagery sources. The 2D dialog maps share `DialogMapTileId` below. */
export type MapTileId = 'amap-satellite' | 'amap-hybrid' | 'amap-street' | 'bing' | 'baidu-satellite' | 'arcgis-satellite' | 'baidu-street' | 'arcgis-street';

export interface MapTileOption {
  id: MapTileId;
  name: string;
  /** Short explanation shown in the settings dialog. */
  detail: string;
  coordinateSystem: BasemapCoordinateSystem;
}

export interface BasemapProvider {
  id: Exclude<BasemapId, 'none'>;
  name: string;
  /** Coordinate system of the raster tiles. Vector line data must be converted to match. */
  coordinateSystem: BasemapCoordinateSystem;
  /** Short attribution drawn on the canvas. */
  attribution: string;
  minZoom: number;
  maxZoom: number;
  /** CSS pixels per tile at its native zoom. */
  tileSize: number;
  tileUrl(z: number, x: number, y: number): string;
  /** URL template for Cesium's UrlTemplateImageryProvider; {s} picks a subdomain. */
  tileUrlTemplate?: string;
  /** Optional transparent overlay (roads/labels) drawn above this provider's base tile. */
  overlayTileUrlTemplate?: string;
  /** Same overlay as `overlayTileUrlTemplate`, addressed by explicit tile indices for the 2D canvas. */
  overlayTileUrl?(z: number, x: number, y: number): string;
  subdomains?: string[];
}

/**
 * Esri and OpenStreetMap providers use WGS84 Web Mercator. The AMap
 * providers use GCJ-02 and the Baidu providers use BD-09MC (Baidu's own
 * ellipsoidal Mercator on BD-09 coordinates, TMS row order); the 2D maps
 * convert their WGS84 railway geometry to the matching display coordinates
 * before projecting it. Never mix a GCJ-02/BD-09MC tile with unconverted
 * WGS84 lines: the offset is typically several hundred metres to a few
 * kilometres.
 *
 * CARTO's public dark tiles currently render an "API KEY REQUIRED" watermark,
 * so they are not used. All street layers are drawn under a dark overlay.
 */
/** Only maponline0–3 resolve for Baidu tiles; requesting 4–9 fails DNS. */
const BAIDU_SUBDOMAINS = ['0', '1', '2', '3'];

export const BASEMAPS: Record<Exclude<BasemapId, 'none'>, BasemapProvider> = {
  street: {
    id: 'street',
    name: '街道',
    coordinateSystem: 'wgs84',
    attribution: 'Tiles © Esri — HERE, Garmin, © OpenStreetMap contributors',
    minZoom: 2,
    maxZoom: 19,
    tileSize: 256,
    tileUrl(z, x, y) {
      return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`;
    },
    tileUrlTemplate: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
  },
  'arcgis-street': {
    id: 'arcgis-street',
    name: 'ArcGIS 街道',
    coordinateSystem: 'wgs84',
    attribution: 'Tiles © Esri — HERE, Garmin, © OpenStreetMap contributors',
    minZoom: 2,
    maxZoom: 19,
    tileSize: 256,
    tileUrl(z, x, y) {
      return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`;
    },
    tileUrlTemplate: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
  },
  plain: {
    id: 'plain',
    name: '普通',
    coordinateSystem: 'wgs84',
    attribution: '© OpenStreetMap contributors',
    minZoom: 2,
    maxZoom: 19,
    tileSize: 256,
    tileUrl(z, x, y) {
      return `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
    },
  },
  satellite: {
    id: 'satellite',
    name: '卫星影像',
    coordinateSystem: 'wgs84',
    attribution: 'Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics',
    minZoom: 2,
    maxZoom: 19,
    tileSize: 256,
    tileUrl(z, x, y) {
      return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
    },
  },
  'arcgis-satellite': {
    id: 'arcgis-satellite',
    name: 'ArcGIS 卫星',
    coordinateSystem: 'wgs84',
    attribution: 'Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics',
    minZoom: 2,
    maxZoom: 19,
    tileSize: 256,
    tileUrl(z, x, y) {
      return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
    },
    tileUrlTemplate: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  },
  'amap-street': {
    id: 'amap-street',
    name: '高德街道',
    coordinateSystem: 'gcj02',
    attribution: '© 高德地图',
    minZoom: 3,
    maxZoom: 19,
    tileSize: 256,
    tileUrl(z, x, y) {
      const server = (x + y) % 4 + 1;
      return `https://webrd0${server}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x=${x}&y=${y}&z=${z}`;
    },
    tileUrlTemplate: 'https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}',
    subdomains: ['1', '2', '3', '4'],
  },
  'amap-satellite': {
    id: 'amap-satellite',
    name: '高德卫星',
    coordinateSystem: 'gcj02',
    attribution: '© 高德地图',
    minZoom: 3,
    maxZoom: 18,
    tileSize: 256,
    tileUrl(z, x, y) {
      const server = (x + y) % 4 + 1;
      return `https://webst0${server}.is.autonavi.com/appmaptile?style=6&x=${x}&y=${y}&z=${z}`;
    },
    tileUrlTemplate: 'https://webst0{s}.is.autonavi.com/appmaptile?style=6&x={x}&y={y}&z={z}',
    subdomains: ['1', '2', '3', '4'],
  },
  'amap-hybrid': {
    id: 'amap-hybrid',
    name: '高德卫星（带路网）',
    coordinateSystem: 'gcj02',
    attribution: '© 高德地图',
    minZoom: 3,
    maxZoom: 18,
    tileSize: 256,
    // style=6 is satellite imagery; style=8 is the transparent road/label overlay.
    tileUrl(z, x, y) {
      const server = (x + y) % 4 + 1;
      return `https://webst0${server}.is.autonavi.com/appmaptile?style=6&x=${x}&y=${y}&z=${z}`;
    },
    tileUrlTemplate: 'https://webst0{s}.is.autonavi.com/appmaptile?style=6&x={x}&y={y}&z={z}',
    overlayTileUrlTemplate: 'https://webst0{s}.is.autonavi.com/appmaptile?style=8&x={x}&y={y}&z={z}',
    overlayTileUrl(z, x, y) {
      const server = (x + y) % 4 + 1;
      return `https://webst0${server}.is.autonavi.com/appmaptile?style=8&x=${x}&y=${y}&z=${z}`;
    },
    subdomains: ['1', '2', '3', '4'],
  },
  'baidu-street': {
    id: 'baidu-street',
    name: '百度街道',
    coordinateSystem: 'bd09',
    attribution: '© 百度地图',
    minZoom: 3,
    maxZoom: 18,
    tileSize: 256,
    // Baidu tiles use their own pyramid: at zoom z one 256 px tile covers
    // 2^(26-z) metres of BD-09MC, x counts east of the prime meridian and y
    // counts north of the equator (no TMS flip). `tileUrl` receives those raw
    // Baidu indices; the 2D canvas layer converts the view centre and sizes.
    tileUrl(z, x, y) {
      const server = ((x + y) % BAIDU_SUBDOMAINS.length + BAIDU_SUBDOMAINS.length) % BAIDU_SUBDOMAINS.length;
      return `https://maponline${BAIDU_SUBDOMAINS[server]}.bdimg.com/onlinelabel/?qt=tile&x=${x}&y=${y}&z=${z}&styles=pl&scaler=1&p=1`;
    },
    tileUrlTemplate: 'https://maponline{s}.bdimg.com/onlinelabel/?qt=tile&x={x}&y={y}&z={z}&styles=pl&scaler=1&p=1',
    subdomains: BAIDU_SUBDOMAINS,
  },
  'baidu-satellite': {
    id: 'baidu-satellite',
    name: '百度卫星',
    coordinateSystem: 'bd09',
    attribution: '© 百度地图',
    minZoom: 3,
    maxZoom: 18,
    tileSize: 256,
    tileUrl(z, x, y) {
      const server = ((x + y) % BAIDU_SUBDOMAINS.length + BAIDU_SUBDOMAINS.length) % BAIDU_SUBDOMAINS.length;
      return `https://maponline${BAIDU_SUBDOMAINS[server]}.bdimg.com/it/u=x=${x};y=${y};z=${z};v=009;type=sate&fm=46`;
    },
    tileUrlTemplate: 'https://maponline{s}.bdimg.com/it/u=x={x};y={y};z={z};v=009;type=sate&fm=46',
    subdomains: BAIDU_SUBDOMAINS,
  },
};

/** Order matters: the first option is the default. */
export const MAP_TILE_OPTIONS: readonly MapTileOption[] = [
  { id: 'amap-satellite', name: '高德卫星', detail: '默认 · 卫星影像', coordinateSystem: 'gcj02' },
  { id: 'amap-hybrid', name: '高德卫星（带路网）', detail: '卫星影像叠加道路与地名', coordinateSystem: 'gcj02' },
  { id: 'amap-street', name: '高德街道', detail: '矢量街道地图', coordinateSystem: 'gcj02' },
  { id: 'baidu-satellite', name: '百度卫星', detail: '百度卫星影像 · BD-09MC 已配准到 WGS84', coordinateSystem: 'bd09' },
  { id: 'arcgis-satellite', name: 'ArcGIS 卫星', detail: 'Esri World Imagery · WGS84', coordinateSystem: 'wgs84' },
  { id: 'bing', name: 'Bing 卫星', detail: 'Cesium ion 影像，加载较慢', coordinateSystem: 'wgs84' },
];

export const DEFAULT_MAP_TILES: MapTileId = 'amap-satellite';

export function isMapTileId(value: unknown): value is MapTileId {
  return typeof value === 'string' && MAP_TILE_OPTIONS.some((option) => option.id === value);
}

/**
 * 选站界面（“选择出发位置”三维页与“选择始发线路与方向”弹窗）和道岔界面
 * （“过道岔选择方向”弹窗）共用的二维底图候选：高德卫星/卫星带路网/矢量街道、
 * 百度街道与 ArcGIS 街道。两个界面分别由 `departureMapTiles` 与
 * `junctionMapTiles` 独立保存，不再共用同一个设置值。
 */
export type DialogMapTileId = 'amap-hybrid' | 'amap-street' | 'amap-satellite' | 'baidu-street' | 'arcgis-street';

/** Order matters: the first option is the default. */
export const DIALOG_MAP_TILE_OPTIONS: readonly MapTileOption[] = [
  { id: 'amap-hybrid', name: '高德卫星（带路网）', detail: '卫星影像叠加道路与地名（默认）', coordinateSystem: 'gcj02' },
  { id: 'amap-street', name: '高德矢量街道', detail: '矢量街道地图', coordinateSystem: 'gcj02' },
  { id: 'amap-satellite', name: '高德卫星', detail: '卫星影像', coordinateSystem: 'gcj02' },
  { id: 'baidu-street', name: '百度街道', detail: '百度矢量街道 · BD-09MC 已配准到 WGS84', coordinateSystem: 'bd09' },
  { id: 'arcgis-street', name: 'ArcGIS 街道', detail: 'Esri World Street Map · WGS84', coordinateSystem: 'wgs84' },
];

export const DEFAULT_DIALOG_MAP_TILES: DialogMapTileId = 'amap-hybrid';
export const DEFAULT_JUNCTION_MAP_TILES: DialogMapTileId = DEFAULT_DIALOG_MAP_TILES;

export function isDialogMapTileId(value: unknown): value is DialogMapTileId {
  return typeof value === 'string'
    && DIALOG_MAP_TILE_OPTIONS.some((option) => option.id === value);
}
