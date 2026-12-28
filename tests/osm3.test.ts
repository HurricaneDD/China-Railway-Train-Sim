import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RailNetwork } from '../src/data/railway';
import type { ProvinceInfo } from '../src/types';

const read = (file: string) => JSON.parse(readFileSync(new URL(`../data/${file}`, import.meta.url), 'utf8'));

describe('3.0 全量 OSM 线路数据', () => {
  it('33 省索引、要素规模与拓扑检查报告存在', () => {
    const index = read('osm3/provinces_index.json');
    expect(index.metadata.source_replication_timestamp).toBe('2025-08-12T20:21:30Z');
    expect(index.provinces).toHaveLength(33);
    expect(index.provinces.every((p: ProvinceInfo) => p.file.startsWith('osm3/geojson/'))).toBe(true);
    expect(index.metadata.feature_total).toBe(402649);
    expect(index.metadata.residual_cnrail_feature_count).toBe(16);
    const report = read('osm3/topology_report.json');
    expect(report.new_3_0.segments).toBe(376263);
    expect(report.old_formal.segments).toBe(299121);
    expect(report.comparison.segment_growth_pct).toBeGreaterThan(20);
  });

  it('3.0 省文件使用新 OSM 几何、新顺序和 2.0 继承分类', async () => {
    const index = read('osm3/provinces_index.json');
    const beijing = index.provinces.find((province: ProvinceInfo) => province.adcode === '110000');
    expect(beijing).toBeDefined();
    const raw = read(beijing.file);
    const fetcher = async <T>(file: string): Promise<T> => read(file) as T;
    const network = new RailNetwork(fetcher);
    await network.loadProvince(beijing);
    let rawParts = 0;
    raw.features.forEach((feature: { properties: Record<string, unknown>; geometry: { type: string; coordinates: number[][][] } }, featureIndex: number) => {
      const props = feature.properties;
      if (props.code !== 6101 || feature.geometry.type !== 'MultiLineString') return;
      feature.geometry.coordinates.forEach((part: number[][], partIndex: number) => {
        if (part.length < 2) return;
        rawParts++;
        expect(network.segments.get(`110000:${featureIndex}:${partIndex}`)).toBeDefined();
      });
    });
    expect(rawParts).toBeGreaterThan(7000);
    expect(raw.features.length).toBeGreaterThan(11000);
    const segment = network.segments.values().next().value;
    expect(segment?.properties.province).toBe('北京市');
    expect(segment?.properties.cnrailClass).toBeDefined();
    expect(network.segments.get('110000:0:0')).toBeDefined();
  });
});
