import type { LonLat } from '../types';
import { projectMercator, unprojectMercator } from '../utils/mercator';

export const WARP_TILE_SIZE = 256;

export interface TileBounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface TileFraction {
  x: number;
  y: number;
}

export interface TileWarpPlan {
  /** Integer source tiles needed to cover the warped target tile. */
  sourceTiles: Array<{ x: number; y: number }>;
  /** Source canvas origin in source tile indices. */
  originX: number;
  originY: number;
  sourceWidth: number;
  sourceHeight: number;
  /** Draw the composed source canvas at this offset in a 256x256 output tile. */
  offsetX: number;
  offsetY: number;
  /** Zoom level of the source tiles (may differ from the destination level). */
  sourceZoom: number;
  /** Source rows count northward; the mosaic is painted top-down by the provider. */
  flipY: boolean;
}

/** Description of the source tile grid backing a warped imagery provider. */
export interface TileWarpSource {
  /** Zoom level of the source tiles. */
  zoom: number;
  /** Fractional source tile coordinates (tile units) for a WGS84 point. */
  fractionOf(point: LonLat): TileFraction;
  /** Optional upper bound for source indices (2^zoom - 1 for standard XYZ grids). */
  maxTileIndex?: number;
  /** Source rows increase northward (Baidu) instead of southward (XYZ). */
  flipY?: boolean;
}

export function webMercatorTileBounds(x: number, y: number, zoom: number): TileBounds {
  const tileCount = 2 ** zoom;
  const west = x / tileCount * 360 - 180;
  const east = (x + 1) / tileCount * 360 - 180;
  const latitudeAt = (row: number): number =>
    Math.atan(Math.sinh(Math.PI * (1 - 2 * row / tileCount))) * 180 / Math.PI;
  return { west, east, south: latitudeAt(y + 1), north: latitudeAt(y) };
}

/** Fractional Web Mercator tile coordinate, with 0 at the western/northern edge. */
export function lonLatToTileFraction(point: LonLat, zoom: number): TileFraction {
  const projected = projectMercator(point.lon, point.lat);
  const tileCount = 2 ** zoom;
  return { x: projected.x * tileCount, y: projected.y * tileCount };
}

/**
 * Plan the local raster warp for one standard Web Mercator tile whose source
 * grid lives in another coordinate system (GCJ-02, BD-09MC, …).
 *
 * The destination tile is a standard WGS84 Web Mercator tile. `sourceFractionOf`
 * maps a WGS84 point to the fractional coordinate of the SOURCE grid at the same
 * zoom (already carrying that grid's projection and datum shifts). The offset
 * varies little across one tile, so a subpixel translation of the source tile
 * mosaic is enough: at global zoom the full offset is smaller than a pixel, and
 * at street zoom the residual inside a tile is far below one pixel.
 */
export function planTileWarp(
  x: number,
  y: number,
  zoom: number,
  source: TileWarpSource,
): TileWarpPlan {
  const tileCount = 2 ** zoom;
  const bounds = webMercatorTileBounds(x, y, zoom);
  const sourceCorners = [
    source.fractionOf({ lon: bounds.west, lat: bounds.north }),
    source.fractionOf({ lon: bounds.east, lat: bounds.north }),
    source.fractionOf({ lon: bounds.west, lat: bounds.south }),
    source.fractionOf({ lon: bounds.east, lat: bounds.south }),
  ];
  // A tile's own edges lie exactly on tile boundaries. Inset the queried
  // extent by a subpixel amount so a standard tile does not also pull in the
  // adjacent row/column of source images.
  const inset = 1e-4;
  const upperBound = source.maxTileIndex ?? Number.POSITIVE_INFINITY;
  // Source tiles never go below 0: standard XYZ grids start at the north pole,
  // Baidu's grid at the equator/prime meridian, and neither serves tiles outside them.
  const minX = Math.max(0, Math.floor(Math.min(...sourceCorners.map((point) => point.x)) + inset));
  const maxX = Math.min(upperBound, Math.floor(Math.max(...sourceCorners.map((point) => point.x)) - inset));
  const minY = Math.max(0, Math.floor(Math.min(...sourceCorners.map((point) => point.y)) + inset));
  const maxY = Math.min(upperBound, Math.floor(Math.max(...sourceCorners.map((point) => point.y)) - inset));

  if (maxX < minX || maxY < minY) {
    return {
      sourceTiles: [],
      originX: 0,
      originY: 0,
      sourceWidth: 0,
      sourceHeight: 0,
      offsetX: 0,
      offsetY: 0,
      sourceZoom: source.zoom,
      flipY: source.flipY === true,
    };
  }

  const sourceTiles: Array<{ x: number; y: number }> = [];
  for (let ty = minY; ty <= maxY; ty++) {
    for (let tx = minX; tx <= maxX; tx++) sourceTiles.push({ x: tx, y: ty });
  }

  // The visual centre of a Web Mercator tile is its projected centre, not the
  // arithmetic mean of the north/south latitudes.
  const projectedCentre = unprojectMercator((x + 0.5) / tileCount, (y + 0.5) / tileCount);
  const centreFraction = source.fractionOf(projectedCentre);
  const offsetX = WARP_TILE_SIZE / 2 - (centreFraction.x - minX) * WARP_TILE_SIZE;
  // Source rows that count northward (Baidu) must be flipped when painting the
  // mosaic so that the northern row sits at the top of the canvas.
  const offsetY = WARP_TILE_SIZE / 2 - (source.flipY ? maxY - centreFraction.y : centreFraction.y - minY) * WARP_TILE_SIZE;

  return {
    sourceTiles,
    originX: minX,
    originY: source.flipY ? maxY : minY,
    sourceWidth: (maxX - minX + 1) * WARP_TILE_SIZE,
    sourceHeight: (maxY - minY + 1) * WARP_TILE_SIZE,
    offsetX,
    offsetY,
    sourceZoom: source.zoom,
    flipY: source.flipY === true,
  };
}
