#!/usr/bin/env node
/**
 * Guard the GitHub Pages artifact against the "raw Vite source" white screen.
 *
 * `dist/index.html` must be the built entry (hashed module + Cesium tags), never
 * the repository's source `index.html` with `/src/main.ts`. The Pages workflow
 * runs this after `vite build`; it also fails when data, media, Cesium runtime
 * files or the nested inspector entry are missing from the uploaded directory.
 */
import { readFile, readdir, stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, 'dist');
const errors = [];

async function requireFile(relative, minimumBytes = 0) {
  const path = resolve(dist, relative);
  const info = await stat(path).catch(() => null);
  if (!info?.isFile()) {
    errors.push(`缺少文件：dist/${relative}`);
    return null;
  }
  if (info.size < minimumBytes) {
    errors.push(`文件过小：dist/${relative}（${info.size} B < ${minimumBytes} B）`);
  }
  return readFile(path);
}

async function requireDirectory(relative) {
  const path = resolve(dist, relative);
  const info = await stat(path).catch(() => null);
  if (!info?.isDirectory()) {
    errors.push(`缺少目录：dist/${relative}`);
    return null;
  }
  return path;
}

function requireMatch(html, pattern, description) {
  if (!pattern.test(html)) errors.push(`构建入口不符合预期：${description}`);
}

const mainHtml = await requireFile('index.html', 500);
if (mainHtml) {
  const html = mainHtml.toString('utf8');
  if (html.includes('/src/main.ts')) {
    errors.push('dist/index.html 仍是 Vite 源码入口（/src/main.ts），不能发布到 GitHub Pages');
  }
  requireMatch(html, /<script[^>]+src="\.\/assets\/main-[^"]+\.js"/, '缺少 ./assets/main-*.js 构建产物');
  requireMatch(html, /href="cesium\/Widgets\/widgets\.css"/, '缺少 Cesium 样式');
  requireMatch(html, /src="cesium\/Cesium\.js"/, '缺少 Cesium 运行库');
}

const inspectorHtml = await requireFile('dev/railway-check/index.html', 200);
if (inspectorHtml) {
  const html = inspectorHtml.toString('utf8');
  if (/cesium/i.test(html)) errors.push('检查页仍注入 Cesium 标签');
  requireMatch(html, /src="\.\.\/\.\.\/assets\/railwayCheck-[^"]+\.js"/, '检查页缺少 ../../assets/railwayCheck-*.js');
}

await requireFile('.nojekyll');
await requireFile('cesium/Cesium.js', 1_000_000);
await requireFile('cesium/Widgets/widgets.css', 10_000);
await requireDirectory('cesium/Workers');
await requireDirectory('cesium/Assets');
await requireFile('data/stations.json', 100_000);
await requireFile('data/provinces_index.json', 1_000);
await requireFile('data/README.md');
await requireFile('media/index/04-trunk-lines.png', 100_000);

const geojsonDir = await requireDirectory('data/geojson');
if (geojsonDir) {
  const files = (await readdir(geojsonDir)).filter(name => name.endsWith('.geojson'));
  if (files.length !== 33) errors.push(`dist/data/geojson 应有 33 个省级文件，实际 ${files.length} 个`);
}

// 可选新版线路数据：增强 GeoJSON + FlatGeobuf 副本 + 覆盖率索引。设置默认旧版，但构建必须齐全，
// 否则切到“新版”时会静默退回正式数据，用户无法察觉功能缺失。
await requireFile('data/enriched/provinces_index.json', 1_000);
const enrichedDir = await requireDirectory('data/enriched/geojson');
if (enrichedDir) {
  const files = (await readdir(enrichedDir)).filter(name => name.endsWith('.geojson'));
  if (files.length !== 33) errors.push(`dist/data/enriched/geojson 应有 33 个省级文件，实际 ${files.length} 个`);
}
const fgbDir = await requireDirectory('data/enriched/fgb');
if (fgbDir) {
  const files = (await readdir(fgbDir)).filter(name => name.endsWith('.fgb'));
  if (files.length !== 33) errors.push(`dist/data/enriched/fgb 应有 33 个省级文件，实际 ${files.length} 个`);
}

// cnrail 2.0 数据版本：“2.0 仅车站设施”需要独立的线路 GeoJSON、车站/线路/连接资料与索引。
await requireFile('data/cnrail/provinces_index.json', 1_000);
await requireFile('data/cnrail/stations.json', 100_000);
await requireFile('data/cnrail/lines.json', 1_000);
await requireFile('data/cnrail/station_connections.json', 1_000);
await requireFile('data/cnrail/README.md');
const cnrailDir = await requireDirectory('data/cnrail/geojson');
if (cnrailDir) {
  const files = (await readdir(cnrailDir)).filter(name => name.endsWith('.geojson'));
  if (files.length !== 33) errors.push(`dist/data/cnrail/geojson 应有 33 个省级文件，实际 ${files.length} 个`);
}
const cnrailCache = await stat(resolve(dist, 'data/cnrail/cache')).catch(() => null);
if (cnrailCache) errors.push('dist/data/cnrail/cache 不应进入运行包');

// “2.0 (cnrail)”增量线路数据：当前瓦片源不含台湾 rail 图层，因此仍为 33 个省级文件。
await requireFile('data/cnrail-full/provinces_index.json', 1_000);
await requireFile('data/cnrail-full/README.md');
await requireFile('data/cnrail-full/incremental_manifest.json', 1_000);
await requireFile('data/cnrail-full/lines.json', 1_000);
await requireFile('data/cnrail-full/station_connections.json', 1_000);
const cnrailFullDir = await requireDirectory('data/cnrail-full/geojson');
if (cnrailFullDir) {
  const files = (await readdir(cnrailFullDir)).filter(name => name.endsWith('.geojson'));
  if (files.length !== 33) errors.push(`dist/data/cnrail-full/geojson 应有 33 个省级文件，实际 ${files.length} 个`);
}

// 3.0：全量 OSM 分省几何 + cnrail 分类/车站；当前 OSM 中国提取仍不含台湾。
await requireFile('data/osm3/provinces_index.json', 1_000);
await requireFile('data/osm3/README.md');
await requireFile('data/osm3/manifest.json', 1_000);
await requireFile('data/osm3/topology_report.json', 1_000);
await requireFile('data/osm3/lines.json', 1_000);
await requireFile('data/osm3/station_connections.json', 1_000);
const osm3Dir = await requireDirectory('data/osm3/geojson');
if (osm3Dir) {
  const files = (await readdir(osm3Dir)).filter(name => name.endsWith('.geojson'));
  if (files.length !== 33) errors.push(`dist/data/osm3/geojson 应有 33 个省级文件，实际 ${files.length} 个`);
}

const mergedData = await stat(resolve(dist, 'data/cnrailway.geojson')).catch(() => null);
if (mergedData) errors.push('dist/data/cnrailway.geojson 不应进入运行包（体积过大）');

if (errors.length) {
  console.error('verify-dist: 失败');
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

console.log('verify-dist: 通过（主应用构建入口、正式/增强/cnrail/cnrail-full/osm3 各 33 省数据、Cesium 资源、背景图与检查页入口完整）');
