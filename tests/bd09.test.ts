import { describe, expect, it } from 'vitest';
import {
  BD09_HALF_WORLD,
  bd09LatitudeFromY,
  bd09RowAtViewFraction,
  bd09TileFraction,
  bd09TileIndices,
  bd09TileMeters,
  bd09TileWorldFraction,
  bd09Unproject,
  bd09YFromLatitude,
  bd09ZoomForLevel,
  bd09ToGcj02,
  bd09ToWgs84,
  gcj02ToBd09,
  wgs84ToBd09,
} from '../src/utils/bd09';
import { wgs84ToGcj02 } from '../src/utils/gcj02';

describe('BD-09 坐标转换', () => {
  it('GCJ-02 ↔ BD-09 往返误差小于 1e-6 度（官方 bd_encrypt/bd_decrypt 组合存在亚微度不一致）', () => {
    for (const [lon, lat] of [[116.4, 39.9], [121.5, 31.2], [113.2, 23.1], [87.6, 43.8]]) {
      const bd = gcj02ToBd09({ lon, lat });
      const back = bd09ToGcj02(bd);
      expect(Math.abs(back.lon - lon)).toBeLessThan(1e-6);
      expect(Math.abs(back.lat - lat)).toBeLessThan(1e-6);
    }
  });

  it('WGS84 → BD-09 与已知站点量级一致（北京约 +0.0126° / +0.0077°）', () => {
    const bd = wgs84ToBd09({ lon: 116.3972, lat: 39.9163 });
    expect(bd.lon).toBeCloseTo(116.40981, 4);
    expect(bd.lat).toBeCloseTo(39.92404, 4);
    const back = bd09ToWgs84(bd);
    expect(back.lon).toBeCloseTo(116.3972, 6);
    expect(back.lat).toBeCloseTo(39.9163, 6);
  });

  it('BD-09MC 投影往返一致', () => {
    for (const lat of [0, 5, 20, 31.8, 39.9, 45, 53.5]) {
      const projected = bd09YFromLatitude(lat);
      expect(bd09LatitudeFromY(projected)).toBeCloseTo(lat, 8);
    }
    expect(bd09YFromLatitude(0)).toBeCloseTo(0, 6);
    expect(BD09_HALF_WORLD).toBeCloseTo(Math.PI * 6378206, 6);
    const point = bd09Unproject(12_345_678, bd09YFromLatitude(31.8));
    expect(point.lat).toBeCloseTo(31.8, 6);
    expect(point.lon).toBeCloseTo(110.9, 1);
  });

  it('瓦片索引符合百度自有网格：x 自本初子午线、y 自赤道，非 2^z 世界网格', () => {
    // 参考实现（百度瓦片下载器）：scale = 2^(18-z); x = floor(mercX/scale/256)
    const beijing = bd09TileIndices(wgs84ToBd09({ lon: 116.3972, lat: 39.9163 }), 12);
    expect(beijing).toEqual({ x: 790, y: 294 });
    expect(bd09TileIndices(wgs84ToBd09({ lon: 116.3972, lat: 39.9163 }), 6)).toEqual({ x: 12, y: 4 });
    expect(bd09TileIndices(wgs84ToBd09({ lon: 117.220102, lat: 31.834912 }), 12)).toEqual({ x: 796, y: 227 });
    // y 自赤道向北递增；赤道处 y=0
    const equator = bd09TileIndices(wgs84ToBd09({ lon: 116, lat: 0 }), 12);
    const north = bd09TileIndices(wgs84ToBd09({ lon: 116, lat: 1 }), 12);
    expect(equator.y).toBe(0);
    expect(north.y).toBeGreaterThanOrEqual(equator.y);
    // 百度缩放比 Web Mercator 更细：level+1，且 18 级为 256 m/瓦片
    expect(bd09ZoomForLevel(12)).toBe(13);
    expect(bd09TileMeters(18)).toBe(256);
    expect(bd09TileWorldFraction(12)).toBeCloseTo(16384 / (2 * BD09_HALF_WORLD), 12);
    expect(bd09RowAtViewFraction(0.5, 12)).toBe(0);
  });

  it('瓦片行列分数与索引一致', () => {
    const point = wgs84ToBd09({ lon: 101.7782, lat: 36.6171 });
    const fraction = bd09TileFraction(point, 12);
    const indices = bd09TileIndices(point, 12);
    expect(indices.x).toBe(Math.floor(fraction.x));
    expect(indices.y).toBe(Math.floor(fraction.y));
    expect(fraction.y).toBeCloseTo(266.6, 0);
  });
});
