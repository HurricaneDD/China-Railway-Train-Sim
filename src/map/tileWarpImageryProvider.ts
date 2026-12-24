import { UrlTemplateImageryProvider, WebMercatorTilingScheme } from 'cesium';
import { WARP_TILE_SIZE, type TileWarpPlan } from './tileWarp';

export interface TileWarpImageryProviderOptions {
  /** Tile URL template in the SOURCE grid, using {s}, {x}, {y}, {z}. */
  urlTemplate: string;
  subdomains: string[];
  minimumLevel: number;
  maximumLevel: number;
  hasAlphaChannel: boolean;
  credit?: string;
  /** Source tiles are addressed directly (no composite) below this zoom. */
  directSourceBelowZoom?: number;
  /** Warp plan for one standard WGS84 tile (x, y, level). */
  planTile: (x: number, y: number, level: number) => TileWarpPlan;
}

/**
 * Source images are shared by every provider built on this factory. A bounded
 * cache avoids re-downloading neighbours while moving the camera.
 */
const sourceImageCache = new Map<string, Promise<HTMLImageElement>>();
const MAX_CACHED_SOURCE_TILES = 192;

function loadSourceImage(url: string): Promise<HTMLImageElement> {
  const cached = sourceImageCache.get(url);
  if (cached) return cached;
  const pending = new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => {
      sourceImageCache.delete(url);
      reject(new Error(`瓦片加载失败：${url}`));
    };
    image.src = url;
  });
  sourceImageCache.set(url, pending);
  if (sourceImageCache.size > MAX_CACHED_SOURCE_TILES) {
    const oldest = sourceImageCache.keys().next().value;
    if (oldest !== undefined) sourceImageCache.delete(oldest);
  }
  return pending;
}

function buildSourceUrl(template: string, subdomains: string[], x: number, y: number, zoom: number, subdomainOffset = 0): string {
  const count = subdomains.length;
  const index = count ? (((x + y + subdomainOffset) % count) + count) % count : -1;
  const subdomain = index >= 0 ? subdomains[index] : '';
  return template
    .replace('{s}', subdomain)
    .replace('{x}', String(x))
    .replace('{y}', String(y))
    .replace('{z}', String(zoom));
}

/**
 * Load one source tile, rotating through the provider's subdomains on failure.
 * Baidu's tile hosts sometimes answer 403 when rate-limited; retrying the same
 * tile on another host recovers most of those cases.
 */
const sourceTileCache = new Map<string, Promise<HTMLImageElement>>();

function loadSourceTile(
  template: string,
  subdomains: string[],
  x: number,
  y: number,
  zoom: number,
): Promise<HTMLImageElement> {
  const key = `${template}|${zoom}|${x}|${y}`;
  const cached = sourceTileCache.get(key);
  if (cached) return cached;
  const pending = (async () => {
    let lastError: unknown;
    const attempts = Math.max(1, Math.min(4, subdomains.length));
    for (let attempt = 0; attempt < attempts; attempt++) {
      const url = buildSourceUrl(template, subdomains, x, y, zoom, attempt);
      try {
        return await loadSourceImage(url);
      } catch (error) {
        lastError = error;
      }
    }
    sourceTileCache.delete(key);
    throw lastError instanceof Error ? lastError : new Error('瓦片加载失败');
  })();
  sourceTileCache.set(key, pending);
  pending.catch(() => sourceTileCache.delete(key));
  return pending;
}

async function warpTile(
  template: string,
  subdomains: string[],
  x: number,
  y: number,
  zoom: number,
  directSourceBelowZoom: number | undefined,
  planTile: (x: number, y: number, level: number) => TileWarpPlan,
): Promise<HTMLImageElement | HTMLCanvasElement> {
  // At country/province zoom the residual offset is at most a few pixels and
  // cannot be seen. Fetching the matching source tile directly avoids loading
  // several neighbours for every low-zoom output tile.
  if (directSourceBelowZoom !== undefined && zoom < directSourceBelowZoom) {
    return loadSourceTile(template, subdomains, x, y, zoom);
  }
  const plan = planTile(x, y, zoom);
  // Tolerate individual source failures (a missing edge tile should not blank
  // the whole output tile); only reject when nothing could be loaded.
  const images = await Promise.allSettled(plan.sourceTiles.map((tile) =>
    loadSourceTile(template, subdomains, tile.x, tile.y, plan.sourceZoom),
  ));
  if (!images.some((result) => result.status === 'fulfilled')) {
    throw new Error('瓦片加载失败：没有任何源瓦片可用');
  }

  const source = document.createElement('canvas');
  source.width = plan.sourceWidth;
  source.height = plan.sourceHeight;
  const sourceContext = source.getContext('2d');
  if (!sourceContext) throw new Error('浏览器不支持 2D Canvas，无法配准瓦片');
  plan.sourceTiles.forEach((tile, index) => {
    const image = images[index];
    if (image.status !== 'fulfilled') return;
    const tileY = plan.flipY ? (plan.originY - tile.y) : (tile.y - plan.originY);
    sourceContext.drawImage(
      image.value,
      (tile.x - plan.originX) * WARP_TILE_SIZE,
      tileY * WARP_TILE_SIZE,
      WARP_TILE_SIZE,
      WARP_TILE_SIZE,
    );
  });

  const output = document.createElement('canvas');
  output.width = WARP_TILE_SIZE;
  output.height = WARP_TILE_SIZE;
  const context = output.getContext('2d');
  if (!context) throw new Error('浏览器不支持 2D Canvas，无法配准瓦片');
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, plan.offsetX, plan.offsetY);
  return output;
}

/**
 * Build a normal Web Mercator imagery provider whose images come from a
 * differently-addressed source grid (GCJ-02, BD-09MC, …) locally warped into
 * the WGS84 tile grid. Cesium sees only a standard Web Mercator tiling
 * scheme, so the globe/terrain path stays the tested default one. All source
 * images are read with CORS and never leave the browser.
 */
export function createTileWarpImageryProvider(options: TileWarpImageryProviderOptions): UrlTemplateImageryProvider {
  const base = new UrlTemplateImageryProvider({
    url: options.urlTemplate,
    tilingScheme: new WebMercatorTilingScheme(),
    minimumLevel: options.minimumLevel,
    maximumLevel: options.maximumLevel,
    tileWidth: WARP_TILE_SIZE,
    tileHeight: WARP_TILE_SIZE,
    subdomains: options.subdomains,
    hasAlphaChannel: options.hasAlphaChannel,
    credit: options.credit,
    enablePickFeatures: false,
  });
  // Inherit every provider property from a real UrlTemplateImageryProvider, but
  // replace the image request with the local source-grid → WGS84 warp.
  const provider = Object.create(base) as UrlTemplateImageryProvider;
  provider.requestImage = (x: number, y: number, level: number) =>
    warpTile(options.urlTemplate, options.subdomains, x, y, level, options.directSourceBelowZoom, options.planTile);
  return provider;
}
