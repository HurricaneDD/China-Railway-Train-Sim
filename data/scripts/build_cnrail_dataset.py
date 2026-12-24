#!/usr/bin/env python3
"""Build the cnrail 2.0 line and station dataset for the simulator.

Inputs are caches produced by the cnrail crawler (see data/scripts/crawl_cnrail.py
and data/cnrail/README.md). Outputs are the generated data files under
data/cnrail. The script requires numpy, scipy and mapbox-vector-tile; the
browser/application itself does not.

Design:
- cnrail only exposes its line geometry through vector tiles, and that geometry
  is itself derived from OpenStreetMap. To keep the simulator's precise OSM
  topology and V1 segment IDs, the 2.0 line files reuse the existing per-province
  OSM geometry and add cnrail classification attributes. Line classes come from
  cnrail's rail vector-tile `type` (HSR/RR/R/F/NONE) and line API metadata;
  double/single-track comes from the line API's `lines` field when available.
- Stations and their connections come from the cnrail POI/feature APIs. The
  cnrail display coordinates are converted to WGS84 with one fitted affine
  transform from telecode-matched stations.
"""
from __future__ import annotations

import argparse
import collections
import datetime as dt
import json
import math
import re
import sys
import time
from pathlib import Path

import numpy as np

try:
    from scipy.spatial import cKDTree
    import mapbox_vector_tile
except ImportError as exc:  # pragma: no cover - environment helper
    raise SystemExit('build_cnrail_dataset.py needs scipy and mapbox-vector-tile: ' + str(exc))

from cnrail_common import (
    SITE_DATA_VERSION,
    SITE_URL,
    LINE_CLASSES,
    STATION_CATEGORIES,
    category_from_tile,
    class_from_railtype,
    class_from_type,
    clean_location,
    name_keys,
    parse_location,
    parse_track_count,
    station_short_name,
    tracks_from_type,
)

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_CACHE = ROOT / 'data/cnrail/cache'
DEFAULT_OUT = ROOT / 'data/cnrail'
DEFAULT_FORMAL = ROOT / 'data/geojson'

LINE_OVERRIDE_LINK = {'LINK', '铁路渡轮'}


def load_json(path: Path, default=None):
    try:
        with open(path, encoding='utf-8') as handle:
            return json.load(handle)
    except FileNotFoundError:
        return default


def load_json_string(path: Path):
    """Some API responses are JSON string envelopes; caches are normally decoded."""
    value = load_json(path)
    if isinstance(value, str):
        return decode_payload(value)
    return value


def decode_payload(value: str):
    length = ord(value[0])
    key = value[1:1 + length]
    body = value[length + 1:]
    decoded = ''.join(chr(ord(body[i]) - ord(key[i % len(key)])) for i in range(len(body)))
    return json.loads(decoded)


def write_json(path: Path, value, pretty=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, 'w', encoding='utf-8') as handle:
        if pretty:
            json.dump(value, handle, ensure_ascii=False, indent=1)
        else:
            json.dump(value, handle, ensure_ascii=False, separators=(',', ':'))


def haversine(a, b):
    lon1, lat1 = a
    lon2, lat2 = b
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lon2 - lon1)
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(min(1.0, h)))


def poi_station_data(poi):
    if not isinstance(poi, dict):
        return None
    for entry in poi.get('exd') or []:
        if isinstance(entry, dict) and entry.get('view') == 'station' and isinstance(entry.get('data'), dict):
            return entry['data']
    return None


def line_feature(path: Path):
    payload = load_json_string(path)
    if not isinstance(payload, dict):
        return None
    data = payload.get('data')
    return data if isinstance(data, dict) else None


def tile_point(z, x, y, px, py, extent):
    n = 2 ** z
    lon = (x + px / extent) / n * 360 - 180
    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + 1 - py / extent) / n))))
    return lon, lat


def walk_points(coords, callback):
    if coords and isinstance(coords[0], (int, float)):
        callback(coords)
    else:
        for child in coords or []:
            walk_points(child, callback)


def walk_line_parts(coords, callback):
    """Yield each LineString part as a coordinate list, never joining parts."""
    if not coords:
        return
    if isinstance(coords[0], (int, float)):
        return
    if isinstance(coords[0][0], (int, float)):
        callback(coords)
    else:
        for child in coords:
            walk_line_parts(child, callback)


