import { wgs84ToGcj02 } from '../utils/gcj02';
import {
  lonLatToTileFraction,
  planTileWarp,
  webMercatorTileBounds,
  WARP_TILE_SIZE,
  type TileBounds,
  type TileFraction,
  type TileWarpPlan,
} from './tileWarp';

export { lonLatToTileFraction, webMercatorTileBounds, WARP_TILE_SIZE };
export type { TileBounds, TileFraction, TileWarpPlan as Gcj02WarpPlan };

/** Below this zoom the GCJ-02 shift is at most a couple of pixels; the source tile is used directly. */
export const GCJ02_WARP_MIN_ZOOM = 10;

/**
 * Plan the local GCJ-02 → WGS84 raster warp for one standard Web Mercator
 * tile. AMap tiles are addressed in GCJ-02; a destination WGS84 tile maps to a
 * same-zoom GCJ-02 area shifted by the local offset. The offset varies little
 * across one tile, so a subpixel translation of the source tile mosaic is
 * enough: at global zoom the full offset is smaller than a pixel, and at
 * street zoom the residual inside a tile is far below one pixel.
 */
export function planGcj02Warp(x: number, y: number, zoom: number): TileWarpPlan {
  return planTileWarp(x, y, zoom, {
    zoom,
    maxTileIndex: 2 ** zoom - 1,
    fractionOf: (point) => lonLatToTileFraction(wgs84ToGcj02(point), zoom),
  });
}
