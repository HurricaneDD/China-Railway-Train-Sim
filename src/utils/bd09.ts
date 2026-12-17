import type { LonLat } from '../types';
import { gcj02ToWgs84, wgs84ToGcj02 } from './gcj02';

/**
 * Baidu BD-09 helpers for Baidu raster tiles.
 *
 * BD-09 is GCJ-02 plus Baidu's own small offset (bd_encrypt / bd_decrypt).
 * Baidu tiles are NOT addressed in BD-09 lng/lat and NOT in standard Web
 * Mercator: the tile grid lives in "BD-09MC", an ellipsoidal Mercator
 * (Krasovsky a=6378206) computed on BD-09 coordinates, with tile rows
 * counted from the bottom (TMS-style y). Matching the projection matters:
 * at 40°N the ellipsoidal grid sits tens of kilometres away from the
 * spherical Web Mercator grid, so naive XYZ addressing visibly misplaces
 * every tile.
 *
 * Railway data, stations, topology, dynamics and saves stay WGS84; only
 * display copies are converted, exactly like the GCJ-02 basemaps.
 */
const PI = Math.PI;

/** Krasovsky ellipsoid parameters used by Baidu's BD-09MC projection. */
export const BD09_SEMI_MAJOR_AXIS = 6_378_206;
export const BD09_SEMI_MINOR_AXIS = 6_356_584.314245179;
const ECCENTRICITY = Math.sqrt(
  1 - (BD09_SEMI_MINOR_AXIS / BD09_SEMI_MAJOR_AXIS) ** 2,
);
const X_PI = PI * 3000 / 180;

export function gcj02ToBd09(point: LonLat): LonLat {
  const radius = Math.sqrt(point.lon * point.lon + point.lat * point.lat)
    + 0.00002 * Math.sin(point.lat * X_PI);
  const angle = Math.atan2(point.lat, point.lon) + 0.000003 * Math.cos(point.lon * X_PI);
  return { lon: radius * Math.cos(angle) + 0.0065, lat: radius * Math.sin(angle) + 0.006 };
}

export function bd09ToGcj02(point: LonLat): LonLat {
  const x = point.lon - 0.0065;
  const y = point.lat - 0.006;
  const radius = Math.sqrt(x * x + y * y) - 0.00002 * Math.sin(y * X_PI);
  const angle = Math.atan2(y, x) - 0.000003 * Math.cos(x * X_PI);
  return { lon: radius * Math.cos(angle), lat: radius * Math.sin(angle) };
}

export function wgs84ToBd09(point: LonLat): LonLat {
  return gcj02ToBd09(wgs84ToGcj02(point));
}

export function bd09ToWgs84(point: LonLat): LonLat {
  return gcj02ToWgs84(bd09ToGcj02(point));
}

/** Half-width of the BD-09MC world in metres (π × semi-major axis). */
export const BD09_HALF_WORLD = PI * BD09_SEMI_MAJOR_AXIS;

/**
 * Forward BD-09 ellipsoidal Mercator y in metres for a BD-09 latitude.
 * The inverse of `bd09LatitudeFromY`; lat=0 maps to y=0, and the formula
 * uses the standard meridian-arc length series.
 */
export function bd09YFromLatitude(lat: number): number {
  const phi = (lat * PI) / 180;
  const sinPhi = Math.sin(phi);
  const t = Math.tan(PI / 4 + phi / 2);
  const eta = ((1 - ECCENTRICITY * sinPhi) / (1 + ECCENTRICITY * sinPhi)) ** (ECCENTRICITY / 2);
  return BD09_SEMI_MAJOR_AXIS * Math.log(t * eta);
}

/**
 * Inverse of `bd09YFromLatitude`: BD-09 latitude for an ellipsoidal
 * Mercator y in metres. Newton iteration on the meridian-arc integral.
 */
export function bd09LatitudeFromY(y: number): number {
  // Seed with the spherical inverse; the ellipsoid correction is small.
  const n = PI * (1 - y / (2 * BD09_SEMI_MAJOR_AXIS));
  let lat = Math.atan(Math.sinh(n)) * 180 / PI;
  for (let iteration = 0; iteration < 6; iteration++) {
    const sinPhi = Math.sin((lat * PI) / 180);
    const dy = (bd09YFromLatitude(lat) - y) * (180 / PI)
      * (1 - ECCENTRICITY * ECCENTRICITY * sinPhi * sinPhi) * Math.cos((lat * PI) / 180)
      / (BD09_SEMI_MAJOR_AXIS * (1 - ECCENTRICITY * ECCENTRICITY));
    lat -= dy;
    if (Math.abs(dy) < 1e-9) break;
  }
  return lat;
}