def fit_transform(pois, base_stations):
    """Fit cnrail display coords = A * WGS84 + b. Returns forward and inverse."""
    by_code = {station['telecode']: station for station in base_stations if station.get('telecode')}
    rows = []
    for station in pois:
        data = poi_station_data(station.get('poi'))
        telecode = (data or {}).get('tele_code')
        base = by_code.get(telecode)
        geom = station.get('poi', {}).get('geom') or {}
        if not base or geom.get('type') != 'Point':
            continue
        lon, lat = geom.get('coordinates', [None, None])[:2]
        if lon is None or lat is None:
            continue
        rows.append((base['longitude'], base['latitude'], lon, lat))
    if len(rows) < 20:
        raise RuntimeError(f'not enough telecode-matched stations to fit transform: {len(rows)}')
    matrix = np.array(rows, dtype=float)
    design = np.column_stack([matrix[:, 0], matrix[:, 1], np.ones(len(matrix))])
    tx = np.linalg.lstsq(design, matrix[:, 2], rcond=None)[0]
    ty = np.linalg.lstsq(design, matrix[:, 3], rcond=None)[0]
    for _ in range(10):
        px = design @ tx
        py = design @ ty
        residual = np.sqrt(((px - matrix[:, 2]) * 111320 * np.cos(np.radians(matrix[:, 1]))) ** 2
                           + ((py - matrix[:, 3]) * 110540) ** 2)
        keep = residual < np.percentile(residual, 90)
        tx = np.linalg.lstsq(design[keep], matrix[keep, 2], rcond=None)[0]
        ty = np.linalg.lstsq(design[keep], matrix[keep, 3], rcond=None)[0]
    px = design @ tx
    py = design @ ty
    residual = np.sqrt(((px - matrix[:, 2]) * 111320 * np.cos(np.radians(matrix[:, 1]))) ** 2
                       + ((py - matrix[:, 3]) * 110540) ** 2)
    forward = np.array([[tx[0], tx[1], tx[2]], [ty[0], ty[1], ty[2]], [0, 0, 1]], dtype=float)
    inverse = np.linalg.inv(forward)
    result = {
        'site_from_wgs': {'x': tx.tolist(), 'y': ty.tolist()},
        'wgs_from_site': {'x': inverse[0].tolist(), 'y': inverse[1].tolist()},
        'pairs': len(matrix),
        'residual_median_m': float(np.median(residual)),
        'residual_p90_m': float(np.percentile(residual, 90)),
        'source': 'cnrail POI station geometry (telecode matched) vs data/stations.json WGS84',
    }
    return result


def build_site_index(cache: Path, transform, z=10):
    tiles = load_json(cache / f'z{z}_tiles_all.json', [])
    tile_root = cache / 'tiles' / str(z)
    points, type_ids, name_ids = [], [], []
    type_names = []
    site_names = []
    type_index = {}
    name_index = {}
    inverse = transform['wgs_from_site']
    ax, ay = inverse['x'], inverse['y']
    for x, y in tiles:
        path = tile_root / str(x) / f'{y}.pbf'
        if not path.exists():
            continue
        try:
            tile = mapbox_vector_tile.decode(path.read_bytes())
        except Exception:
            continue
        layer = tile.get('rail')
        if not layer:
            continue
        extent = layer.get('extent', 1024)
        for feature in layer.get('features', []):
            props = feature.get('properties') or {}
            type_code = props.get('type') or ''
            name = props.get('name:zh')
            if type_code not in type_index:
                type_index[type_code] = len(type_names)
                type_names.append(type_code)
            if name not in name_index:
                name_index[name] = len(site_names)
                site_names.append(name)
            t_id = type_index[type_code]
            n_id = name_index[name]
            def sample_part(part):
                lonlat = []
                for coords in part:
                    lon, lat = tile_point(z, x, y, coords[0], coords[1], extent)
                    lonlat.append((ax[0] * lon + ax[1] * lat + ax[2], ay[0] * lon + ay[1] * lat + ay[2]))
                if len(lonlat) < 2:
                    return
                for i in range(len(lonlat) - 1):
                    p0, p1 = lonlat[i], lonlat[i + 1]
                    distance = math.hypot((p1[0] - p0[0]) * 111320 * math.cos(math.radians(p0[1])),
                                          (p1[1] - p0[1]) * 110540)
                    steps = max(1, int(distance / 120))
                    for step in range(steps):
                        t = step / steps
                        points.append((p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t))
                        type_ids.append(t_id)
                        name_ids.append(n_id)
            walk_line_parts(feature.get('geometry', {}).get('coordinates', []), sample_part)
    if not points:
        raise RuntimeError('no cnrail vector-tile geometry available for spatial classification')
    tree = cKDTree(np.array(points, dtype=float))
    name_keys_cache = [name_keys(name) for name in site_names]
    return {
        'tree': tree,
        'types': np.array(type_ids, dtype=np.int32),
        'names': np.array(name_ids, dtype=np.int32),
        'type_names': type_names,
        'site_names': site_names,
        'name_keys': name_keys_cache,
        'count': len(points),
    }


def name_lookup_maps(cache: Path, line_data):
    raw_types = collections.defaultdict(collections.Counter)
    for z in (8, 9, 10):
        mapping = (load_json(cache / f'rail_types_z{z}.json', {}) or {}).get('names', {})
        for name, counts in mapping.items():
            raw_types[name].update(counts)
    key_types = collections.defaultdict(collections.Counter)
    key_names = collections.defaultdict(collections.Counter)
    for name, counts in raw_types.items():
        keys = name_keys(name)
        if not keys:
            continue
        for key in keys:
            key_types[key].update(counts)
            key_names[key][name] += sum(counts.values())
    api_by_key = collections.defaultdict(list)
    for eid, data in line_data.items():
        for key in name_keys(data.get('name')):
            api_by_key[key].append((eid, data))
    return raw_types, key_types, key_names, api_by_key


def choose_api(keys, api_by_key):
    candidates = []
    seen = set()
    for key in keys:
        for eid, data in api_by_key.get(key, []):
            if eid not in seen:
                seen.add(eid)
                candidates.append((eid, data))
    if not candidates:
        return None, None
    candidates.sort(key=lambda item: (len(item[1].get('name') or ''), item[1].get('name') or '', item[0]))
    return candidates[0] if len(candidates) == 1 else (None, None)


