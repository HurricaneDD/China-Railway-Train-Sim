#!/usr/bin/env python3
"""Build `2.0 (cnrail)` by incrementally adding missing cnrail line geometry.

The existing `data/cnrail/geojson` files remain the authoritative base: their
features, order, osm_id and segment IDs are copied verbatim into
`data/cnrail-full/geojson`, and new cnrail line features are appended at the
end of each province.  New geometry comes from the cnrail `rail` vector tiles
at z14 (the same OSM-derived display geometry used by the site), is affine
transformed with the station-calibrated cnrail transform, and is clipped to
the 34 Chinese province-level polygons (including Taiwan).

Only names present in cnrail z10 tiles but absent from the existing OSM names
are considered.  A per-base geometric coverage check against existing OSM
sampled points skips route aliases (e.g. a through-route name whose geometry
is already present under section names) and trims near-existing pieces of
partially missing lines.  The generated data is intentionally incremental:
original segments are never removed or moved.

Usage:
    PYTHONPATH=data/cnrail/cache/pylibs python3 data/scripts/build_cnrail_full_dataset.py
Requires: mapbox-vector-tile, numpy, scipy, shapely and the cnrail z14 cache
from crawl_cnrail.py.  The final generated files are committed; the browser
does not need Python.
"""
from __future__ import annotations

import argparse
import collections
import glob
import hashlib
import json
import math
import os
import sys
import time
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree
import mapbox_vector_tile
from shapely import make_valid
from shapely.geometry import LineString, MultiLineString, GeometryCollection, shape
from shapely.ops import unary_union

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cnrail_common import (  # noqa: E402
    LINE_CLASSES, SITE_DATA_VERSION, SITE_URL, class_from_type, name_keys,
    parse_track_count, tracks_from_type, normalize_name,
)

ROOT = Path(__file__).resolve().parents[2]
EARTH_RADIUS = 6_371_000.0
SAMPLE_M = 100.0
COVERAGE_M = 250.0
BASE_SKIP_COVERAGE = 0.80
FULL_ADD_COVERAGE = 0.30
PARTIAL_FEATURE_COVERAGE = 0.50


def haversine(a, b):
    lon1, lat1 = a; lon2, lat2 = b
    p = math.pi / 180
    h = math.sin((lat2 - lat1) * p / 2) ** 2 + math.cos(lat1 * p) * math.cos(lat2 * p) * math.sin((lon2 - lon1) * p / 2) ** 2
    return 2 * EARTH_RADIUS * math.asin(min(1.0, math.sqrt(h)))


def sample_line(points, step=SAMPLE_M):
    out = []
    for i in range(len(points) - 1):
        a = points[i][:2]; b = points[i + 1][:2]
        d = haversine(a, b)
        n = max(1, int(math.ceil(d / step)))
        for k in range(n):
            t = k / n
            out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    if points:
        out.append((points[-1][0], points[-1][1]))
    return out


def sample_feature_geometry(geometry, step=SAMPLE_M):
    gtype = geometry.get('type')
    coords = geometry.get('coordinates') or []
    lines = [coords] if gtype == 'LineString' else coords if gtype == 'MultiLineString' else []
    out = []
    for line in lines:
        if len(line) >= 2:
            out.extend(sample_line(line, step))
    return out


def unit_vectors(points):
    lat = np.radians(points[:, 1])
    lon = np.radians(points[:, 0])
    cl = np.cos(lat)
    return np.column_stack([cl * np.cos(lon), cl * np.sin(lon), np.sin(lat)])


def build_existing_tree(base_dir: Path):
    points = []
    for path in sorted((base_dir / 'geojson').glob('*.geojson')):
        data = json.load(open(path, encoding='utf-8'))
        for feature in data.get('features', []):
            geometry = feature.get('geometry') or {}
            gtype = geometry.get('type')
            coords = geometry.get('coordinates') or []
            lines = [coords] if gtype == 'LineString' else coords if gtype == 'MultiLineString' else []
            for line in lines:
                if len(line) >= 2:
                    points.extend(sample_line(line))
    arr = np.asarray(points, dtype=np.float32)
    tree = cKDTree(unit_vectors(arr))
    return tree, len(arr)


