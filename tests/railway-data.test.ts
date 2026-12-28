import { describe, expect, it } from 'vitest';
import { serialize } from 'flatgeobuf/geojson';
import { RailwayRepository, type BinaryFetcher, type JsonFetcher } from '../src/data/railway';
import { GameSession } from '../src/core/session';
import type { ProvinceInfo } from '../src/types';

const ADCODE = '110000';
const FORMAL_FILE = 'geojson/110000-北京市.geojson';
const ENRICHED_FILE = 'enriched/geojson/110000-北京市.geojson';
const FGB_FILE = 'enriched/fgb/110000-北京市.fgb';

/** 每次返回新对象：mergeEnrichedIndex 会改写 province.file/fallbackFile，测试间不能共享。 */
const province = (): ProvinceInfo => ({
  adcode: ADCODE,
  province: '北京市',
  short_name: '北京',
  type: '直辖市',
  file: FORMAL_FILE,
  feature_count: 1,
  point_count: 2,
  size_bytes: 1000,
});

const formalIndex = () => ({ type: 'province_index', provinces: [province()] });
const enrichedIndex = { provinces: [{ adcode: ADCODE, file: ENRICHED_FILE }] };

function feature(properties: Record<string, unknown> = {}) {
  return {
    type: 'Feature',
    properties: {
      province: '北京市',
      osm_id: '1',
      code: 6101,
      fclass: 'rail',
      name: '测试线',
      layer: 0,
      bridge: 'F',
      tunnel: 'F',
      ...properties,
    },
    geometry: { type: 'MultiLineString', coordinates: [[[116.4, 39.9], [116.401, 39.901]]] },
  };
}

function provinceCollection(properties: Record<string, unknown> = {}) {
  return { type: 'FeatureCollection', features: [feature(properties)] };
}

