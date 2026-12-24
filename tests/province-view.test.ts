import { describe, expect, it } from 'vitest';
import { provinceOverviewRectangle } from '../src/map/provinceView';

const center = (bounds: { west: number; south: number; east: number; north: number }) => ({
  lon: (bounds.west + bounds.east) / 2,
  lat: (bounds.south + bounds.north) / 2,
});

describe('省份预览取景矩形', () => {
  const qinghai = { west: 89.4, south: 31.6, east: 103.1, north: 39.2 };
  const shanxi = { west: 110.2, south: 34.6, east: 114.6, north: 40.7 };

  it('桌面分栏时省份中心位于画布 70%，对应右 60% 区域中央', () => {
    const view = provinceOverviewRectangle(qinghai, 1848 / 914, 0.6);
    expect(view.centerFractionX).toBeCloseTo(0.7, 6);
    expect(view.centerFractionY).toBeCloseTo(0.5, 6);
    const provinceCenter = center(qinghai);
    const rectFraction = (provinceCenter.lon - view.rectangle.west) / (view.rectangle.east - view.rectangle.west);
    // Cesium 会在取景矩形四周再留 5%，所以屏幕比例 = 2.5% + 矩形内比例 × 95%。
    expect(0.025 + rectFraction * 0.95).toBeCloseTo(0.7, 5);
    expect(center(view.rectangle).lon).toBeLessThan(provinceCenter.lon);
  });

  it('取景矩形的宽高比与画布一致，且包含完整省份', () => {
    const aspect = 1848 / 914;
    const view = provinceOverviewRectangle(shanxi, aspect, 0.6);
    const width = view.rectangle.east - view.rectangle.west;
    const height = view.rectangle.north - view.rectangle.south;
    const midLat = ((view.rectangle.south + view.rectangle.north) / 2) * Math.PI / 180;
    const widthMeters = width * 111_319.49 * Math.cos(midLat);
    const heightMeters = height * 111_319.49;
    expect(widthMeters / heightMeters).toBeCloseTo(aspect, 2);
    expect(view.rectangle.west).toBeLessThan(shanxi.west);
    expect(view.rectangle.east).toBeGreaterThan(shanxi.east);
    expect(view.rectangle.south).toBeLessThan(shanxi.south);
    expect(view.rectangle.north).toBeGreaterThan(shanxi.north);
  });

  it('整屏模式保持原有包围盒与居中位置', () => {
    const view = provinceOverviewRectangle(qinghai, 0.8, 1);
    expect(view.centerFractionX).toBe(0.5);
    expect(view.centerFractionY).toBe(0.5);
    expect(view.rectangle.west).toBeCloseTo(qinghai.west - 0.1, 6);
    expect(view.rectangle.east).toBeCloseTo(qinghai.east + 0.1, 6);
  });
});
