import type { BasemapProvider } from './basemap';
import type { MapView } from './junctionMap';
import {
  bd09RowAtViewFraction,
  bd09RowBottomViewFraction,
  bd09RowTopViewFraction,
  bd09TileWorldFraction,
  bd09ZoomForLevel,
} from '../utils/bd09';
import { metresPerWorldUnit, tileZoomForScale } from '../utils/mercator';

/**
 * Shared canvas layers for the 2D Web Mercator views. Railway geometry remains
 * WGS84 in data and topology; a caller drawing a GCJ-02 basemap must project
 * display-only converted coordinates before passing its view here.
 */

export type TileStatus = 'loading' | 'ready' | 'error';

interface TileEntry {
  image: HTMLImageElement;
  state: TileStatus;
  /** Timestamp of the last request, used to retry failed tiles after a pause. */
  lastAttempt: number;
}

export class BasemapTiles {
  private cache = new Map<string, TileEntry>();

  /** Draw available tiles and report whether the visible set is ready or failed. */
  draw(ctx: CanvasRenderingContext2D, view: MapView, width: number, height: number, provider: BasemapProvider, onTile: () => void): TileStatus {
    const zoom = tileZoomForScale(view.scale, provider.minZoom, provider.maxZoom);
    const left = view.cx - (width / 2) / view.scale;
    const right = view.cx + (width / 2) / view.scale;
    const top = view.cy - (height / 2) / view.scale;
    const bottom = view.cy + (height / 2) / view.scale;
    const isBaidu = provider.coordinateSystem === 'bd09';
    let tiles = isBaidu
      ? this.drawBaidu(ctx, view, width, height, provider, onTile, zoom, left, right, top, bottom)
      : this.drawWebMercator(ctx, view, width, height, provider, onTile, zoom, left, right, top, bottom, (z, x, y) => provider.tileUrl(z, x, y), '');
    // A transparent road/label overlay (AMap hybrid) shares the base Web
    // Mercator tile grid, so it is drawn at the same positions with its own
    // URL and cache keys.
    if (!isBaidu && provider.overlayTileUrl) {
      const overlay = this.drawWebMercator(
        ctx, view, width, height, provider, onTile, zoom, left, right, top, bottom,
        (z, x, y) => provider.overlayTileUrl!(z, x, y), 'overlay',
      );
      tiles = { ready: tiles.ready + overlay.ready, failed: tiles.failed + overlay.failed };
    }

    if (this.cache.size > 480) {
      for (const [key, entry] of this.cache) {
        if (entry.state !== 'loading') this.cache.delete(key);
        if (this.cache.size <= 360) break;
      }
    }
    return tiles.ready > 0 ? 'ready' : tiles.failed > 0 ? 'error' : 'loading';
  }

  private drawWebMercator(
    ctx: CanvasRenderingContext2D,
    view: MapView,
    width: number,
    height: number,
    provider: BasemapProvider,
    onTile: () => void,
    zoom: number,
    left: number,
    right: number,
    top: number,
    bottom: number,
    urlFor: (z: number, x: number, y: number) => string,
    keyPrefix: string,
  ): { ready: number; failed: number } {
    const tilesPerSide = 2 ** zoom;
    const tileWorld = 1 / tilesPerSide;
    const tileScreen = tileWorld * view.scale;
    const firstX = Math.max(0, Math.floor(left / tileWorld));
    const lastX = Math.min(tilesPerSide - 1, Math.ceil(right / tileWorld) - 1);
    const firstY = Math.max(0, Math.floor(top / tileWorld));
    const lastY = Math.min(tilesPerSide - 1, Math.ceil(bottom / tileWorld) - 1);
    let ready = 0;
    let failed = 0;

    for (let y = firstY; y <= lastY; y++) {
      for (let x = firstX; x <= lastX; x++) {
        const entry = this.entry(`${provider.id}/${keyPrefix}/${zoom}/${x}/${y}`, urlFor(zoom, x, y), onTile);
        if (entry.state === 'ready') ready++;
        else if (entry.state === 'error') failed++;
        if (entry.state !== 'ready') continue;
        const sx = width / 2 + (x * tileWorld - view.cx) * view.scale;
        const sy = height / 2 + (y * tileWorld - view.cy) * view.scale;
        ctx.drawImage(entry.image, sx, sy, tileScreen + 0.8, tileScreen + 0.8);
      }
    }
    return { ready, failed };
  }