def load_boundaries(path: Path):
    data = json.load(open(path, encoding='utf-8'))
    provinces = []
    for feature in data.get('features', []):
        props = feature.get('properties') or {}
        adcode = props.get('adcode')
        name = props.get('name')
        if not isinstance(adcode, (int, str)) or not name:
            continue
        adcode = str(adcode)
        if not adcode.isdigit() or len(adcode) != 6:
            continue
        geom = make_valid(shape(feature.get('geometry')))
        provinces.append({'adcode': adcode, 'province': name, 'geom': geom, 'bounds': geom.bounds})
    return provinces


def geom_lines(geom):
    if geom.is_empty:
        return []
    if isinstance(geom, LineString):
        return [geom]
    if isinstance(geom, MultiLineString):
        return list(geom.geoms)
    if isinstance(geom, GeometryCollection):
        out = []
        for part in geom.geoms:
            out.extend(geom_lines(part))
        return out
    return []


def geometry_to_latlon_parts(geometry):
    parts = []
    for line in geom_lines(geometry):
        coords = [[float(x), float(y)] for x, y in line.coords]
        if len(coords) >= 2 and line.length > 0:
            parts.append(coords)
    return parts


def build_targets(base_dir: Path, z10_types: dict):
    existing_names = set()
    for path in (base_dir / 'geojson').glob('*.geojson'):
        data = json.load(open(path, encoding='utf-8'))
        for feature in data.get('features', []):
            name = (feature.get('properties') or {}).get('name')
            if isinstance(name, str) and name:
                existing_names.add(name)
    existing_keys = set()
    for name in existing_names:
        existing_keys.update(name_keys(name))
    missing = [name for name in z10_types.get('names', {}) if not (name_keys(name) & existing_keys)]
    missing_set = set(missing)
    target_bases = set()
    skipped_structures = []
    for name in missing:
        base = name.split()[0]
        if base != name and base not in missing_set:
            skipped_structures.append(name)
        else:
            target_bases.add(base)
    return target_bases, missing, skipped_structures


def tile_coords(tile, px, py, extent, transform):
    x, y = tile
    n = 2 ** 14
    lon = (x + px / extent) / n * 360 - 180
    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + 1 - py / extent) / n))))
    return (transform['x'][0] * lon + transform['x'][1] * lat + transform['x'][2],
            transform['y'][0] * lon + transform['y'][1] * lat + transform['y'][2])


def api_line_maps(lines):
    api_by_key = collections.defaultdict(list)
    for line in lines:
        for key in name_keys(line.get('name')):
            api_by_key[key].append(line)
    return api_by_key


def choose_api_line(base, api_by_key):
    candidates = []
    seen = set()
    for key in name_keys(base):
        for line in api_by_key.get(key, []):
            line_id = line.get('id')
            if line_id not in seen:
                seen.add(line_id)
                candidates.append(line)
    # Prefer an exact canonical base-name match where it is unique.
    exact = [line for line in candidates if normalize_name(line.get('name')) == normalize_name(base)]
    if len(exact) == 1:
        return exact[0]
    if len(candidates) == 1:
        return candidates[0]
    return None