function fgb(properties: Record<string, unknown> = {}): ArrayBuffer {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const bytes = serialize(provinceCollection(properties) as any);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

interface JsonFixture {
  fetcher: JsonFetcher;
  calls: string[];
}

function jsonFetcher(routes: Record<string, unknown>): JsonFixture {
  const calls: string[] = [];
  const fetcher: JsonFetcher = async <T>(path: string): Promise<T> => {
    calls.push(path);
    if (path in routes) return routes[path] as T;
    throw new Error(`404 ${path}`);
  };
  return { fetcher, calls };
}

interface BinaryFixture {
  fetcher: BinaryFetcher;
  calls: string[];
}

function binaryFetcher(routes: Record<string, ArrayBuffer>): BinaryFixture {
  const calls: string[] = [];
  const fetcher: BinaryFetcher = async (path, onProgress) => {
    calls.push(path);
    const buffer = routes[path];
    if (!buffer) throw new Error(`404 ${path}`);
    onProgress?.({ loadedBytes: buffer.byteLength, totalBytes: buffer.byteLength, ratio: 1 });
    return buffer;
  };
  return { fetcher, calls };
}

async function loadProvince(repository: RailwayRepository): Promise<void> {
  await repository.loadIndex();
  await repository.load('北京市');
}

describe('铁路数据版本加载链', () => {
  it('旧版只读正式索引与正式 GeoJSON，不带增强标签', async () => {
    const json = jsonFetcher({ 'provinces_index.json': formalIndex(), [FORMAL_FILE]: provinceCollection() });
    const binary = binaryFetcher({});
    const repository = new RailwayRepository(json.fetcher, binary.fetcher);

    await loadProvince(repository);

    expect(repository.source).toBe('formal');
    expect(json.calls).toEqual(['provinces_index.json', FORMAL_FILE]);
    expect(binary.calls).toEqual([]);
    const segment = repository.network.segments.get('110000:0:0');
    expect(segment?.properties.maxspeed).toBeUndefined();
    expect(segment?.properties.electrified).toBeUndefined();
  });

  it('2.0 (cnrail) 合并完整索引、更新计数并允许追加省级条目', async () => {
    const fullIndex = {
      type: 'province_index',
      provinces: [
        {
          adcode: ADCODE, province: '北京市', short_name: '北京', type: '直辖市',
          file: 'cnrail-full/geojson/110000-北京市.geojson',
          feature_count: 10, point_count: 20, size_bytes: 999,
        },
        {
          adcode: '710000', province: '台湾省', short_name: '台湾', type: '省',
          file: 'cnrail-full/geojson/710000-台湾省.geojson',
          feature_count: 2, point_count: 4, size_bytes: 500,
        },
      ],
    };
    const json = jsonFetcher({
      'provinces_index.json': formalIndex(),
      'cnrail-full/provinces_index.json': fullIndex,
    });
    const binary = binaryFetcher({});
    const repository = new RailwayRepository(json.fetcher, binary.fetcher, { source: 'cnrailFull' });

    await repository.loadIndex();

    expect(repository.source).toBe('cnrailFull');
    expect(repository.provinces).toHaveLength(2);
    expect(repository.provinces[0]).toMatchObject({
      file: 'cnrail-full/geojson/110000-北京市.geojson',
      fallbackFile: FORMAL_FILE,
      feature_count: 10,
      point_count: 20,
      size_bytes: 999,
    });
    expect(repository.provinces[1]).toMatchObject({
      adcode: '710000', province: '台湾省', file: 'cnrail-full/geojson/710000-台湾省.geojson',
      feature_count: 2,
    });
    expect(json.calls).toEqual(['provinces_index.json', 'cnrail-full/provinces_index.json']);
  });

  it('3.0 将分省来源指向 osm3 并保留旧正式回退', async () => {
    const osm3Index = { type: 'province_index', provinces: [{
      adcode: ADCODE, province: '北京市', short_name: '北京', type: '直辖市',
      file: 'osm3/geojson/110000-北京市.geojson', feature_count: 20, point_count: 40, size_bytes: 2048,
    }] };
    const json = jsonFetcher({ 'provinces_index.json': formalIndex(), 'osm3/provinces_index.json': osm3Index });
    const binary = binaryFetcher({});
    const repository = new RailwayRepository(json.fetcher, binary.fetcher, { source: 'osm3' });

    await repository.loadIndex();

    expect(repository.source).toBe('osm3');
    expect(repository.provinces[0]).toMatchObject({
      file: 'osm3/geojson/110000-北京市.geojson', fallbackFile: FORMAL_FILE,
      feature_count: 20, point_count: 40, size_bytes: 2048,
    });
    expect(json.calls).toEqual(['provinces_index.json', 'osm3/provinces_index.json']);
  });

  it('新版优先加载 FlatGeobuf，并解析限速/电气化标签', async () => {
    const json = jsonFetcher({ 'provinces_index.json': formalIndex(), 'enriched/provinces_index.json': enrichedIndex });
    const binary = binaryFetcher({
      [FGB_FILE]: fgb({ maxspeed: '120', electrified: 'contact_line', voltage: '25000', frequency: '50' }),
    });
    const repository = new RailwayRepository(json.fetcher, binary.fetcher, { source: 'enriched' });

    await loadProvince(repository);

    expect(repository.provinces[0].file).toBe(ENRICHED_FILE);
    expect(repository.provinces[0].fallbackFile).toBe(FORMAL_FILE);
    expect(binary.calls).toEqual([FGB_FILE]);
    expect(json.calls).toEqual(['provinces_index.json', 'enriched/provinces_index.json']);
    const segment = repository.network.segments.get('110000:0:0');
    expect(segment?.properties).toMatchObject({
      maxspeed: '120',
      electrified: 'contact_line',
      voltage: '25000',
      frequency: '50',
      name: '测试线',
    });
  });

  it('FlatGeobuf 失败时回退增强 GeoJSON', async () => {
    const json = jsonFetcher({
      'provinces_index.json': formalIndex(),
      'enriched/provinces_index.json': enrichedIndex,
      [ENRICHED_FILE]: provinceCollection({ maxspeed: '160' }),
    });
    const binary = binaryFetcher({});
    const repository = new RailwayRepository(json.fetcher, binary.fetcher, { source: 'enriched' });

    await loadProvince(repository);

    expect(binary.calls).toEqual([FGB_FILE]);
    expect(json.calls).toEqual(['provinces_index.json', 'enriched/provinces_index.json', ENRICHED_FILE]);
    expect(repository.network.segments.get('110000:0:0')?.properties.maxspeed).toBe('160');
  });

  it('增强索引和 FGB 均不可用时回退正式数据且不报错', async () => {
    const json = jsonFetcher({ 'provinces_index.json': formalIndex(), [FORMAL_FILE]: provinceCollection() });
    const binary = binaryFetcher({});
    const repository = new RailwayRepository(json.fetcher, binary.fetcher, { source: 'enriched' });

    await loadProvince(repository);

    expect(repository.provinces[0].file).toBe(FORMAL_FILE);
    expect(binary.calls).toEqual([FGB_FILE]);
    expect(json.calls).toEqual(['provinces_index.json', 'enriched/provinces_index.json', FORMAL_FILE]);
    expect(repository.network.segments.get('110000:0:0')?.properties.maxspeed).toBeUndefined();
  });

  it('FlatGeobuf 加载上报下载与解析进度', async () => {
    const json = jsonFetcher({ 'provinces_index.json': formalIndex(), 'enriched/provinces_index.json': enrichedIndex });
    const binary = binaryFetcher({ [FGB_FILE]: fgb({ maxspeed: '80' }) });
    const repository = new RailwayRepository(json.fetcher, binary.fetcher, { source: 'enriched' });
    const phases: string[] = [];

    await repository.loadIndex();
    await repository.load('北京市', (progress) => phases.push(`${progress.phase}:${progress.ratio}`));

    expect(phases[0]).toBe('download:1');
    expect(phases).toContain('parse:0');
    expect(phases).toContain('parse:1');
    expect(phases[phases.length - 1]).toBe('done:1');
  });
});

describe('运行中切换铁路数据版本', () => {
  it('驾驶中拒绝切换，保持当前数据源不变', async () => {
    const session = new GameSession();
    session.running = true;
    await expect(session.setRailwayDataSource('enriched')).rejects.toThrow('返回主菜单');
    expect(session.railway.source).toBe('formal');
  });
});
