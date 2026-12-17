import { createTileWarpImageryProvider, type TileWarpImageryProviderOptions } from './tileWarpImageryProvider';
import { GCJ02_WARP_MIN_ZOOM, planGcj02Warp } from './gcj02Warp';

export interface Gcj02ImageryProviderOptions {
  /** AMap tile URL template in GCJ-02, using {s}, {x}, {y}, {z}. */
  urlTemplate: string;
  subdomains: string[];
  minimumLevel: number;
  maximumLevel: number;
  hasAlphaChannel: boolean;
  credit?: string;
}

/**
 * Build a normal Web Mercator imagery provider whose images are AMap GCJ-02
 * tiles locally warped into the WGS84 tile grid. Cesium sees only a standard
 * WGS84 tiling scheme, so the globe/terrain path stays the tested default one.
 * All source images are read with CORS and never leave the browser.
 */
export function createGcj02ImageryProvider(options: Gcj02ImageryProviderOptions) {
  const providerOptions: TileWarpImageryProviderOptions = {
    urlTemplate: options.urlTemplate,
    subdomains: options.subdomains,
    minimumLevel: options.minimumLevel,
    maximumLevel: options.maximumLevel,
    hasAlphaChannel: options.hasAlphaChannel,
    credit: options.credit,
    directSourceBelowZoom: GCJ02_WARP_MIN_ZOOM,
    planTile: planGcj02Warp,
  };
  return createTileWarpImageryProvider(providerOptions);
}