def z10_type_counts_by_base(z10_types, target_bases):
    counts = collections.defaultdict(collections.Counter)
    for name, type_counts in z10_types.get('names', {}).items():
        base = name.split()[0]
        if base in target_bases:
            counts[base].update(type_counts)
    return counts


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--base', type=Path, default=ROOT / 'data/cnrail')
    parser.add_argument('--out', type=Path, default=ROOT / 'data/cnrail-full')
    parser.add_argument('--boundaries', type=Path, default=ROOT / 'data/scripts/china_province_full.geojson')
    parser.add_argument('--z14-cache', type=Path, default=ROOT / 'data/cnrail/cache/tiles/14')
    parser.add_argument('--z10-types', type=Path, default=ROOT / 'data/cnrail/cache/rail_types_z10.json')
    parser.add_argument('--lines', type=Path, default=ROOT / 'data/cnrail/lines.json')
    args = parser.parse_args()
    started = time.time()
    base_dir: Path = args.base
    out_dir: Path = args.out
    meta = json.load(open(base_dir / 'provinces_index.json', encoding='utf-8'))
    transform = meta['metadata']['coordinate_transform']['wgs_from_site']
    base_lines = meta['provinces']
    base_index = {entry['adcode']: entry for entry in base_lines}
    z10_types = json.load(open(args.z10_types, encoding='utf-8'))
    target_bases, missing_names, skipped_structures = build_targets(base_dir, z10_types)
    print(f'target bases {len(target_bases)} (missing names {len(missing_names)}, skipped structures {len(skipped_structures)})', flush=True)
    z10_counts = z10_type_counts_by_base(z10_types, target_bases)
    api_lines = json.load(open(args.lines, encoding='utf-8')).get('lines', [])
    api_by_key = api_line_maps(api_lines)
    # The original z10 tile inventory excludes Taiwan; add every cnrail API line
    # that has Taiwan stations so the incremental data can include Taiwan too.
    station_provinces = {}
    for station in json.load(open(base_dir / 'stations.json', encoding='utf-8')).get('stations', []):
        if station.get('id'):
            station_provinces[station['id']] = station.get('province')
    taiwan_bases = {
        line['name'].split()[0]
        for line in api_lines
        if any(station_provinces.get(item.get('kid')) == '台湾省' for item in line.get('stations', []))
    }
    # cnrail's z14/z15 tile source for Taiwan contains only water features
    # (no rail layer), so the 14 Taiwan API lines cannot contribute geometry.
    # Keep them in the manifest for traceability, but do not add them to the
    # target set.
    print(f'taiwan API lines without rail tile geometry (recorded, not added): {len(taiwan_bases)}', flush=True)
    provinces = load_boundaries(args.boundaries)
    print(f'provinces {len(provinces)}', flush=True)
    print('building existing geometry index...', flush=True)
    tree, existing_points = build_existing_tree(base_dir)
    print(f'existing sample points {existing_points}', flush=True)

    # Scan z14 cache once: collect only features whose base line is in the
    # target set, and measure how much of each feature is already covered by
    # existing OSM geometry.
    features = []
    base_within = collections.Counter()
    base_total = collections.Counter()
    scanned = 0
    for path in sorted(glob.glob(str(args.z14_cache / '*/*.pbf'))):
        raw = open(path, 'rb').read()
        if not raw:
            continue
        try:
            decoded = mapbox_vector_tile.decode(raw)
        except Exception:
            continue
        layer = decoded.get('rail')
        if not layer:
            continue
        parts = path.split(os.sep)
        try:
            x = int(parts[-2]); y = int(parts[-1].removesuffix('.pbf'))
        except ValueError:
            continue
        extent = layer.get('extent', 1024)
        for feature in layer.get('features', []):
            props = feature.get('properties') or {}
            name = props.get('name:zh') or props.get('name') or ''
            if not name:
                continue
            base = name.split()[0]
            if base not in target_bases:
                continue
            geometry = feature.get('geometry') or {}
            coords = geometry.get('coordinates') or []
            if geometry.get('type') == 'LineString':
                lines = [coords]
            elif geometry.get('type') == 'MultiLineString':
                lines = coords
            else:
                continue
            wgs_lines = []
            samples = []
            for line in lines:
                if len(line) < 2:
                    continue
                converted = [tile_coords((x, y), px, py, extent, transform) for px, py in line]
                if len(converted) < 2:
                    continue
                wgs_lines.append(converted)
                samples.extend(sample_line(converted))
            if not samples:
                continue
            arr = unit_vectors(np.asarray(samples))
            distances, _ = tree.query(arr, k=1)
            within = int((distances * EARTH_RADIUS <= COVERAGE_M).sum())
            coverage = within / len(samples)
            features.append({
                'base': base,
                'name': name,
                'lines': wgs_lines,
                'coverage': coverage,
                'samples': len(samples),
            })
            base_within[base] += within
            base_total[base] += len(samples)
        scanned += 1
        if scanned % 500 == 0:
            print(f'z14 tiles {scanned} features {len(features)}', flush=True)
    print(f'z14 scanned {scanned}; target features {len(features)}', flush=True)

    coverage_by_base = {base: base_within[base] / base_total[base] for base in base_total}
    selected = {}
    skipped = []
    for base in sorted(target_bases):
        if base not in base_total:
            continue
        cov = coverage_by_base[base]
        if cov >= BASE_SKIP_COVERAGE:
            skipped.append(base)
            continue
        if cov < FULL_ADD_COVERAGE:
            chosen = [f for f in features if f['base'] == base]
        else:
            chosen = [f for f in features if f['base'] == base and f['coverage'] < PARTIAL_FEATURE_COVERAGE]
        if chosen:
            selected[base] = chosen
    print(f'selected bases {len(selected)}, skipped high-coverage {len(skipped)}', flush=True)

    # Union all selected site pieces per base, then clip to each province.
    added_lines = collections.defaultdict(lambda: collections.defaultdict(list))
    added_lengths = collections.Counter()
    for base in sorted(selected):
        line_parts = []
        for feature in selected[base]:
            for coords in feature['lines']:
                if len(coords) >= 2:
                    line_parts.append(LineString(coords))
        if not line_parts:
            continue
        merged = make_valid(unary_union(line_parts))
        for province in provinces:
            if not province['bounds'] or merged.is_empty:
                continue
            if not merged.intersects(province['geom']):
                continue
            clipped = merged.intersection(province['geom'])
            parts = geometry_to_latlon_parts(clipped)
            if not parts:
                continue
            added_lines[province['province']][base].extend(parts)
            for part in parts:
                added_lengths[base] += haversine(part[0], part[-1]) if len(part) == 2 else sum(haversine(part[i], part[i+1]) for i in range(len(part)-1))
    print(f'added provinces {len(added_lines)}; added bases {len(added_lengths)}', flush=True)

    # Build line properties from API metadata + z10 tile type fallback.
    property_cache = {}
    def base_properties(base):
        if base in property_cache:
            return property_cache[base]
        api = choose_api_line(base, api_by_key)
        counts = z10_counts.get(base, collections.Counter())
        tile_type = counts.most_common(1)[0][0] if counts else None
        if api:
            class_id = api.get('class') if api.get('class') in LINE_CLASSES else None
            tracks = api.get('tracks') if api.get('tracks') in (1, 2) else parse_track_count(api.get('lines'))
            rail_type = api.get('rail_type')
        else:
            class_id = None; tracks = None; rail_type = None
        if not class_id:
            if api:
                # When class is missing, derive it from the API rail type.
                from cnrail_common import class_from_railtype
                class_id = class_from_railtype(rail_type, base)
            else:
                class_id = class_from_type(tile_type) if tile_type else 'other'
        if rail_type in ('LINK', '铁路渡轮'):
            class_id = 'other'
        elif class_id in ('hsr', 'fast', 'passenger') and '城际' in base:
            class_id = 'intercity'
        if class_id not in LINE_CLASSES:
            class_id = 'other'
        if tracks not in (1, 2):
            tracks = tracks_from_type(tile_type)
        props = {
            'cnrail_class': class_id,
            'cnrail_color': LINE_CLASSES[class_id]['color'],
            'cnrail_name': base,
            'cnrail_tracks': tracks,
            'cnrail_source': 'incremental',
            'cnrail_tile_type': tile_type,
        }
        if api:
            props['cnrail_id'] = api.get('id')
            if api.get('rail_type'): props['cnrail_railtype'] = api.get('rail_type')
            if api.get('design_speed') is not None: props['cnrail_design_speed'] = api.get('design_speed')
            if api.get('electrification'): props['cnrail_electrification'] = api.get('electrification')
        if props['cnrail_tracks'] not in (1, 2): props.pop('cnrail_tracks')
        if not props['cnrail_tile_type']: props.pop('cnrail_tile_type')
        property_cache[base] = props
        return props

    # Append features at the end of each province file.  Existing feature
    # order is preserved so existing segment IDs (adcode:featureIndex:part)
    # remain valid.
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / 'geojson').mkdir(parents=True, exist_ok=True)
    province_entries = []
    total_new_features = 0
    total_new_parts = 0
    for index, base_entry in enumerate(base_lines):
        adcode = base_entry['adcode']; name = base_entry['province']
        base_path = ROOT / 'data' / base_entry['file']
        data = json.load(open(base_path, encoding='utf-8'))
        original_count = len(data.get('features', []))
        for base in sorted(added_lines.get(name, {})):
            parts = added_lines[name][base]
            if not parts:
                continue
            props = {
                'name': base,
                'province': name,
                'osm_id': 'cnrail-inc-' + hashlib.md5(f'{base}|{adcode}'.encode('utf-8')).hexdigest()[:16],
                'code': 6101,
                'fclass': 'rail',
                'layer': 0,
                'bridge': 'F',
                'tunnel': 'F',
                **base_properties(base),
            }
            data['features'].append({
                'type': 'Feature',
                'properties': props,
                'geometry': {'type': 'MultiLineString', 'coordinates': parts},
            })
            total_new_features += 1
            total_new_parts += len(parts)
        out_path = out_dir / 'geojson' / Path(base_entry['file']).name
        with open(out_path, 'w', encoding='utf-8') as handle:
            json.dump(data, handle, ensure_ascii=False, separators=(',', ':'))
        point_count = 0
        for feature in data.get('features', []):
            coords = (feature.get('geometry') or {}).get('coordinates') or []
            for part in coords:
                point_count += len(part)
        entry = {k: v for k, v in base_entry.items() if k not in ('file', 'feature_count', 'point_count', 'size_bytes')}
        entry.update({
            'file': f'cnrail-full/geojson/{out_path.name}',
            'feature_count': len(data['features']),
            'point_count': point_count,
            'size_bytes': out_path.stat().st_size,
        })
        province_entries.append(entry)
        print(f'{name}: +{len(data["features"])-original_count} features, {len(data["features"])} total', flush=True)

    # Taiwan is not in the original 33-province base.  Add it from the same
    # clipped new geometry; its base cnrail data has no line features.
    taiwan_boundary = next((p for p in provinces if p['adcode'] == '710000'), None)
    if taiwan_boundary and added_lines.get('台湾省'):
        parts_by_base = added_lines['台湾省']
        features = []
        for base in sorted(parts_by_base):
            parts = parts_by_base[base]
            if not parts: continue
            props = {
                'name': base, 'province': '台湾省',
                'osm_id': 'cnrail-inc-' + hashlib.md5(f'{base}|710000'.encode('utf-8')).hexdigest()[:16],
                'code': 6101, 'fclass': 'rail', 'layer': 0, 'bridge': 'F', 'tunnel': 'F',
                **base_properties(base),
            }
            features.append({'type': 'Feature', 'properties': props, 'geometry': {'type': 'MultiLineString', 'coordinates': parts}})
            total_new_features += 1
            total_new_parts += len(parts)
        out_path = out_dir / 'geojson' / '710000-台湾省.geojson'
        with open(out_path, 'w', encoding='utf-8') as handle:
            json.dump({'type': 'FeatureCollection', 'features': features}, handle, ensure_ascii=False, separators=(',', ':'))
        province_entries.append({
            'adcode': '710000', 'province': '台湾省', 'short_name': '台湾', 'type': '省',
            'file': 'cnrail-full/geojson/710000-台湾省.geojson',
            'feature_count': len(features), 'point_count': sum(len(p) for fs in features for p in (fs['geometry']['coordinates'] or [])),
            'size_bytes': out_path.stat().st_size,
        })
        print(f'台湾省: +{len(features)} features', flush=True)

    # Copy shared line metadata/connections so the version is self-contained.
    for filename in ('lines.json', 'station_connections.json'):
        src = base_dir / filename
        if src.exists():
            (out_dir / filename).write_bytes(src.read_bytes())

    # Index.
    metadata = {
        'source': 'cnrail 2.0',
        'source_url': SITE_URL,
        'site_data_version': SITE_DATA_VERSION,
        'retrieved_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
        'base': 'data/cnrail (2.0 仅车站设施)',
        'geometry': 'Existing cnrail per-province OSM geometry plus incremental cnrail z14 line features appended at the end of each province file',
        'method': 'Missing cnrail line names from z10 tiles vs existing names; z14 geometry along target lines; existing-OSM coverage 250 m; base coverage < 0.80; base < 0.30 add all features, 0.30-0.80 add features with own coverage < 0.50; province clipping with China-GeoData boundaries',
        'province_count': len(province_entries),
        'new_feature_count': total_new_features,
        'new_part_count': total_new_parts,
        'selected_base_count': len(selected),
        'added_base_count': len(added_lengths),
        'skipped_high_coverage_base_count': len(skipped),
        'missing_name_count': len(missing_names),
        'skipped_structure_name_count': len(skipped_structures),
        'taiwan_api_base_names': sorted(taiwan_bases),
        'taiwan_api_geometry_available': False,
        'coordinate_transform': meta['metadata'].get('coordinate_transform'),
        'base_generated_at': meta['metadata'].get('retrieved_at'),
        'notes': {
            'station_dataset': 'data/cnrail/stations.json (shared; both 2.0 types use cnrail stations)',
            'line_metadata': 'lines.json and station_connections.json copied from data/cnrail',
            'original_feature_order': 'preserved; new features appended',
            'station_connections': 'not loaded at startup',
        },
    }
    with open(out_dir / 'provinces_index.json', 'w', encoding='utf-8') as handle:
        json.dump({'type': 'province_index', 'metadata': metadata, 'provinces': province_entries}, handle, ensure_ascii=False, separators=(',', ':'))

    manifest = {
        'taiwan_api_geometry_available': False,
        'site_data_version': SITE_DATA_VERSION,
        'target_base_names': sorted(target_bases),
        'missing_name_count': len(missing_names),
        'skipped_structure_name_count': len(skipped_structures),
        'taiwan_api_base_names': sorted(taiwan_bases),
        'missing_names': sorted(missing_names),
        'skipped_structure_names': sorted(skipped_structures),
        'selected_base_names': sorted(selected),
        'added_base_names': sorted(added_lengths),
        'skipped_high_coverage_base_names': sorted(skipped),
        'base_coverage': {k: coverage_by_base[k] for k in sorted(coverage_by_base)},
        'added_feature_count': total_new_features,
        'added_part_count': total_new_parts,
        'added_length_m': {k: round(added_lengths[k]) for k in sorted(added_lengths)},
        'province_count': len(province_entries),
        'z14_tiles_scanned': scanned,
    }
    with open(out_dir / 'incremental_manifest.json', 'w', encoding='utf-8') as handle:
        json.dump(manifest, handle, ensure_ascii=False, indent=1)

    write_readme(out_dir, manifest, metadata, base_lines)
    print(f'done in {time.time()-started:.1f}s; new features {total_new_features}; selected bases {len(selected)}', flush=True)