/** Project a BD-09 longitude/latitude to BD-09MC metres (x, y). */
export function bd09Project(point: LonLat): { x: number; y: number } {
  return { x: point.lon * PI * BD09_SEMI_MAJOR_AXIS / 180, y: bd09YFromLatitude(point.lat) };
}

/**
 * Baidu's tile grid is not the standard 2^z Web Mercator pyramid. At Baidu
 * zoom `z` the ground resolution is 2^(18-z) m/px, so one 256 px tile covers
 * 2^(26-z) metres of BD-09MC. Tile x counts east from the prime meridian and
 * tile y counts north from the equator. This matches Baidu's own tile
 * addressing (`scale = 2^(18-z); x = mercX/scale/256; y = mercY/scale/256`):
 * e.g. Beijing at z=12 is tile (790, 294), not the (3372, 2541) a standard
 * 2^z pyramid would request.
 */
export const BD09_TILE_BASE_ZOOM = 18;
export const BD09_TILE_MIN_ZOOM = 3;
export const BD09_TILE_MAX_ZOOM = 18;

/**
 * Baidu zoom used to render a standard Web Mercator level. Baidu's resolution
 * ladder is about 1.67× finer per level than Web Mercator, so level + 1 gives
 * a slightly oversampled source. The cap at 18 keeps the local mosaic at most
 * 3×3 source tiles per destination tile (Baidu z19 would need 5×5).
 */
export function bd09ZoomForLevel(level: number): number {
  return Math.max(BD09_TILE_MIN_ZOOM, Math.min(BD09_TILE_MAX_ZOOM, Math.round(level) + 1));
}

/** Metres covered by one 256 px Baidu tile at the given Baidu zoom. */
export function bd09TileMeters(zoom: number): number {
  return 2 ** (BD09_TILE_BASE_ZOOM + 8 - zoom);
}

/**
 * Inverse of `bd09Project`: BD-09MC metres → BD-09 longitude/latitude.
 */
export function bd09Unproject(x: number, y: number): LonLat {
  return {
    lon: (x / (PI * BD09_SEMI_MAJOR_AXIS)) * 180,
    lat: bd09LatitudeFromY(y),
  };
}

export interface BdSTileIndex { x: number; y: number; }

/** BD-09MC fractional tile coordinates at a Baidu zoom (tile units, y northward). */
export function bd09TileFraction(point: LonLat, zoom: number): { x: number; y: number } {
  const projected = bd09Project(point);
  const meters = bd09TileMeters(zoom);
  return { x: projected.x / meters, y: projected.y / meters };
}

/** Baidu tile indices at a Baidu zoom (y counts north from the equator). */
export function bd09TileIndices(point: LonLat, zoom: number): BdSTileIndex {
  const fraction = bd09TileFraction(point, zoom);
  // Absorb the floating-point residue at the equator/prime meridian so a point
  // exactly on an axis does not fall into the previous tile.
  const epsilon = 1e-9;
  return { x: Math.floor(fraction.x + epsilon), y: Math.floor(fraction.y + epsilon) };
}

/** Width of one Baidu tile as a fraction of the 2D view's Web Mercator world. */
export function bd09TileWorldFraction(zoom: number): number {
  return bd09TileMeters(zoom) / (2 * BD09_HALF_WORLD);
}

function sphericalViewFraction(lat: number): number {
  const sin = Math.sin(lat * PI / 180);
  return 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * PI);
}

function latitudeAtViewFraction(fraction: number): number {
  return Math.atan(Math.sinh(PI * (1 - 2 * fraction))) * 180 / PI;
}

/** North edge of a Baidu tile row in the 2D view's Web Mercator fraction (y down). */
export function bd09RowTopViewFraction(row: number, zoom: number): number {
  return sphericalViewFraction(bd09LatitudeFromY((row + 1) * bd09TileMeters(zoom)));
}

/** South edge of a Baidu tile row in the 2D view's Web Mercator fraction (y down). */
export function bd09RowBottomViewFraction(row: number, zoom: number): number {
  return sphericalViewFraction(bd09LatitudeFromY(row * bd09TileMeters(zoom)));
}

/** Baidu tile row containing a north-down Web Mercator view fraction. */
export function bd09RowAtViewFraction(fraction: number, zoom: number): number {
  const lat = latitudeAtViewFraction(fraction);
  // Same epsilon as bd09TileIndices: the equator must resolve to row 0.
  return Math.floor(bd09YFromLatitude(lat) / bd09TileMeters(zoom) + 1e-9);
}
