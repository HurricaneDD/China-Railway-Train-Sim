import { defineConfig, type Plugin } from 'vite';
import vue from '@vitejs/plugin-vue';
import cesium from 'vite-plugin-cesium';
import { cp, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

function railwayData(): Plugin {
  // 可选新版线路数据：增强 GeoJSON、FlatGeobuf 副本与覆盖率索引；缺失时构建跳过并由运行时回退。
  const files = [
    'stations.json', 'provinces_index.json', 'geojson',
    'enriched/geojson', 'enriched/fgb', 'enriched/provinces_index.json',
    // cnrail 2.0：只复制成品数据，抓取缓存（data/cnrail/cache）不进入运行包。
    'cnrail/geojson', 'cnrail/stations.json', 'cnrail/lines.json',
    'cnrail/station_connections.json', 'cnrail/provinces_index.json', 'cnrail/README.md',
    // 2.0 (cnrail)：在 cnrail 基础上增量补齐线路的完整线路 GeoJSON 与索引。
    'cnrail-full/geojson', 'cnrail-full/provinces_index.json', 'cnrail-full/README.md',
    'cnrail-full/lines.json', 'cnrail-full/station_connections.json', 'cnrail-full/incremental_manifest.json',
    // 3.0：全量 OSM 分省几何 + cnrail 分类/车站。
    'osm3/geojson', 'osm3/provinces_index.json', 'osm3/README.md',
    'osm3/lines.json', 'osm3/station_connections.json', 'osm3/manifest.json', 'osm3/topology_report.json',
  ];
  return {
    name: 'railway-data',
    configureServer(server) {
      // A missing trailing slash would otherwise fall through to Vite's SPA
      // fallback and open the main simulator instead of the inspector.
      server.middlewares.use((req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        // Compatibility redirect for the misspelled path used in earlier builds.
        if (url.pathname === '/dev/raliway-check' || url.pathname.startsWith('/dev/raliway-check/')) {
          const suffix = url.pathname.slice('/dev/raliway-check'.length) || '/';
          res.statusCode = 302;
          res.setHeader('Location', `/dev/railway-check${suffix}${url.search}`);
          res.end();
          return;
        }
        if (url.pathname === '/dev/railway-check') {
          res.statusCode = 302;
          res.setHeader('Location', `/dev/railway-check/${url.search}`);
          res.end();
          return;
        }
        next();
      });
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/data/')) return next();
        const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
        const relative = pathname.slice('/data/'.length);
        if (relative.includes('..')) return next();
        const file = resolve(__dirname, 'data', relative);
        try {
          const { createReadStream } = await import('node:fs');
          const { stat } = await import('node:fs/promises');
          const info = await stat(file);
          if (!info.isFile()) return next();
          res.setHeader('Content-Type', file.endsWith('.geojson') || file.endsWith('.json') ? 'application/json; charset=utf-8' : 'application/octet-stream');
          createReadStream(file).pipe(res);
        } catch {
          next();
        }
      });
    },
    async closeBundle() {
      for (const file of files) {
        const target = resolve(__dirname, 'dist/data', file);
        await mkdir(resolve(target, '..'), { recursive: true });
        await cp(resolve(__dirname, 'data', file), target, { recursive: true });
      }
      await cp(resolve(__dirname, 'data/README.md'), resolve(__dirname, 'dist/data/README.md'));
      // Landing-page background slides are static media, not provincial railway data.
      await cp(resolve(__dirname, 'media'), resolve(__dirname, 'dist/media'), { recursive: true });
      await writeFile(resolve(__dirname, 'dist/.nojekyll'), '');
    },
  };
}

/** The standalone inspector does not import Cesium; remove injected tags under its nested URL. */
function railwayCheckHtml(): Plugin {
  return {
    name: 'railway-check-html',
    transformIndexHtml: {
      order: 'post',
      handler(html, context) {
        const path = (context.filename || context.path || '').replace(/\\/g, '/');
        if (!path.endsWith('dev/railway-check/index.html')) return html;
        return html
          .replace(/\s*<link[^>]+cesium[^>]*>/gi, '')
          .replace(/\s*<script[^>]+cesium[^>]*>\s*<\/script>/gi, '');
      },
    },
  };
}

export default defineConfig({
  base: './',
  publicDir: false,
  plugins: [vue(), cesium(), railwayCheckHtml(), railwayData()],
  resolve: { alias: { '@': resolve(__dirname, 'src') } },
  server: {
    host: '0.0.0.0',
    port: 8062,
    strictPort: true,
    // Allow reverse proxies and external hostnames to reach the dev server.
    // This only affects `vite dev`; production output is unaffected.
    allowedHosts: true,
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 5000,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        railwayCheck: resolve(__dirname, 'dev/railway-check/index.html'),
      },
    },
  },
});
