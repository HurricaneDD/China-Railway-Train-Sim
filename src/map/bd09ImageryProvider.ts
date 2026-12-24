import { createTileWarpImageryProvider, type TileWarpImageryProviderOptions } from './tileWarpImageryProvider';
import { planBd09Warp } from './bd09Warp';

export interface Bd09ImageryProviderOptions {
  /** Baidu tile URL template in BD-09MC (rows north of the equator), using {s}, {x}, {y}, {z}. */
  urlTemplate: string;
  subdomains: string[];
  minimumLevel: number;
  maximumLevel: number;
  hasAlphaChannel: boolean;
  credit?: string;
}

/**
 * Build a normal Web Mercator imagery provider whose images are Baidu
 * BD-09MC tiles locally warped into the WGS84 tile grid. Cesium sees only a
 * standard WGS84 tiling scheme, so the globe/terrain path stays the tested
 * default one. All source images are read with CORS and never leave the
 * browser.
 */
export function createBd09ImageryProvider(options: Bd09ImageryProviderOptions) {
  const providerOptions: TileWarpImageryProviderOptions = {
    urlTemplate: options.urlTemplate,
    subdomains: options.subdomains,
    minimumLevel: options.minimumLevel,
    maximumLevel: options.maximumLevel,
    hasAlphaChannel: options.hasAlphaChannel,
    credit: options.credit,
    planTile: planBd09Warp,
  };
  return createTileWarpImageryProvider(providerOptions);
}
