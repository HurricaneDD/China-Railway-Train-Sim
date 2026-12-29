import type { PendingStation, Station, StationResult } from '../types';
import { fetchJson } from '../utils/assets';

interface StationDataset {
  type: 'station_dataset';
  stations: Station[];
  pending_stations: PendingStation[];
}

/** Injectable so nested tools can resolve their own data path; main app uses fetchJson. */
export type StationJsonFetcher = <T>(path: string) => Promise<T>;

/** 线路数据版本对应的车站数据集：旧版/OSM 增强共用正式车站，cnrail 2.0 使用独立车站文件。 */
export type StationDatasetSource = 'formal' | 'cnrail';

const STATION_DATASET_FILES: Record<StationDatasetSource, string> = {
  formal: 'stations.json',
  cnrail: 'cnrail/stations.json',
};

/** 主键：cnrail 车站使用 kid；旧版正式数据回退到电报码。 */
export function stationKey(station: Pick<Station, 'id' | 'telecode'>): string {
  return station.id || station.telecode;
}

/**
 * 车站的显示名称。正式数据已提供带“站”的 full_name；cnrail 2.0 也把原始
 * 名称（含“所/段/场”等设施后缀）放在 full_name，不再统一追加“站”。
 */
export function stationDisplayLabel(station: Pick<Station, 'name' | 'full_name'>): string {
  const fullName = station.full_name?.trim();
  if (fullName) return fullName;
  const name = station.name.trim();
  return name.endsWith('站') ? name : `${name}站`;
}

const MUNICIPALITIES = new Set(['北京市', '上海市', '天津市', '重庆市']);

/**
 * Province/city caption for station lists. Municipalities repeat the same name
 * in province and city, so use the district parsed from the leading address.
 * Falls back to the single municipality name when the address has no district.
 */
export function stationRegionLabel(station: Pick<Station, 'province' | 'city' | 'address'>): string {
  if (!MUNICIPALITIES.has(station.province)) return `${station.province} · ${station.city}`;
  if (station.address?.startsWith(station.province)) {
    const district = station.address.slice(station.province.length).match(/^(.+?[区县])/)?.[1];
    if (district) return `${station.province} ${district}`;
  }
  return station.province;
}

export class StationRepository {
  stations: Station[] = [];
  pending: PendingStation[] = [];
  private loaded = false;

  constructor(
    private readonly loadJson: StationJsonFetcher = fetchJson,
    readonly dataset: StationDatasetSource = 'formal',
  ) {}

  /** 当前数据集在 data/ 下的相对路径。 */
  get file(): string {
    return STATION_DATASET_FILES[this.dataset];
  }

  async load(): Promise<void> {
    if (this.loaded) return;
    const data = await this.loadJson<StationDataset>(this.file);
    if (data.type !== 'station_dataset' || !Array.isArray(data.stations) || !Array.isArray(data.pending_stations)) {
      throw new Error('车站数据格式不正确');
    }
    this.stations = data.stations.filter((station) => Number.isFinite(station.longitude) && Number.isFinite(station.latitude));
    this.pending = data.pending_stations.map((station) => ({ ...station, pending: true as const }));
    this.loaded = true;
  }

  get provinces(): string[] {
    return [...new Set(this.stations.map((station) => station.province))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
  }

  cities(province: string): string[] {
    return [...new Set(this.stations.filter((station) => station.province === province).map((station) => station.city))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
  }

  search(query: string, province = '', city = '', limit = 60): StationResult[] {
    const normalized = query.trim().toUpperCase().replace(/\s/g, '').replace(/站$/, '');
    const pool: StationResult[] = province || city || normalized ? [...this.stations, ...this.pending] : this.stations;
    return pool
      .filter((station) => {
        if (station.pending) return !province && !city;
        return (!province || station.province === province) && (!city || station.city === city);
      })
      .map((station) => ({ station, score: this.score(station, normalized) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || a.station.name.localeCompare(b.station.name, 'zh-CN') || stationKey(a.station).localeCompare(stationKey(b.station)))
      .slice(0, limit)
      .map((entry) => entry.station);
  }

  /**
   * 按车站主键回查（cnrail 使用 kid，旧版正式数据使用电报码）。
   * 三维地图实体 id 使用同一个 `stationKey`，点选车站圆点或站名后必须按此键查找；
   * 不能只用电报码，否则 cnrail/3.0 车站（kid 与电报码不同，且不少设施没有电报码）无法打开车站始发界面。
   */
  byKey(key: string): Station | undefined {
    return this.stations.find((station) => stationKey(station) === key);
  }

  byCode(code: string): Station | undefined {
    return this.stations.find((station) => station.telecode === code);
  }

  nearest(point: { lon: number; lat: number }, province?: string): Station | undefined {
    let best: Station | undefined;
    let bestDistance = Infinity;
    for (const station of this.stations) {
      if (province && station.province !== province) continue;
      const d = Math.hypot((station.longitude - point.lon) * Math.cos(point.lat * Math.PI / 180), station.latitude - point.lat);
      if (d < bestDistance) {
        best = station;
        bestDistance = d;
      }
    }
    return best;
  }

  private score(station: StationResult, query: string): number {
    if (!query) return station.pending ? 0 : 1;
    const names = station.pending ? [station.name] : [station.name, station.full_name, station.name_alt ?? '', station.city, station.province];
    if (station.telecode === query) return 120;
    if (names.some((name) => name.toUpperCase().replace(/站$/, '') === query)) return 110;
    if (station.telecode.startsWith(query)) return 90;
    if (names.some((name) => name.toUpperCase().startsWith(query))) return 75;
    return names.some((name) => name.toUpperCase().includes(query)) ? 50 : 0;
  }
}