  /**
   * Baidu tiles are addressed in their own pyramid: a 256 px tile at zoom z
   * covers 2^(26-z) metres of BD-09MC, x counts east of the prime meridian and
   * y counts north of the equator. The view is in BD-09 display coordinates, so
   * tile x maps linearly to the view's x fraction, while each row's vertical
   * extent is derived from its latitude so the (ellipsoidal) BD-09MC grid
   * lines up with the spherical display projection.
   */
  private drawBaidu(
    ctx: CanvasRenderingContext2D,
    view: MapView,
    width: number,
    height: number,
    provider: BasemapProvider,
    onTile: () => void,
    level: number,
    left: number,
    right: number,
    top: number,
    bottom: number,
  ): { ready: number; failed: number } {
    const zoom = bd09ZoomForLevel(level);
    const tileWorld = bd09TileWorldFraction(zoom);
    // Baidu tile x counts from the prime meridian, which sits at 0.5 of the
    // view's world fraction; y rows are anchored at the equator (also 0.5) and
    // derived from each row's latitude below.
    const firstX = Math.max(0, Math.floor((left - 0.5) / tileWorld));
    const lastX = Math.max(firstX, Math.floor((right - 0.5) / tileWorld));
    const firstRow = bd09RowAtViewFraction(top, zoom);
    const lastRow = bd09RowAtViewFraction(bottom, zoom);
    let ready = 0;
    let failed = 0;

    for (let row = firstRow; row >= lastRow; row--) {
      // Baidu's grid starts at the equator; rows to the south have no imagery.
      if (row < 0) break;
      const rowTop = bd09RowTopViewFraction(row, zoom);
      const rowBottom = bd09RowBottomViewFraction(row, zoom);
      const sy = height / 2 + (rowTop - view.cy) * view.scale;
      const rowHeight = (rowBottom - rowTop) * view.scale + 0.8;
      for (let x = firstX; x <= lastX; x++) {
        const entry = this.entry(`${provider.id}/${zoom}/${x}/${row}`, provider.tileUrl(zoom, x, row), onTile);
        if (entry.state === 'ready') ready++;
        else if (entry.state === 'error') failed++;
        if (entry.state !== 'ready') continue;
        const sx = width / 2 + (0.5 + x * tileWorld - view.cx) * view.scale;
        ctx.drawImage(entry.image, sx, sy, tileWorld * view.scale + 0.8, rowHeight);
      }
    }
    return { ready, failed };
  }

  /** Cached image entry for one source tile, starting the request on first use. */
  private entry(key: string, url: string, onTile: () => void): TileEntry {
    const cached = this.cache.get(key);
    if (cached) {
      // Failed tiles (temporary 403/404/rate limits) are retried after a short
      // pause instead of staying blank for the rest of the session.
      if (cached.state === 'error' && Date.now() - cached.lastAttempt > 5000) {
        this.startTileRequest(url, cached, onTile);
      }
      return cached;
    }
    const created: TileEntry = { image: new Image(), state: 'loading', lastAttempt: Date.now() };
    this.cache.set(key, created);
    this.startTileRequest(url, created, onTile);
    return created;
  }

  private startTileRequest(url: string, entry: TileEntry, onTile: () => void): void {
    const image = new Image();
    entry.image = image;
    entry.state = 'loading';
    entry.lastAttempt = Date.now();
    image.decoding = 'async';
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      entry.state = 'ready';
      onTile();
    };
    image.onerror = () => {
      entry.state = 'error';
      onTile();
    };
    image.src = url;
  }
}

export function drawMapBackground(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, '#101812');
  gradient.addColorStop(0.55, '#0b120d');
  gradient.addColorStop(1, '#111b13');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = 'rgba(216, 255, 98, .045)';
  ctx.lineWidth = 1;
  for (let x = 0; x < width; x += 54) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, height);
    ctx.stroke();
  }
  for (let y = 0; y < height; y += 54) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(width, y + 0.5);
    ctx.stroke();
  }
}

export function drawNorthArrow(ctx: CanvasRenderingContext2D, x = 20, y = 22): void {
  ctx.save();
  ctx.fillStyle = 'rgba(8, 14, 9, .78)';
  ctx.fillRect(10, 10, 34, 42);
  ctx.strokeStyle = 'rgba(255,255,255,.16)';
  ctx.lineWidth = 1;
  ctx.strokeRect(10.5, 10.5, 33, 41);
  ctx.beginPath();
  ctx.moveTo(x, y - 7);
  ctx.lineTo(x + 5, y + 9);
  ctx.lineTo(x, y + 5);
  ctx.lineTo(x - 5, y + 9);
  ctx.closePath();
  ctx.fillStyle = '#eef6e7';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x, y - 7);
  ctx.lineTo(x, y + 5);
  ctx.strokeStyle = '#d8ff62';
  ctx.stroke();
  ctx.fillStyle = '#d8ff62';
  ctx.font = '700 9px "Barlow Condensed", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', x, 40);
  ctx.restore();
}

export function drawScaleBar(ctx: CanvasRenderingContext2D, view: MapView, width: number, height: number, latitude: number): void {
  const metresPerPixel = metresPerWorldUnit(latitude) / view.scale;
  const choices = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];
  const target = metresPerPixel * 120;
  const metres = choices.reduce((best, value) => Math.abs(value - target) < Math.abs(best - target) ? value : best, choices[0]);
  const pixels = metres / metresPerPixel;
  const x = 18;
  const y = height - 20;
  ctx.save();
  ctx.fillStyle = 'rgba(8, 14, 9, .82)';
  ctx.fillRect(x - 6, y - 28, pixels + 22, 29);
  ctx.strokeStyle = '#d8ff62';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + pixels, y);
  ctx.moveTo(x, y - 5);
  ctx.lineTo(x, y + 4);
  ctx.moveTo(x + pixels, y - 5);
  ctx.lineTo(x + pixels, y + 4);
  ctx.stroke();
  ctx.fillStyle = '#e5eddf';
  ctx.font = '9px "Barlow Condensed", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(metres >= 1000 ? `${metres / 1000} km` : `${metres} m`, x, y - 9);
  ctx.restore();
}