def merge_tile_types(keys, key_types):
    counter = collections.Counter()
    for key in keys:
        counter.update(key_types.get(key, {}))
    return counter


def dominant_type(counter):
    if not counter:
        return None
    return max(counter.items(), key=lambda item: (item[1], item[0]))[0]


def pick_site_name(keys, key_names, chosen_type=None):
    candidates = collections.Counter()
    for key in keys:
        candidates.update(key_names.get(key, {}))
    if not candidates:
        return None
    return candidates.most_common(1)[0][0]


def name_level_info(name, key_types, key_names, api_by_key, cache):
    cached = cache.get(name)
    if cached is not None:
        return cached
    keys = name_keys(name)
    tile_types = merge_tile_types(keys, key_types)
    tile_type = dominant_type(tile_types)
    site_name = pick_site_name(keys, key_names, tile_type)
    api_eid, api_line = choose_api(keys, api_by_key)
    if not api_line and site_name:
        api_eid, api_line = choose_api(name_keys(site_name), api_by_key)
    info = {
        'keys': keys, 'tile_types': tile_types, 'tile_type': tile_type,
        'site_name': site_name, 'api_eid': api_eid, 'api_line': api_line,
    }
    cache[name] = info
    return info


def classify_feature(props, geometry, site_index, key_types, key_names, api_by_key, name_cache):
    name = props.get('name') or ''
    info = name_level_info(name, key_types, key_names, api_by_key, name_cache)
    keys = info['keys']
    tile_types = info['tile_types']
    tile_type = info['tile_type']
    site_name = info['site_name']
    api_eid, api_line = info['api_eid'], info['api_line']

    # representative point of the longest part, used for local tile lookup
    parts = []
    walk_line_parts(geometry.get('coordinates', []), lambda coords: parts.append(coords))
    nearest = None
    if parts:
        part = max(parts, key=len)
        lon, lat = part[len(part) // 2][:2]
        k = 5 if keys else 1
        distances, indices = site_index['tree'].query([lon, lat], k=k)
        if k == 1:
            distances, indices = [distances], [indices]
        same_name = None
        for distance, index in zip(distances, indices):
            if keys and site_index['name_keys'][site_index['names'][index]] & keys:
                same_name = (distance, index)
                break
        chosen = same_name or (distances[0], indices[0])
        distance, index = chosen
        nearest = {
            'distance_m': haversine((lon, lat), (site_index['tree'].data[index][0], site_index['tree'].data[index][1])),
            'type': site_index['type_names'][site_index['types'][index]],
            'name': site_index['site_names'][site_index['names'][index]],
            'same_name': same_name is not None,
        }
        if not api_line and nearest.get('name'):
            api_eid, api_line = choose_api(name_keys(nearest['name']), api_by_key)

    base_type = tile_type
    source = 'name' if tile_type else None
    class_id = None
    tracks = parse_track_count((api_line or {}).get('lines'))
    line_name = (api_line or {}).get('name') or site_name or ''
    rail_type = (api_line or {}).get('railtype') or ''
    if tile_type:
        class_id = class_from_type(tile_type)
        if nearest and nearest.get('same_name') and nearest.get('type'):
            base_type = nearest['type']
            class_id = class_from_type(base_type)
            source = 'name+spatial'
        if tracks not in (1, 2):
            tracks = tracks_from_type(base_type)
    elif api_line:
        class_id = class_from_railtype(rail_type, line_name)
        source = 'api'
    elif nearest and nearest.get('distance_m', 1e9) < 2500:
        base_type = nearest.get('type')
        class_id = class_from_type(base_type)
        source = 'spatial'
        if tracks not in (1, 2):
            tracks = tracks_from_type(base_type)
        if not line_name:
            line_name = nearest.get('name') or ''
    else:
        class_id = 'other'
        source = 'fallback'

    if rail_type in LINE_OVERRIDE_LINK:
        class_id = 'other'
    elif class_id in ('hsr', 'fast', 'passenger') and '城际' in (line_name or ''):
        class_id = 'intercity'
    elif class_id in ('hsr', 'fast', 'passenger') and '城际' in name:
        class_id = 'intercity'
    if class_id not in LINE_CLASSES:
        class_id = 'other'
    if tracks not in (1, 2):
        tracks = tracks_from_type(base_type) if base_type else None

    result = {
        'cnrail_class': class_id,
        'cnrail_source': source,
        'cnrail_color': LINE_CLASSES[class_id]['color'],
    }
    if tracks in (1, 2):
        result['cnrail_tracks'] = tracks
    if base_type:
        result['cnrail_tile_type'] = base_type
    if api_eid:
        result['cnrail_id'] = api_eid
    if line_name:
        result['cnrail_name'] = line_name
    return result


def load_pois(cache: Path):
    result = []
    for path in sorted((cache / 'poi').glob('*.json')):
        value = load_json(path)
        if isinstance(value, str):
            try:
                value = decode_payload(value)
            except Exception:
                continue
        if not isinstance(value, dict):
            continue
        data = poi_station_data(value)
        feature_type = value.get('featureType')
        if feature_type not in ('火车站', '线路所'):
            continue
        result.append({'kid': path.stem, 'poi': value, 'data': data or {}, 'featureType': feature_type})
    return result


def load_line_data(cache: Path):
    lines = {}
    for path in sorted((cache / 'feature').glob('*.json')):
        value = load_json(path)
        if isinstance(value, str):
            try:
                value = decode_payload(value)
            except Exception:
                continue
        if not isinstance(value, dict):
            continue
        data = value.get('data')
        if isinstance(data, dict):
            lines[path.stem] = data
    return lines


def category_sources(cache: Path):
    sources = []
    lowzoom = load_json(cache / 'railpoi_lowzoom.json', {}) or {}
    for kid, info in lowzoom.items():
        sources.append((kid, info, 1))
    z10 = load_json(cache / 'rail_types_z10.json', {}) or {}
    for kid, info in (z10.get('railpoi') or {}).items():
        if isinstance(info, (list, tuple)):
            name, type_code, icon, level, layer = info
            info = {'name': name, 'type': type_code, 'icon': icon, 'level': level, 'layer': layer}
        sources.append((kid, info, 2))
    z15 = load_json(cache / 'station_categories.json', {}) or {}
    for kid, info in (z15.get('stations') or {}).items():
        if isinstance(info, (list, tuple)):
            name, type_code, icon, level, layer = info
            info = {'name': name, 'type': type_code, 'icon': icon, 'level': level, 'layer': layer}
        sources.append((kid, info, 3))
    merged = {}
    for kid, info, priority in sources:
        if not isinstance(info, dict):
            continue
        valid = category_from_tile(info.get('type'), info.get('icon')) is not None
        current = merged.get(kid)
        if current is None:
            merged[kid] = (info, priority, valid)
            continue
        current_valid = current[2]
        # Prefer a valid category from any zoom; otherwise keep the highest-priority
        # record for siteType/icon so the source remains traceable.
        if valid and (not current_valid or priority >= current[1]):
            merged[kid] = (info, priority, valid)
        elif not current_valid and priority >= current[1]:
            merged[kid] = (info, priority, valid)
    return {kid: info for kid, (info, _priority, _valid) in merged.items()}, z15


def make_line_info(eid, data, name_types, api_by_key):
    name = data.get('name') or ''
    keys = name_keys(name)
    counter = merge_tile_types(keys, name_types)
    tile_type = dominant_type(counter)
    rail_type = data.get('railtype') or ''
    class_id = class_from_type(tile_type) if tile_type else class_from_railtype(rail_type, name)
    if rail_type in LINE_OVERRIDE_LINK:
        class_id = 'other'
    elif class_id in ('hsr', 'fast', 'passenger') and '城际' in name:
        class_id = 'intercity'
    tracks = parse_track_count(data.get('lines'))
    if tracks not in (1, 2) and tile_type:
        tracks = tracks_from_type(tile_type)
    return {
        'id': eid,
        'name': name,
        'rail_type': rail_type or None,
        'lines': data.get('lines'),
        'tracks': tracks,
        'design_speed': data.get('design_speed'),
        'electrification': data.get('electrification'),
        'last_update': data.get('last_update'),
        'stations': data.get('stations') or [],
        'terminals': (data.get('stations') or [])[:1] + (data.get('stations') or [])[-1:],
        'tile_types': dict(counter),
        'class': class_id,
        'class_name': LINE_CLASSES[class_id]['name'],
        'color': LINE_CLASSES[class_id]['color'],
        'source': 'api',
    }


def name_fallback_line_info(eid, name, name_types):
    keys = name_keys(name)
    counter = merge_tile_types(keys, name_types)
    tile_type = dominant_type(counter)
    class_id = class_from_type(tile_type) if tile_type else 'other'
    if class_id in ('hsr', 'fast', 'passenger') and '城际' in (name or ''):
        class_id = 'intercity'
    return {
        'id': eid,
        'name': name,
        'rail_type': None,
        'lines': None,
        'tracks': tracks_from_type(tile_type),
        'design_speed': None,
        'electrification': None,
        'last_update': None,
        'stations': [],
        'terminals': [],
        'tile_types': dict(counter),
        'class': class_id,
        'class_name': LINE_CLASSES[class_id]['name'],
        'color': LINE_CLASSES[class_id]['color'],
        'source': 'connection',
    }


def parse_location_tokens(location, provinces):
    province, city, district, tokens = parse_location(location, provinces)
    return province, city, district, tokens


def facility_id(name, icon, lon, lat):
    import hashlib
    raw = f'{name}|{icon}|{lon:.5f}|{lat:.5f}'.encode('utf-8')
    return 'facility-' + hashlib.sha1(raw).hexdigest()[:20]


def write_readme(path: Path, stats, transform, site_info):
    counts = stats['class_counts']
    lines = [
        '# cnrail 2.0 数据版本（2.0（来自cnrail））',
        '',
        '- 来源网站：[中国铁路地图 cnrail](<https://cnrail.geogv.org/zhcn/>)，数据版本 `' + SITE_DATA_VERSION + '`。',
        '- 抓取日期：' + stats['retrieved_at'] + '。',
        '- 许可：除特别注明的图文外，cnrail 内容按 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.zh-hans) 提供；线路几何原始版权为 © OpenStreetMap contributors（ODbL 1.0）。',
        '',
        '## 文件',
        '',
        '- `provinces_index.json`：33 个省级分省线路文件索引。',
        '- `geojson/`：33 个省级线路 GeoJSON。几何、要素顺序和 `osm_id` 与正式数据一致，新增 `cnrail_*` 属性。',
        '- `stations.json`：车站/设施站点，含 cnrail 分类、运营路局、电报码、省市区、坐标和 `lineIds`。',
        '- `lines.json`：cnrail 线路元数据、车站序列/里程、终点、设计速度、电气化、轨道数和分类。',
        '- `station_connections.json`：按车站保存的 cnrail `prev`/`next` 正线相邻站与线路终点方向（运行时暂不加载，预留）。',
        '',
        '## 线路分类与颜色',
        '',
        '| 类别键 | 中文 | 颜色 |',
        '|---|---|---|',
    ]
    for key, value in LINE_CLASSES.items():
        lines.append(f"| `{key}` | {value['name']} | `{value['color']}` |")
    lines += [
        '',
        '`cnrail_class` 来自 cnrail 矢量瓦片 `rail` 图层的 `type`（HSR/RR/R/F/NONE），其中名称含“城际”的线路归入 `intercity`；`LINK`、联络线和专用线归入 `other`。双线/单线由 cnrail 线路 API 的 `lines` 字段优先确定，字段为多区段混合时退回该区段瓦片类型的 `2` 后缀。',
        '',
        '- 双线/单线另存为 `cnrail_tracks`（1/2）。',
        '- `cnrail_id` 指向 `lines.json` 中的线路；无法按名称匹配线路 API 时只保留 `cnrail_name`/`cnrail_tile_type`。',
        '- `cnrail_source` 记录分类来源：`name`（按线路名匹配瓦片类型）、`name+spatial`（同名线路的就近区段类型）、`api`（线路 API 元数据）、`spatial`（无名称时按最近 cnrail 线路）、`fallback`（未匹配，归入其他）。',
        '',
        '## 车站分类',
        '',
        '| 类别键 | 中文 |',
        '|---|---|',
    ]
    for key, value in STATION_CATEGORIES.items():
        lines.append(f"| `{key}` | {value['label']} |")
    lines += [
        '',
        '站点分类来自 cnrail 的 `railpoi` 图层 `type`/`icon`；线路所/信号站来自同一图层；`railway_facility`、`railway_depot`、`railway_coach_yard` 来自通用 `imptpoi` 图层（站点瓦片附近的设施，覆盖不保证全国完整）。',
        '',
        '## 坐标',
        '',
        'cnrail 地图使用一套平移后的展示坐标（不是 WGS84/GCJ-02）。本数据用中文电报码匹配正式车站坐标拟合仿射变换：',
        '',
        '```json',
        json.dumps(transform['wgs_from_site'], ensure_ascii=False),
        '```',
        '',
        '逐站拟合中位残差约 ' + str(round(transform['residual_median_m'], 1)) + ' m，P90 约 ' + str(round(transform['residual_p90_m'], 1)) + ' m。站点保留 WGS84 经纬度；线路几何沿用正式 OSM 数据，不做二次偏移。',
        '',
        '## 本次生成统计',
        '',
        '- 车站/设施记录：' + str(stats['station_count']) + ' 条（其中设施 ' + str(stats['facility_count']) + ' 条）；待补坐标：' + str(stats['pending_count']) + ' 条；未分类：' + str(stats['unknown_count']) + ' 条。',
        '- 线路分类要素：' + str(stats['feature_total']) + ' 条；匹配到线路 API：' + str(stats['feature_with_line_id']) + ' 条。',
        '- 分类来源：' + json.dumps(stats['source_counts'], ensure_ascii=False) + '。',
        '- 线路类别：' + json.dumps(counts, ensure_ascii=False) + '。',
        '',
        '## 限制',
        '',
        '- cnrail 仅通过矢量瓦片提供线路几何，且其几何取自 OpenStreetMap；为避免降低轨道精度和破坏 V1 区段编号，本版本复用现有 OSM 几何，仅叠加 cnrail 分类与关系数据。',
        '- 线路分类按线路名/最近 cnrail 瓦片区段匹配，密集枢纽或未命名站场可能取到相邻线路的类别；`cnrail_source` 与 `cnrail_tile_type` 可用于筛选或后续修正。',
        '- 设施（其他铁路设施、铁路货场、动车整备场）只在车站附近 z15 瓦片中采集，非全国全量。',
        '- `station_connections.json` 的 `prev`/`next` 是 cnrail 线路序列的前/后一站，不等同于国铁“上行/下行”或联锁方向；未推断上下行。',
    ]
    path.write_text('\n'.join(lines) + '\n', encoding='utf-8')


def build_dataset(cache: Path, out: Path, formal: Path, base_stations_path: Path, base_index_path: Path):
    started = time.time()
    base_index = load_json(base_index_path)
    base_stations = (load_json(base_stations_path) or {}).get('stations', [])
    base_provinces = [entry['province'] for entry in base_index['provinces']]
    known_provinces = set(base_provinces) | {'台湾省'}
    pois = load_pois(cache)
    line_data = load_line_data(cache)
    print(f'loaded {len(pois)} national-rail station POIs, {len(line_data)} line metadata records', flush=True)
    transform = fit_transform(pois, base_stations)
    raw_types, key_types, key_names, api_by_key = name_lookup_maps(cache, line_data)
    site_index = build_site_index(cache, transform)
    print(f'spatial index samples: {site_index["count"]}', flush=True)

    # --- line metadata ---
    line_info = {}
    for eid, data in line_data.items():
        line_info[eid] = make_line_info(eid, data, key_types, api_by_key)
    # line ids only referenced by station connections
    for poi in pois:
        for connection in (poi.get('data') or {}).get('connection') or []:
            eid = connection.get('eid')
            if eid and eid not in line_info:
                line_info[eid] = name_fallback_line_info(eid, connection.get('linename') or '', key_types)
    line_colors = collections.defaultdict(collections.Counter)
    for poi in pois:
        for connection in (poi.get('data') or {}).get('connection') or []:
            if connection.get('eid') and connection.get('linecolor'):
                line_colors[connection['eid']][connection['linecolor']] += 1
    for eid, colors in line_colors.items():
        if eid in line_info:
            line_info[eid]['site_color'] = colors.most_common(1)[0][0]

    # --- line GeoJSON files ---
    source_counts = collections.Counter()
    class_counts = collections.Counter()
    feature_with_line_id = 0
    feature_total = 0
    out_geojson = out / 'geojson'
    out_geojson.mkdir(parents=True, exist_ok=True)
    province_sizes = {}
    name_cache = {}
    for entry in base_index['provinces']:
        formal_file = formal / entry['file'].split('/')[-1]
        if not formal_file.exists():
            continue
        collection = load_json(formal_file)
        for feature in collection.get('features', []):
            feature_total += 1
            props = feature.get('properties') or {}
            classification = classify_feature(props, feature.get('geometry') or {}, site_index, key_types, key_names, api_by_key, name_cache)
            feature['properties'] = {**props, **classification}
            source_counts[classification.get('cnrail_source', 'unknown')] += 1
            class_counts[classification.get('cnrail_class', 'other')] += 1
            if classification.get('cnrail_id'):
                feature_with_line_id += 1
        target_name = formal_file.name
        target = out_geojson / target_name
        write_json(target, collection)
        province_sizes[entry['adcode']] = target.stat().st_size
        print(f'  wrote {target_name}: {len(collection.get("features", []))} features', flush=True)

    # --- stations ---
    category_map, z15 = category_sources(cache)
    station_records = []
    pending_records = []
    station_ids = set()
    for poi in pois:
        data = poi.get('data') or {}
        geom = poi.get('poi', {}).get('geom') or {}
        raw_name = (poi.get('poi', {}).get('name') or data.get('name') or '').strip()
        category_info = category_map.get(poi['kid'])
        if category_info:
            type_code = category_info.get('type')
            icon = category_info.get('icon')
            category = category_from_tile(type_code, icon)
            site_type = type_code
            site_icon = icon
            site_level = category_info.get('level')
        else:
            type_code = icon = None
            category = 'signal_station' if poi.get('featureType') == '线路所' else None
            site_type = site_icon = site_level = None
        category = category or 'unknown'
        category_meta = STATION_CATEGORIES.get(category, STATION_CATEGORIES['unknown'])
        province, city, district, _tokens = parse_location_tokens(poi.get('poi', {}).get('location') or '', known_provinces)
        short = station_short_name(raw_name, category)
        record = {
            'id': poi['kid'],
            'telecode': str(data.get('tele_code') or ''),
            'name': short,
            'full_name': raw_name,
            'province': province,
            'city': city,
            'city_raw': city,
            'address': clean_location(poi.get('poi', {}).get('location') or '') or None,
            'location': poi.get('poi', {}).get('location'),
            'district': district,
            'category': category,
            'categoryLabel': category_meta['label'],
            'siteType': site_type,
            'siteIcon': site_icon,
            'siteLevel': site_level,
            'isPassenger': bool(data.get('trainservice')),
            'isStation': category_meta['kind'] == 'station',
            'source': 'cnrail',
        }
        operators = data.get('operators') or []
        if operators:
            record['operators'] = [item.get('name') for item in operators if item.get('name')]
            logos = [item.get('logo') for item in operators if item.get('logo')]
            if logos:
                record['operatorLogos'] = logos
            if record['operators']:
                record['operatingBureau'] = ' / '.join(record['operators'])
        for source_key, target_key in (('trainservice', 'trainservice'), ('layout', 'layout'), ('first_op', 'firstOp'), ('status', 'status')):
            value = data.get(source_key)
            if value:
                record[target_key] = value
        line_ids = []
        for connection in data.get('connection') or []:
            eid = connection.get('eid')
            if eid and eid not in line_ids:
                line_ids.append(eid)
        if line_ids:
            record['lineIds'] = line_ids
        if geom.get('type') == 'Point' and len(geom.get('coordinates') or []) >= 2:
            lon, lat = geom['coordinates'][:2]
            inverse = transform['wgs_from_site']
            x = inverse['x']
            y = inverse['y']
            record['longitude'] = round(x[0] * lon + x[1] * lat + x[2], 6)
            record['latitude'] = round(y[0] * lon + y[1] * lat + y[2], 6)
            station_records.append(record)
            station_ids.add(record['id'])
        else:
            pending_records.append({
                'id': record['id'], 'telecode': record['telecode'], 'name': record['name'],
                'category': category, 'categoryLabel': category_meta['label'],
                'province': province, 'city': city,
            })

    # facilities from the z15 imptpoi layer
    facilities = (z15 or {}).get('facilities') or []
    if facilities:
        core_points = np.array([(record['longitude'], record['latitude']) for record in station_records], dtype=float)
        core_tree = cKDTree(core_points) if len(core_points) else None
    else:
        core_tree = None
    facility_records = []
    for facility in facilities:
        name = (facility.get('name') or '').strip()
        icon = facility.get('icon') or ''
        category = {'railway_facility': 'facility', 'railway_depot': 'depot', 'railway_coach_yard': 'coach_yard'}.get(icon)
        if not name or not category:
            continue
        inverse = transform['wgs_from_site']
        x = inverse['x']; y = inverse['y']
        lon, lat = facility['lon'], facility['lat']
        longitude = round(x[0] * lon + x[1] * lat + x[2], 6)
        latitude = round(y[0] * lon + y[1] * lat + y[2], 6)
        fid = facility_id(name, icon, longitude, latitude)
        if fid in station_ids:
            continue
        province = city = district = ''
        if core_tree is not None:
            _distance, index = core_tree.query([longitude, latitude])
            nearest = station_records[index]
            province = nearest.get('province') or ''
            city = nearest.get('city') or ''
            district = nearest.get('district') or ''
        category_meta = STATION_CATEGORIES[category]
        record = {
            'id': fid,
            'telecode': '',
            'name': name,
            'full_name': name,
            'province': province,
            'city': city,
            'city_raw': city,
            'address': None,
            'location': None,
            'district': district,
            'category': category,
            'categoryLabel': category_meta['label'],
            'siteType': icon,
            'siteIcon': icon,
            'siteLevel': None,
            'isPassenger': False,
            'isStation': False,
            'source': 'cnrail',
            'province_inferred': True,
            'city_inferred': True,
            'longitude': longitude,
            'latitude': latitude,
        }
        facility_records.append(record)
        station_ids.add(fid)
    station_records.extend(facility_records)

    province_order = {name: index for index, name in enumerate(base_provinces)}
    station_records.sort(key=lambda record: (
        province_order.get(record.get('province'), 9999),
        record.get('province') or '',
        record.get('city') or '',
        record.get('name') or '',
        record.get('id') or '',
    ))
    pending_records.sort(key=lambda record: (record.get('province') or '', record.get('name') or '', record.get('id') or ''))

    # --- lines.json ---
    line_records = []
    for eid, info in line_info.items():
        lines = info.get('stations') or []
        terminals = info.get('terminals') or []
        line_records.append({
            'id': eid,
            'name': info.get('name'),
            'rail_type': info.get('rail_type'),
            'lines': info.get('lines'),
            'tracks': info.get('tracks'),
            'design_speed': info.get('design_speed'),
            'electrification': info.get('electrification'),
            'last_update': info.get('last_update'),
            'station_count': len(lines),
            'stations': lines,
            'terminals': terminals,
            'tile_types': info.get('tile_types') or {},
            'class': info.get('class'),
            'class_name': info.get('class_name'),
            'color': info.get('color'),
            'site_color': info.get('site_color'),
            'source': info.get('source'),
        })
    line_records.sort(key=lambda record: (record.get('name') or '', record.get('id') or ''))

    # --- station_connections.json ---
    connections = {}
    for poi in pois:
        data = poi.get('data') or {}
        raw = data.get('connection') or []
        if not raw:
            continue
        station_name = (poi.get('poi', {}).get('name') or data.get('name') or '').strip()
        items = []
        for connection in raw:
            eid = connection.get('eid')
            info = line_info.get(eid) or {}
            direction_items = {}
            for direction in ('prev', 'next'):
                normalized = []
                for item in connection.get(direction) or []:
                    adjacent = (item or {}).get('adj')
                    destination = (item or {}).get('dest')
                    normalized.append({
                        'adjacent': {'id': adjacent.get('kid'), 'name': adjacent.get('name')} if isinstance(adjacent, dict) else None,
                        'destination': {**({'id': destination.get('kid')} if isinstance(destination, dict) and destination.get('kid') else {}),
                                        **({'name': destination.get('name')} if isinstance(destination, dict) and destination.get('name') else {}),
                                        **({'status': destination.get('status')} if isinstance(destination, dict) and destination.get('status') else {})}
                        if isinstance(destination, dict) else None,
                    })
                direction_items[direction] = normalized
            stations = info.get('stations') or []
            previous_terminus = stations[0] if stations else None
            next_terminus = stations[-1] if stations else None
            items.append({
                'lineId': eid,
                'lineName': connection.get('linename'),
                'lineApiName': info.get('name'),
                'lineColor': connection.get('linecolor'),
                'lineRailType': info.get('rail_type'),
                'lineClass': info.get('class'),
                'tracks': info.get('tracks'),
                'prev': direction_items['prev'],
                'next': direction_items['next'],
                'previousTerminus': ({'id': previous_terminus.get('kid'), 'name': previous_terminus.get('name')} if isinstance(previous_terminus, dict) else None),
                'nextTerminus': ({'id': next_terminus.get('kid'), 'name': next_terminus.get('name')} if isinstance(next_terminus, dict) else None),
            })
        connections[poi['kid']] = {'id': poi['kid'], 'name': station_name, 'connections': items}

    # --- write data ---
    out.mkdir(parents=True, exist_ok=True)
    retrieved_at = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()
    site_summary = {
        'source': 'cnrail 2.0',
        'source_url': SITE_URL,
        'site_data_version': SITE_DATA_VERSION,
        'retrieved_at': retrieved_at,
        'coordinate_system': 'WGS84 (EPSG:4326)',
        'line_geometry': 'Existing per-province OSM geometry; cnrail classification attributes only',
        'coordinate_transform': transform,
        'line_classes': LINE_CLASSES,
        'station_categories': STATION_CATEGORIES,
        'notes': {
            'station_connections': 'Separate file; prev/next follow the cnrail line station order and are not up/down labels.',
            'lines': 'Line metadata, station order, mileage and termini from cnrail API.',
            'facilities': 'Facility POIs are collected from z15 map tiles around crawled stations; not guaranteed nationwide complete.',
        },
    }
    station_counts = collections.Counter(record.get('categoryLabel') for record in station_records)
    province_counts = collections.Counter(record.get('province') or '未知' for record in station_records)
    station_dataset = {
        'type': 'station_dataset',
        'metadata': {
            **site_summary,
            'station_count': len(station_records),
            'pending_count': len(pending_records),
            'category_counts': dict(station_counts),
            'province_counts': dict(province_counts),
            'facility_count': len(facility_records),
            'fields': {
                'id': 'cnrail station kid (facilities use a stable synthetic id)',
                'category': 'cnrail station/facility category key',
                'categoryLabel': 'Chinese category label from cnrail legend',
                'operators': 'cnrail operators names',
                'operatingBureau': 'operators joined with /',
                'telecode': 'cnrail tele_code',
                'province/city/district': 'parsed from cnrail location',
                'lineIds': 'cnrail line ids passing through the station',
                'connections': 'Full prev/next data lives in station_connections.json',
            },
        },
        'stations': station_records,
        'pending_stations': pending_records,
    }
    write_json(out / 'stations.json', station_dataset)
    write_json(out / 'lines.json', {
        'type': 'cnrail_line_dataset',
        'metadata': {**site_summary, 'line_count': len(line_records)},
        'lines': line_records,
    })
    write_json(out / 'station_connections.json', {
        'type': 'cnrail_station_connection_dataset',
        'metadata': {**site_summary, 'station_count': len(connections)},
        'stations': connections,
    })

    # --- provinces index ---
    index_entries = []
    for entry in base_index['provinces']:
        new_entry = dict(entry)
        new_entry['file'] = 'cnrail/geojson/' + entry['file'].split('/')[-1]
        if entry['adcode'] in province_sizes:
            new_entry['size_bytes'] = province_sizes[entry['adcode']]
        index_entries.append(new_entry)
    cnrail_index = {
        'type': 'province_index',
        'metadata': {
            **site_summary,
            'province_count': len(index_entries),
            'feature_total': feature_total,
            'feature_with_line_id': feature_with_line_id,
            'class_counts': dict(class_counts),
            'source_counts': dict(source_counts),
            'feature_schema': {
                'cnrail_id': 'cnrail line API id when matched',
                'cnrail_name': 'cnrail line name (API or tile)',
                'cnrail_class': 'hsr/fast/intercity/passenger/freight/other',
                'cnrail_tracks': '1/2 when known',
                'cnrail_tile_type': 'cnrail vector tile rail type (e.g. R2/HSR)',
                'cnrail_source': 'name/name+spatial/api/spatial/fallback',
                'cnrail_color': 'display color for the class',
            },
        },
        'provinces': index_entries,
    }
    write_json(out / 'provinces_index.json', cnrail_index)

    stats = {
        'retrieved_at': retrieved_at,
        'station_count': len(station_records),
        'pending_count': len(pending_records),
        'facility_count': len(facility_records),
        'category_counts': dict(station_counts),
        'unknown_count': station_counts.get('未分类', 0),
        'feature_total': feature_total,
        'feature_with_line_id': feature_with_line_id,
        'class_counts': dict(class_counts),
        'source_counts': dict(source_counts),
        'line_count': len(line_records),
    }
    write_readme(out / 'README.md', stats, transform, site_summary)
    print(f'done in {time.time() - started:.1f}s; stations={len(station_records)}, features={feature_total}', flush=True)
    return stats


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, default=DEFAULT_CACHE)
    parser.add_argument('--out', type=Path, default=DEFAULT_OUT)
    parser.add_argument('--formal', type=Path, default=DEFAULT_FORMAL)
    parser.add_argument('--base-stations', type=Path, default=ROOT / 'data/stations.json')
    parser.add_argument('--base-index', type=Path, default=ROOT / 'data/provinces_index.json')
    args = parser.parse_args()
    build_dataset(args.cache, args.out, args.formal, args.base_stations, args.base_index)


if __name__ == '__main__':
    main()
