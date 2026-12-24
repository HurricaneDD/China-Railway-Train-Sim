#!/usr/bin/env python3
"""Fetch the cnrail 2.0 source data used by build_cnrail_dataset.py.

Usage:
    python3 data/scripts/crawl_cnrail.py --stage all
    python3 data/scripts/crawl_cnrail.py --stage tiles
    python3 data/scripts/crawl_cnrail.py --stage stations
    python3 data/scripts/crawl_cnrail.py --stage features
    python3 data/scripts/crawl_cnrail.py --stage categories

The crawler is deliberately polite: it uses cached responses under
data/cnrail/cache, retries with backoff and limits concurrent requests. It
requires mapbox-vector-tile for decoding the site's vector tiles. The browser
build does not need Python or this script; generated data is committed under
data/cnrail.
"""
from __future__ import annotations

import argparse
import collections
import concurrent.futures
import gzip
import json
import math
import os
import queue
import sys
import threading
import time
import urllib.request
from pathlib import Path

try:
    import mapbox_vector_tile
except ImportError as exc:  # pragma: no cover
    raise SystemExit('crawl_cnrail.py needs mapbox-vector-tile: ' + str(exc))

ROOT = Path(__file__).resolve().parents[2]
SITE_BASE = 'https://cnrail.geogv.org'
TILE_BASE = 'https://railmap.geogv.org/data/wtrans2-20261125'
SITE_DATA_VERSION = 'wtrans2-20261125'
START_KID = 'cfb6867e743c46019339f5808ad8259a'  # 北京站
USER_AGENT = 'Mozilla/5.0 (compatible; ChinaRailwayTrainSim data import)'


def cache_path(root: Path, *parts: str) -> Path:
    path = root.joinpath(*parts)
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def load_json(path: Path, default=None):
    try:
        with open(path, encoding='utf-8') as handle:
            return json.load(handle)
    except FileNotFoundError:
        return default


def write_json(path: Path, value, compact=True):
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, 'w', encoding='utf-8') as handle:
        if compact:
            json.dump(value, handle, ensure_ascii=False, separators=(',', ':'))
        else:
            json.dump(value, handle, ensure_ascii=False, indent=1)


def decode_payload(value: str):
    length = ord(value[0])
    key = value[1:1 + length]
    body = value[length + 1:]
    return json.loads(''.join(chr(ord(body[i]) - ord(key[i % len(key)])) for i in range(len(body))))


def fetch_json(url: str, retries=4):
    for attempt in range(retries):
        try:
            request = urllib.request.Request(url, headers={'User-Agent': USER_AGENT})
            value = json.loads(urllib.request.urlopen(request, timeout=30).read().decode('utf-8'))
            if isinstance(value, str):
                value = decode_payload(value)
            return value
        except Exception:
            if attempt == retries - 1:
                return None
            time.sleep(1 + attempt * 2)
    return None


def fetch_tile(root: Path, z: int, x: int, y: int):
    path = cache_path(root, 'tiles', str(z), str(x), f'{y}.pbf')
    if path.exists():
        return path.read_bytes()
    url = f'{TILE_BASE}/{z}/{x}/{y}.pbf'
    for attempt in range(4):
        try:
            request = urllib.request.Request(url, headers={'User-Agent': USER_AGENT})
            data = urllib.request.urlopen(request, timeout=30).read()
            try:
                data = gzip.decompress(data)
            except Exception:
                pass
            path.write_bytes(data)
            return data
        except Exception:
            if attempt == 3:
                return None
            time.sleep(1 + attempt * 2)
    return None


def tile_point(z, x, y, px, py, extent):
    n = 2 ** z
    lon = (x + px / extent) / n * 360 - 180
    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + 1 - py / extent) / n))))
    return lon, lat


def walk_parts(coords, callback):
    if not coords:
        return
    if isinstance(coords[0], (int, float)):
        return
    if isinstance(coords[0][0], (int, float)):
        callback(coords)
    else:
        for child in coords:
            walk_parts(child, callback)


