import { describe, expect, it, vi } from 'vitest';
import { isCnrailDataSource, isRailwayDataSource, railwayDataSourceName, railwaySaveSourceCompatible } from '../src/config';
import { RailNetwork } from '../src/data/railway';
import { StationRepository, stationDisplayLabel, stationKey } from '../src/data/stations';
import { CNRAIL_LINE_CLASSES, cnrailLineColor, cnrailLineDisplayWidth, isCnrailLineClass } from '../src/data/cnrailLines';
import { buildStationDeparture } from '../src/data/stationDeparture';
import type { ProvinceInfo, Station } from '../src/types';

vi.mock('../src/utils/assets', () => ({ fetchJson: vi.fn(), fetchBinary: vi.fn() }));

const province = { adcode: '320000', province: '江苏省', file: 'geojson/320000-江苏省.geojson' } as ProvinceInfo;

const station = {
  id: 'kid-1', telecode: '', name: '测试南', full_name: '测试南站', province: '江苏省', city: '南京市',
  city_raw: '南京市', address: '江苏省南京市', lon: 118, lat: 32, longitude: 118, latitude: 32,
  category: 'station1', categoryLabel: '主要车站（客/货）', source: 'cnrail',
} as Station;

function cnFeature() {
  return {
    type: 'Feature',
    properties: {
      osm_id: '1', code: 6101, layer: 0, bridge: 'F', tunnel: 'F', name: '测试高速线',
      cnrail_class: 'hsr', cnrail_tracks: 2, cnrail_id: 'line-1', cnrail_name: '测试高速线',
      cnrail_source: 'name', cnrail_tile_type: 'HSR2', cnrail_color: '#ff3300',
    },
    geometry: { type: 'MultiLineString', coordinates: [[[118, 32], [118.01, 32]]] },
  };
}

