import { describe, expect, it } from 'vitest';
import { planBd09Warp } from '../src/map/bd09Warp';
import { bd09TileFraction, bd09ZoomForLevel, wgs84ToBd09 } from '../src/utils/bd09';
import { unprojectMercator } from '../src/utils/mercator';

const SIZE = 256;

describe('Cesium 百度瓦片本地纠偏计划', () => {
  it('目标瓦片映射到百度自有网格，并使用 level+1 的百度缩放', () => {
    const x = 3372;
    const y = 1551;
    const level = 12;
    const plan = planBd09Warp(x, y, level);
    const sourceZoom = bd09ZoomForLevel(level);
    expect(plan.sourceZoom).toBe(sourceZoom);
    expect(plan.flipY).toBe(true);
    const centre = unprojectMercator((x + 0.5) / 2 ** level, (y + 0.5) / 2 ** level);
    const fraction = bd09TileFraction(wgs84ToBd09(centre), sourceZoom);
    expect(plan.sourceTiles).toContainEqual({ x: Math.floor(fraction.x), y: Math.floor(fraction.y) });
    expect(plan.offsetX).toBeCloseTo(SIZE / 2 - (fraction.x - plan.originX) * SIZE, 9);
    // 百度行号自南向北，拼接画布是自上而下，因此用 originY（最大行）减当前行。
    expect(plan.offsetY).toBeCloseTo(SIZE / 2 - (plan.originY - fraction.y) * SIZE, 9);
    expect(plan.sourceTiles.length).toBeLessThanOrEqual(9);
  });

  it('北京 z12 目标瓦片对应百度 z13 约 (1581, 589)', () => {
    const plan = planBd09Warp(3372, 1551, 12);
    const xs = plan.sourceTiles.map((tile) => tile.x);
    const ys = plan.sourceTiles.map((tile) => tile.y);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(1580);
    expect(Math.max(...xs)).toBeLessThanOrEqual(1582);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(588);
    expect(Math.max(...ys)).toBeLessThanOrEqual(590);
  });

  it('低缩放仍走纠偏（百度无同索引直取快路径），源缩放不低于 4', () => {
    const plan = planBd09Warp(4, 2, 3);
    expect(plan.sourceZoom).toBe(4);
    expect(plan.sourceTiles.length).toBeGreaterThan(0);
    expect(plan.sourceWidth).toBeGreaterThanOrEqual(SIZE);
  });
});