def compute_tiles(formal: Path, z: int):
    def tile(lon, lat):
        n = 2 ** z
        return int((lon + 180) / 360 * n), int((1 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2 * n)
    tiles = set()
    for path in sorted(formal.glob('*.geojson')):
        collection = load_json(path, {}) or {}
        for feature in collection.get('features', []):
            for part in feature.get('geometry', {}).get('coordinates', []):
                for lon, lat in part:
                    tiles.add(tile(lon, lat))
    return sorted(tiles)


def tile_stage(root: Path, formal: Path, workers: int):
    for z in (8, 9, 10):
        tiles = compute_tiles(formal, z)
        write_json(root / f'z{z}_tiles_all.json', tiles)
        counts = collections.Counter()
        by_name = collections.defaultdict(collections.Counter)
        railpoi = {}
        lowzoom = {}
        def work(item):
            x, y = item
            raw = fetch_tile(root, z, x, y)
            if raw is None:
                return None
            try:
                decoded = mapbox_vector_tile.decode(raw)
            except Exception:
                return None
            rail = []
            for feature in (decoded.get('rail') or {}).get('features', []):
                props = feature.get('properties') or {}
                rail.append((props.get('name:zh'), props.get('type')))
            points = {}
            for layer_name in ('railpoi0', 'railpoi1'):
                layer = decoded.get(layer_name)
                if not layer:
                    continue
                for feature in layer.get('features', []):
                    props = feature.get('properties') or {}
                    kid = props.get('kid')
                    if kid:
                        points[kid] = {
                            'name': props.get('name:zh'), 'type': props.get('type'),
                            'icon': props.get('icon'), 'level': props.get('level'), 'layer': layer_name,
                        }
            return rail, points
        print(f'tiles z{z}: {len(tiles)}', flush=True)
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as executor:
            for index, result in enumerate(executor.map(work, tiles)):
                if result:
                    rail, points = result
                    for name, type_code in rail:
                        counts[type_code] += 1
                        if name:
                            by_name[name][type_code] += 1
                    for kid, info in points.items():
                        railpoi.setdefault(kid, info)
                        if z < 10:
                            lowzoom.setdefault(kid, info)
                if (index + 1) % 400 == 0:
                    print(f'  {index + 1}/{len(tiles)}', flush=True)
        write_json(root / f'rail_types_z{z}.json', {
            'types': dict(counts),
            'names': {name: dict(types) for name, types in by_name.items()},
            **({'railpoi': railpoi} if z == 10 else {}),
        })
        if z < 10:
            merged = load_json(root / 'railpoi_lowzoom.json', {}) or {}
            merged.update(lowzoom)
            write_json(root / 'railpoi_lowzoom.json', merged)


def poi_station_data(poi):
    for entry in (poi or {}).get('exd') or []:
        if isinstance(entry, dict) and entry.get('view') == 'station' and isinstance(entry.get('data'), dict):
            return entry['data']
    return None


def fetch_poi(root: Path, kid: str):
    path = cache_path(root, 'poi', f'{kid}.json')
    if path.exists():
        try:
            return json.loads(path.read_text(encoding='utf-8'))
        except Exception:
            pass
    value = fetch_json(f'{SITE_BASE}/api/poi/{kid}?locale=zhcn')
    if value is not None:
        write_json(path, value)
    return value


def closure(root: Path, workers: int):
    seeds = set()
    for name in ('closure_result.json', 'bfs_result.json', 'bfs_progress.json'):
        data = load_json(root / name, {}) or {}
        seeds.update((data.get('stations') or {}).keys())
    for name, key in (('railpoi_lowzoom.json', None), ('rail_types_z10.json', 'railpoi')):
        data = load_json(root / name, {}) or {}
        seeds.update((data if key is None else data.get(key, {})).keys())
    categories = load_json(root / 'station_categories.json', {}) or {}
    seeds.update((categories.get('all') or {}).keys())
    seeds.add(START_KID)
    print(f'station closure seeds: {len(seeds)}', flush=True)
    seen = set(seeds)
    stations = {}
    lines = {}
    errors = []
    work_queue = queue.Queue()
    for kid in seeds:
        work_queue.put(kid)
    lock = threading.Lock()
    stop = object()
    def worker():
        while True:
            kid = work_queue.get()
            if kid is stop:
                work_queue.task_done()
                return
            try:
                poi = fetch_poi(root, kid)
                if not poi:
                    continue
                data = poi_station_data(poi) or {}
                record = {
                    'kid': kid, 'name': poi.get('name'), 'geom': poi.get('geom'),
                    'location': poi.get('location'), 'featureType': poi.get('featureType'), 'data': data,
                }
                with lock:
                    stations[kid] = record
                    if poi.get('featureType') == '地铁站':
                        continue
                    for connection in data.get('connection') or []:
                        eid = connection.get('eid')
                        if eid:
                            lines.setdefault(eid, set()).add(connection.get('linename') or '')
                        for side in ('next', 'prev'):
                            for item in connection.get(side) or []:
                                adjacent = (item or {}).get('adj') or {}
                                next_kid = adjacent.get('kid')
                                if next_kid and next_kid not in seen:
                                    seen.add(next_kid)
                                    work_queue.put(next_kid)
                    if len(stations) % 200 == 0:
                        print(f'  stations={len(stations)} queue={work_queue.unfinished_tasks} lines={len(lines)}', flush=True)
            except Exception as error:
                errors.append((kid, repr(error)))
            finally:
                work_queue.task_done()
    threads = [threading.Thread(target=worker, daemon=True) for _ in range(workers)]
    for thread in threads:
        thread.start()
    work_queue.join()
    for _ in threads:
        work_queue.put(stop)
    for thread in threads:
        thread.join()
    write_json(root / 'closure_result.json', {
        'stations': stations,
        'lines': {eid: sorted(names) for eid, names in lines.items()},
        'errors': errors,
    })
    print(f'station closure: {len(stations)} stations, {len(lines)} lines, {len(errors)} errors', flush=True)


def feature_stage(root: Path, workers: int):
    eids = set()
    for name in ('closure_result.json', 'bfs_result.json', 'bfs_progress.json'):
        data = load_json(root / name, {}) or {}
        eids.update((data.get('lines') or {}).keys())
    for path in (root / 'poi').glob('*.json'):
        try:
            data = json.loads(path.read_text(encoding='utf-8'))
        except Exception:
            continue
        for entry in data.get('exd') or []:
            for connection in ((entry or {}).get('data') or {}).get('connection') or []:
                if connection.get('eid'):
                    eids.add(connection['eid'])
    print(f'line metadata: {len(eids)}', flush=True)
    def work(eid):
        path = cache_path(root, 'feature', f'{eid}.json')
        if path.exists():
            return True
        value = fetch_json(f'{SITE_BASE}/api/feature/{eid}?locale=zhcn')
        if value is not None:
            write_json(path, value)
            return True
        return False
    good = bad = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as executor:
        for index, ok in enumerate(executor.map(work, sorted(eids))):
            if ok:
                good += 1
            else:
                bad += 1
            if (index + 1) % 100 == 0:
                print(f'  {index + 1}/{len(eids)} ok={good} bad={bad}', flush=True)
    print(f'line metadata done: ok={good} bad={bad}', flush=True)


def categories_stage(root: Path, workers: int):
    coords = {}
    for path in (root / 'poi').glob('*.json'):
        try:
            poi = json.loads(path.read_text(encoding='utf-8'))
        except Exception:
            continue
        if poi.get('featureType') not in ('火车站', '线路所'):
            continue
        geom = poi.get('geom') or {}
        if geom.get('type') == 'Point' and len(geom.get('coordinates') or []) >= 2:
            coords[path.stem] = geom['coordinates']
    def tile_of(lon, lat):
        n = 2 ** 15
        return int((lon + 180) / 360 * n), int((1 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2 * n)
    tiles = sorted({tile_of(*coordinate) for coordinate in coords.values()})
    print(f'station tiles z15: {len(tiles)} (stations {len(coords)})', flush=True)
    stations = {}
    all_kids = {}
    facilities = {}
    def work(item):
        x, y = item
        raw = fetch_tile(root, 15, x, y)
        if raw is None:
            return None
        try:
            decoded = mapbox_vector_tile.decode(raw)
        except Exception:
            return None
        found = {}
        for layer_name in ('railpoi0', 'railpoi1'):
            layer = decoded.get(layer_name)
            if not layer:
                continue
            for feature in layer.get('features', []):
                props = feature.get('properties') or {}
                kid = props.get('kid')
                if kid:
                    found[kid] = {
                        'name': props.get('name:zh'), 'type': props.get('type'),
                        'icon': props.get('icon'), 'level': props.get('level'), 'layer': layer_name,
                    }
        fac = []
        for layer_name, layer in decoded.items():
            if layer_name in ('railpoi0', 'railpoi1'):
                continue
            extent = layer.get('extent', 1024)
            for feature in layer.get('features', []):
                props = feature.get('properties') or {}
                icon = props.get('icon') or ''
                if icon not in ('railway_facility', 'railway_depot', 'railway_coach_yard'):
                    continue
                geometry = feature.get('geometry') or {}
                if geometry.get('type') != 'Point':
                    continue
                lon, lat = tile_point(15, x, y, geometry['coordinates'][0], geometry['coordinates'][1], extent)
                fac.append((props.get('name:zh'), icon, lon, lat))
        return found, fac
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as executor:
        for index, result in enumerate(executor.map(work, tiles)):
            if result:
                found, fac = result
                for kid, info in found.items():
                    stations.setdefault(kid, info)
                    all_kids.setdefault(kid, info)
                for name, icon, lon, lat in fac:
                    key = (name or '', icon, round(lon, 5), round(lat, 5))
                    facilities.setdefault(key, {'name': name, 'icon': icon, 'lon': lon, 'lat': lat})
            if (index + 1) % 400 == 0:
                print(f'  {index + 1}/{len(tiles)}', flush=True)
    write_json(root / 'station_categories.json', {
        'stations': stations, 'all': all_kids, 'facilities': list(facilities.values()),
    })
    print(f'station categories: {len(stations)} kids, {len(facilities)} facilities', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--stage', choices=('tiles', 'stations', 'features', 'categories', 'all'), default='all')
    parser.add_argument('--cache', type=Path, default=ROOT / 'data/cnrail/cache')
    parser.add_argument('--formal', type=Path, default=ROOT / 'data/geojson')
    parser.add_argument('--workers', type=int, default=4)
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    stages = ('tiles', 'stations', 'features', 'categories', 'stations', 'features') if args.stage == 'all' else (args.stage,)
    for stage in stages:
        print(f'=== {stage} ===', flush=True)
        if stage == 'tiles':
            tile_stage(args.cache, args.formal, args.workers)
        elif stage == 'stations':
            closure(args.cache, args.workers)
        elif stage == 'features':
            feature_stage(args.cache, args.workers)
        elif stage == 'categories':
            categories_stage(args.cache, args.workers)


if __name__ == '__main__':
    main()