def write_readme(out_dir: Path, manifest, metadata, base_lines):
    lines = [
        '# 2.0 (cnrail) 增量线路数据',
        '',
        f'- 站点与线路分类来自 [中国铁路地图 cnrail]({SITE_URL})（数据版本 `{SITE_DATA_VERSION}`，内容按 CC BY-SA 4.0 提供）。',
        '- 线路几何来自 cnrail `rail` 矢量瓦片（站点校准仿射转换到 WGS84），原始 OSM 区段保持不变；新增区段按省追加到原有分省文件末尾。',
        '- 中国省界裁剪使用 [China-GeoData](https://github.com/Supeset/China-GeoData) 的 `china_province_full.geojson`（MIT，© 2025 圈集）。',
        '',
        '## 与 “2.0 仅车站设施” 的关系',
        '',
        '- 基础线路、车站、线路元数据和连接资料来自 `data/cnrail/`；本目录的 `geojson` 复制现有几何并在末尾追加 cnrail 缺失线路。',
        '- 车站/设施数据集共享 `data/cnrail/stations.json`；`lines.json` 与 `station_connections.json` 从 `data/cnrail/` 复制，保持自包含。',
        '- 现有要素的顺序、`osm_id`、派生区段 ID 和原有属性全部保留；只新增区段。',
        '',
        '## 增量方法',
        '',
        f'- 以 cnrail z10 瓦片线路名对比原正式分省 OSM 线路名，得到 {manifest["missing_name_count"]} 个名称缺口；剔除仅作为隧道/桥梁分段且基础线路名已存在的 {manifest["skipped_structure_name_count"]} 个名称，得到 {len(manifest["target_base_names"])} 个目标基础线路名。cnrail 另有 {len(manifest.get("taiwan_api_base_names", []))} 条含台湾省车站的 API 线路，但其当前数据版本的 z14/z15 瓦片只有 `water` 图层、没有 `rail` 图层，无法提取线路几何，因此本数据版本仍为 33 省，不含台湾线路。',
        f'- 沿这些目标线路的 z10 几何抓取 z14 `rail` 瓦片（{manifest["z14_tiles_scanned"]} 个缓存文件），按 250 m 邻域统计每个基础线路与既有 OSM 的重合覆盖率。',
        f'- 覆盖率 ≥ {BASE_SKIP_COVERAGE:.2f} 的线路视为既有几何已有、仅名称/分段不同，不重复添加；覆盖率 < {FULL_ADD_COVERAGE:.2f} 的线路整条加入；介于两者之间的线路只加入自身覆盖率 < {PARTIAL_FEATURE_COVERAGE:.2f} 的 z14 分段。',
        '- 新几何按基础线路名合并，裁剪到 34 个省级行政区（当前台湾无 rail 图层，实际输出 33 省），每个基础线路/省写成一个 `MultiLineString` 要素，追加在原有要素之后。',
        '- 线路分类/轨道数优先取 `lines.json` 的 API 记录；没有唯一 API 匹配时按 cnrail z10 瓦片类型归类。`cnrail_source` 为 `incremental`。',
        '',
        '## 结果',
        '',
        f'- 省级文件：{metadata["province_count"]} 个（与基础一致；台湾线路无法从 rail 瓦片取得，不含台湾省文件）。',
        f'- 新增要素：{manifest["added_feature_count"]} 个，{manifest["added_part_count"]} 个线段；新增覆盖基础线路 {len(manifest["added_base_names"])} 条（按覆盖率选中 {len(manifest["selected_base_names"])} 条，部分在裁剪后无有效几何）。',
        f'- 因既有几何覆盖率 ≥ {BASE_SKIP_COVERAGE:.2f} 而跳过不重复添加的基础线路：{len(manifest["skipped_high_coverage_base_names"])} 条。',
        '- 新增要素的属性：`name`、`province`、`osm_id`（`cnrail-inc-...`）、`code=6101`、`fclass=rail`、`layer=0`、`cnrail_class`、`cnrail_tracks`、`cnrail_name`、`cnrail_source`、`cnrail_color`；有唯一 API 匹配时附加 `cnrail_id`、`cnrail_railtype`、`cnrail_design_speed`、`cnrail_electrification`。',
        '',
        '## 已知边界',
        '',
        '- 只补充 cnrail 有名称且原正式数据中缺少的线路；对已由其他名称/分段表示的线路只做覆盖率判断，不重命名、不对已有几何重复添加。',
        '- z14 瓦片按目标线路的 z10 几何选路，可能遗漏 z14 简化与原 z10 线段偏差处的极短区间；未导入未命名站线/场线。',
        '- 新线路拓扑只依赖几何端点；与既有线路的联络接入未额外生成，驾驶时可通过省域地图直接选线出发。',
        '- `cnrail_id` 等 API 关联仅在基础线路名唯一匹配时写入；多分段线路可能只保留分类。\n- 台湾省在 cnrail 车站/线路 API 中存在 253 站和 14 条 API 线路，但在当前瓦片源中 z14/z15 只有 `water` 图层；本增量数据不包含台湾线路，地图上仍按无线路索引处理。',
    ]
    with open(out_dir / 'README.md', 'w', encoding='utf-8') as handle:
        handle.write('\n'.join(lines) + '\n')


if __name__ == '__main__':
    main()
