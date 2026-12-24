import { bd09TileFraction, bd09ZoomForLevel, wgs84ToBd09 } from '../utils/bd09';
import { planTileWarp, type TileWarpPlan } from './tileWarp';

export { bd09TileFraction };

/**
 * Baidu tiles use their own pyramid: at Baidu zoom `z` a 256 px tile covers
 * 2^(26-z) metres of BD-09MC, with rows counted northward from the equator.
 * That is not the standard 2^z Web Mercator grid (Beijing is tile (790, 294)
 * at z=12), so a destination tile must be mapped to Baidu tiles at the
 * equivalent Baidu zoom — one level finer than the Web Mercator level — and
 * the source rows are flipped when painting the mosaic.
 *
 * The BD-09MC projection differs from Web Mercator by 13–34 km at Chinese
 * latitudes, so every destination tile is warped locally; there is no direct
 * same-index fast path.
 */
export function planBd09Warp(x: number, y: number, level: number): TileWarpPlan {
  const sourceZoom = bd09ZoomForLevel(level);
  return planTileWarp(x, y, level, {
    zoom: sourceZoom,
    flipY: true,
    fractionOf: (point) => bd09TileFraction(wgs84ToBd09(point), sourceZoom),
  });
}