describe('cnrail 2.0 数据版本', () => {
  it('在设置选项中提供 0.1 demo / 1.0 OSM增强 / 2.0 / 3.0 名称', () => {
    expect(isRailwayDataSource('cnrail')).toBe(true);
    expect(isRailwayDataSource('cnrailFull')).toBe(true);
    expect(isRailwayDataSource('osm3')).toBe(true);
    expect(isRailwayDataSource('formal')).toBe(true);
    expect(isRailwayDataSource('enriched')).toBe(true);
    expect(isRailwayDataSource('future')).toBe(false);
    expect(railwayDataSourceName('formal')).toBe('0.1 demo');
    expect(railwayDataSourceName('enriched')).toBe('1.0 OSM增强');
    expect(railwayDataSourceName('cnrail')).toBe('2.0 仅车站设施');
    expect(railwayDataSourceName('cnrailFull')).toBe('2.0 (cnrail)');
    expect(railwayDataSourceName('osm3')).toBe('3.0');
  });

  it('3.0 使用 cnrail 分类/车站，但区段版本与旧版不可混用', () => {
    expect(isCnrailDataSource('osm3')).toBe(true);
    expect(isCnrailDataSource('formal')).toBe(false);
    expect(railwaySaveSourceCompatible(undefined, 'formal')).toBe(true);
    expect(railwaySaveSourceCompatible(undefined, 'osm3')).toBe(false);
    expect(railwaySaveSourceCompatible('formal', 'cnrailFull')).toBe(true);
    expect(railwaySaveSourceCompatible('formal', 'osm3')).toBe(false);
    expect(railwaySaveSourceCompatible('osm3', 'formal')).toBe(false);
    expect(railwaySaveSourceCompatible('osm3', 'osm3')).toBe(true);
  });

  it('线路分类定义覆盖六类且颜色/宽度可用', () => {
    expect(CNRAIL_LINE_CLASSES.map(item => item.id)).toEqual(['hsr', 'fast', 'intercity', 'passenger', 'freight', 'other']);
    expect(isCnrailLineClass('intercity')).toBe(true);
    expect(isCnrailLineClass('unknown')).toBe(false);
    expect(cnrailLineColor('hsr')).toMatch(/^#[0-9a-f]{6}$/);
    expect(cnrailLineDisplayWidth('passenger', 2)).toBeGreaterThan(cnrailLineDisplayWidth('passenger', 1));
  });

  it('RailNetwork 读取 cnrail 线路属性并保留几何/区段 ID', async () => {
    const network = new RailNetwork(async <T>() => ({ type: 'FeatureCollection', features: [cnFeature()] }) as T);
    await network.loadProvince(province);
    const segment = network.segments.get('320000:0:0');
    expect(segment?.properties).toMatchObject({
      name: '测试高速线',
      cnrailClass: 'hsr',
      cnrailTracks: 2,
      cnrailId: 'line-1',
      cnrailName: '测试高速线',
      cnrailSource: 'name',
      cnrailTileType: 'HSR2',
      cnrailColor: '#ff3300',
    });
    expect(segment?.points).toEqual([{ lon: 118, lat: 32 }, { lon: 118.01, lat: 32 }]);
  });

  it('非法 cnrail 属性被忽略而非把线路过滤掉', async () => {
    const feature = cnFeature();
    feature.properties.cnrail_class = 'space-elevator';
    feature.properties.cnrail_tracks = 7;
    const network = new RailNetwork(async <T>() => ({ type: 'FeatureCollection', features: [feature] }) as T);
    await network.loadProvince(province);
    const segment = network.segments.get('320000:0:0');
    expect(segment).toBeDefined();
    expect(segment?.properties.cnrailClass).toBeUndefined();
    expect(segment?.properties.cnrailTracks).toBeUndefined();
  });

  it('车站可用 kid 作为主键，设施显示名不追加“站”', () => {
    expect(stationKey(station)).toBe('kid-1');
    expect(stationKey({ ...station, id: undefined, telecode: 'ABC' })).toBe('ABC');
    expect(stationDisplayLabel(station)).toBe('测试南站');
    expect(stationDisplayLabel({ name: '西安机务段', full_name: '西安机务段' })).toBe('西安机务段');
    expect(stationDisplayLabel({ name: '南京南', full_name: '' })).toBe('南京南站');
  });

  it('地图点选按车站主键回查：cnrail kid 与正式电报码都能命中', async () => {
    const formalStation = {
      telecode: 'ABC', name: '正式站', full_name: '正式站', province: '江苏省', city: '南京市',
      city_raw: '南京市', address: null, lon: 118, lat: 32, longitude: 118, latitude: 32,
    } as Station;
    const repository = new StationRepository(async <T>() => ({
      type: 'station_dataset', stations: [station, formalStation], pending_stations: [],
    }) as T, 'cnrail');
    await repository.load();
    expect(repository.byKey('kid-1')?.name).toBe('测试南');
    expect(repository.byKey('ABC')?.name).toBe('正式站');
    expect(repository.byKey('missing')).toBeUndefined();
    // 不带 kid 的旧版数据仍按电报码作为 stationKey。
    expect(stationKey(formalStation)).toBe('ABC');
  });

  it('cnrail 车站数据集读取独立路径', async () => {
    const calls: string[] = [];
    const repository = new StationRepository(async <T>(path: string) => {
      calls.push(path);
      return { type: 'station_dataset', stations: [], pending_stations: [] } as T;
    }, 'cnrail');
    await repository.load();
    expect(repository.file).toBe('cnrail/stations.json');
    expect(calls).toEqual(['cnrail/stations.json']);
  });

  it('车站始发快照保留线路类别/颜色/双线信息', async () => {
    const network = new RailNetwork(async <T>() => ({ type: 'FeatureCollection', features: [cnFeature()] }) as T);
    await network.loadProvince(province);
    const line = buildStationDeparture(network, station).lines[0];
    expect(line.lineClass).toBe('hsr');
    expect(line.lineColor).toBe('#ff3300');
    expect(line.lineTracks).toBe(2);
  });
});
