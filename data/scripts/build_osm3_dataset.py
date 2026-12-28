#!/usr/bin/env python3
"""Build the 3.0 line dataset from a full OSM China extract.

3.0 is a whole-replacement geometry source: all active OSM railway ways are
imported, clipped into 33 provinces, and assigned new segment IDs.  cnrail
classification is inherited from the patched 2.0 data by OSM way id (and by
line name for newly mapped ways), with cnrail API / z10 names as fallback.
Still-missing 2.0 cnrail incremental line features are appended when the new
OSM base does not cover them.
"""
from __future__ import annotations

import argparse, array, collections, json, math, os, sys, tempfile, time
from pathlib import Path

import numpy as np
import osmium
from shapely import make_valid
from shapely.geometry import shape, LineString, MultiLineString, GeometryCollection
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'data/scripts'))
from cnrail_common import (  # noqa: E402
    LINE_CLASSES, class_from_type, class_from_railtype, name_keys,
    parse_track_count, tracks_from_type,
)

ACTIVE = {
    'rail': ('rail', 6101),
    'light_rail': ('light_rail', 6102),
    'subway': ('subway', 6103),
    'tram': ('tram', 6104),
    'monorail': ('monorail', 6105),
    'miniature': ('miniature_railway', 6106),
    'narrow_gauge': ('narrow_gauge', 6107),
    'funicular': ('funicular', 6108),
}
CN_FIELDS = (
    'cnrail_class', 'cnrail_tracks', 'cnrail_id', 'cnrail_name', 'cnrail_source',
    'cnrail_tile_type', 'cnrail_color', 'cnrail_railtype', 'cnrail_design_speed',
    'cnrail_electrification',
)
R = 6371000.0


def haversine(a, b):
    lon1, lat1 = a; lon2, lat2 = b
    p = math.pi / 180
    h = math.sin((lat2 - lat1) * p / 2) ** 2 + math.cos(lat1 * p) * math.cos(lat2 * p) * math.sin((lon2 - lon1) * p / 2) ** 2
    return 2 * R * math.asin(min(1.0, math.sqrt(h)))


def sample_points(points, step=100.0):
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


def geometry_sample_points(geometry):
    if not geometry:
        return []
    gtype = geometry.get('type')
    coords = geometry.get('coordinates') or []
    lines = [coords] if gtype == 'LineString' else coords if gtype == 'MultiLineString' else []
    out = []
    for line in lines:
        if len(line) >= 2:
            out.extend(sample_points(line))
    return out


def extract_line_parts(geom):
    if geom.is_empty:
        return []
    if isinstance(geom, LineString):
        return [geom]
    if isinstance(geom, MultiLineString):
        return list(geom.geoms)
    if isinstance(geom, GeometryCollection):
        out = []
        for part in geom.geoms:
            out.extend(extract_line_parts(part))
        return out
    return []


def convert_parts(geom):
    parts = []
    for line in extract_line_parts(geom):
        coords = [[float(x), float(y)] for x, y in line.coords]
        if len(coords) >= 2 and line.length > 0:
            parts.append(coords)
    return parts


def parse_layer(tag):
    try:
        return int(str(tag))
    except (TypeError, ValueError):
        return 0


def flag(tag):
    return 'T' if tag is not None and str(tag).lower() not in ('no', 'false', '0', '') else 'F'


def attrs_to_dict(attrs, source_override=None):
    if not attrs:
        return {}
    d = {}
    for field, value in zip(CN_FIELDS, attrs):
        if value is not None:
            d[field] = value
    if source_override and d.get('cnrail_class'):
        d['cnrail_source'] = source_override
    return d


def load_old_data(full_dir: Path):
    id_attrs = {}
    name_counters = collections.defaultdict(collections.Counter)
    residual = []
    conflicts = 0
    for path in sorted((full_dir / 'geojson').glob('*.geojson')):
        data = json.load(open(path, encoding='utf-8'))
        for feature in data.get('features', []):
            props = feature.get('properties') or {}
            attrs = tuple(props.get(f) for f in CN_FIELDS)
            if not props.get('cnrail_class'):
                continue
            oid = str(props.get('osm_id'))
            if oid.startswith('cnrail-inc-'):
                residual.append(feature)
                if props.get('name'):
                    name_counters[props['name']][attrs] += 1
                continue
            key = (oid, int(props.get('layer') or 0))
            prev = id_attrs.get(key)
            if prev is None:
                id_attrs[key] = attrs
            elif prev != attrs:
                conflicts += 1
            if props.get('name'):
                name_counters[props['name']][attrs] += 1
    name_attrs = {name: counter.most_common(1)[0][0] for name, counter in name_counters.items()}
    print(f'old classification: {len(id_attrs)} (osmid,layer) keys, {len(name_attrs)} names, '
          f'{len(residual)} incremental features, conflicts {conflicts}', flush=True)
    return id_attrs, name_attrs, residual


def load_fallback_data(lines_path: Path, z10_path: Path):
    lines = json.load(open(lines_path, encoding='utf-8')).get('lines', [])
    api_by_key = collections.defaultdict(list)
    for line in lines:
        for key in name_keys(line.get('name')):
            api_by_key[key].append(line)
    types_by_name = {}
    z10 = json.load(open(z10_path, encoding='utf-8'))
    for name, counts in (z10.get('names') or {}).items():
        types_by_name[name] = collections.Counter(counts)
    key_types = collections.defaultdict(collections.Counter)
    key_names = collections.defaultdict(collections.Counter)
    for name, counts in types_by_name.items():
        keys = name_keys(name)
        for key in keys:
            key_types[key].update(counts)
            key_names[key][name] += sum(counts.values())
    return api_by_key, key_types, key_names


def choose_api(keys, api_by_key):
    candidates = []
    seen = set()
    for key in keys:
        for line in api_by_key.get(key, []):
            if line.get('id') in seen:
                continue
            seen.add(line.get('id'))
            candidates.append(line)
    if len(candidates) == 1:
        return candidates[0]
    return None


def dominant(counter):
    return max(counter.items(), key=lambda item: (item[1], item[0]))[0] if counter else None


def classify_new(name, fclass, way_tags, api_by_key, key_types, key_names):
    keys = name_keys(name) if name else set()
    # API is the most authoritative when a unique cnrail line matches.
    api = choose_api(keys, api_by_key) if keys else None
    if api:
        class_id = api.get('class')
        if class_id not in LINE_CLASSES:
            class_id = class_from_railtype(api.get('rail_type'), api.get('name') or name)
        tracks = api.get('tracks') if api.get('tracks') in (1, 2) else parse_track_count(api.get('lines'))
        if '城际' in (api.get('name') or name or '') and class_id in ('hsr', 'fast', 'passenger'):
            class_id = 'intercity'
        d = {
            'cnrail_class': class_id,
            'cnrail_color': LINE_CLASSES[class_id]['color'],
            'cnrail_source': 'api',
            'cnrail_name': api.get('name') or name,
        }
        if api.get('id'):
            d['cnrail_id'] = api['id']
        if tracks in (1, 2):
            d['cnrail_tracks'] = tracks
        if api.get('rail_type'):
            d['cnrail_railtype'] = api['rail_type']
        if api.get('design_speed') is not None:
            d['cnrail_design_speed'] = api['design_speed']
        if api.get('electrification'):
            d['cnrail_electrification'] = api['electrification']
        return d

    type_counter = collections.Counter()
    for key in keys:
        type_counter.update(key_types.get(key, {}))
    tile_type = dominant(type_counter)
    if tile_type:
        class_id = class_from_type(tile_type)
        if class_id in ('hsr', 'fast', 'passenger') and ('城际' in (name or '')):
            class_id = 'intercity'
        d = {
            'cnrail_class': class_id,
            'cnrail_color': LINE_CLASSES[class_id]['color'],
            'cnrail_source': 'name',
            'cnrail_tile_type': tile_type,
        }
        if name:
            d['cnrail_name'] = name
        tracks = tracks_from_type(tile_type)
        if tracks in (1, 2):
            d['cnrail_tracks'] = tracks
        return d

    # New lines not present in cnrail's current classification data: make a
    # conservative class based on the OSM way type and name.
    if fclass == 'rail':
        lowered = name or ''
        if '城际' in lowered:
            class_id = 'intercity'
        elif any(token in lowered for token in ('高速', '高铁', '客专')):
            class_id = 'hsr'
        elif any(token in lowered for token in ('快铁', '快速')):
            class_id = 'fast'
        elif any(token in lowered for token in ('专用', '联络', '疏解', '支线', '走行')):
            class_id = 'other'
        else:
            class_id = 'other'
    else:
        class_id = 'other'
    d = {
        'cnrail_class': class_id,
        'cnrail_color': LINE_CLASSES[class_id]['color'],
        'cnrail_source': 'fallback',
    }
    if name:
        d['cnrail_name'] = name
    if fclass == 'rail':
        tr = way_tags.get('tracks')
        if str(tr) in ('1', '2'):
            d['cnrail_tracks'] = int(tr)
    return d


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--pbf', type=Path, required=True, help='full China OSM PBF (e.g. /root/HDD/maps/osm/china-latest.osm.pbf)')
    ap.add_argument('--out', type=Path, default=ROOT / 'data/osm3')
    ap.add_argument('--boundaries', type=Path, default=ROOT / 'data/scripts/china_province_full.geojson')
    ap.add_argument('--base-index', type=Path, default=ROOT / 'data/provinces_index.json')
    ap.add_argument('--old-cnrail-full', type=Path, default=ROOT / 'data/cnrail-full')
    ap.add_argument('--cnrail-lines', type=Path, default=ROOT / 'data/cnrail/lines.json')
    ap.add_argument('--z10-types', type=Path, default=ROOT / 'data/cnrail/cache/rail_types_z10.json')
    ap.add_argument('--no-residual', action='store_true')
    args = ap.parse_args()
    t0 = time.time()

    base_index = json.load(open(args.base_index, encoding='utf-8'))
    base_entries = base_index['provinces']
    base_by_adcode = {e['adcode']: e for e in base_entries}
    # Use all 33 original provinces plus Taiwan when OSM geometry exists there.
    bdata = json.load(open(args.boundaries, encoding='utf-8'))
    provinces = []
    for feature in bdata.get('features', []):
        props = feature.get('properties') or {}
        adcode = str(props.get('adcode', ''))
        name = props.get('name')
        if not (adcode.isdigit() and len(adcode) == 6 and name):
            continue
        geom = make_valid(shape(feature.get('geometry')))
        if adcode not in base_by_adcode and adcode != '710000':
            continue
        provinces.append({'adcode': adcode, 'province': name, 'geom': geom})
    pnames = [p['province'] for p in provinces]
    tree = STRtree([p['geom'] for p in provinces])
    print(f'provinces {len(provinces)} (base {len(base_entries)})', flush=True)

    id_attrs, name_attrs, residual = load_old_data(args.old_cnrail_full)
    api_by_key, key_types, key_names = load_fallback_data(args.cnrail_lines, args.z10_types)
    header = osmium.io.Reader(str(args.pbf)).header()
    pbf_timestamp = header.get('osmosis_replication_timestamp') or header.get('timestamp')
    print('PBF', args.pbf.name, 'replication', pbf_timestamp, flush=True)

    out = args.out
    tmpdir = Path(tempfile.mkdtemp(prefix='osm3-features-', dir=str(ROOT / 'output/osm-latest')))
    temp_files = {p['adcode']: tmpdir / f'{p["adcode"]}.jsonl' for p in provinces}
    handles = {ad: open(path, 'w', encoding='utf-8') for ad, path in temp_files.items()}

    # Samples for deciding whether old 2.0 cnrail incremental lines are still missing.
    sample_lon = array.array('d')
    sample_lat = array.array('d')

    class_counts = collections.Counter()
    source_counts = collections.Counter()
    active_ways = 0
    new_features = 0
    way_nodes = 0

    def classify_way(way, tags, osm_id, layer, fclass, name):
        key = (str(osm_id), int(layer or 0))
        attrs = id_attrs.get(key)
        if attrs is not None:
            d = attrs_to_dict(attrs)
            source_counts[d.get('cnrail_source', 'unknown')] += 1
            return d
        if name and name in name_attrs:
            d = attrs_to_dict(name_attrs[name], source_override='inherited')
            source_counts[d.get('cnrail_source', 'inherited')] += 1
            return d
        d = classify_new(name, fclass, tags, api_by_key, key_types, key_names)
        source_counts[d.get('cnrail_source', 'unknown')] += 1
        return d

    processor = (osmium.FileProcessor(str(args.pbf), entities=osmium.osm.NODE | osmium.osm.WAY)
                 .with_locations('sparse_file_array,' + str(tmpdir / 'nodes.store'))
                 .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY)))
    for way in processor:
        tags = way.tags
        rt = tags.get('railway')
        if rt not in ACTIVE:
            continue
        nodes = list(way.nodes)
        if len(nodes) < 2:
            continue
        coords = []
        ok = True
        for node in nodes:
            try:
                lon, lat = node.lon, node.lat
            except Exception:
                ok = False; break
            if not (math.isfinite(lon) and math.isfinite(lat)):
                ok = False; break
            coords.append((lon, lat))
        if not ok or len(coords) < 2:
            continue
        active_ways += 1
        way_nodes += len(nodes)
        fclass, code = ACTIVE[rt]
        name = tags.get('name') or tags.get('name:zh') or None
        layer = parse_layer(tags.get('layer'))
        bridge = flag(tags.get('bridge'))
        tunnel = flag(tags.get('tunnel'))
        attrs = classify_way(way, tags, way.id, layer, fclass, name)
        line = LineString(coords)
        if line.is_empty:
            continue
        if line.length <= 0:
            continue
        # Sample only mainline rail for residual coverage checks.
        if rt == 'rail':
            for lon, lat in sample_points(coords):
                sample_lon.append(lon); sample_lat.append(lat)
        candidates = tree.query(line)
        for idx in candidates:
            province = provinces[int(idx)]
            inter = line.intersection(province['geom'])
            parts = convert_parts(inter)
            if not parts:
                continue
            props = {
                'province': province['province'],
                'osm_id': str(way.id),
                'code': code,
                'fclass': fclass,
                'name': name,
                'layer': layer,
                'bridge': bridge,
                'tunnel': tunnel,
                **attrs,
            }
            feature = {'type': 'Feature', 'properties': props,
                       'geometry': {'type': 'MultiLineString', 'coordinates': parts}}
            handles[province['adcode']].write(json.dumps(feature, ensure_ascii=False, separators=(',', ':')) + '\n')
            new_features += 1
            class_counts[attrs.get('cnrail_class', 'unknown')] += 1
        if active_ways % 50000 == 0:
            print(f'ways {active_ways}, features {new_features}, samples {len(sample_lon)}, elapsed {time.time()-t0:.0f}s', flush=True)
    for handle in handles.values():
        handle.close()
    print(f'OSM ways {active_ways}, features {new_features}, samples {len(sample_lon)}, elapsed {time.time()-t0:.0f}s', flush=True)

    # Residual 2.0 cnrail additions: add only if the new OSM base does not already
    # cover the synthetic line geometry.
    residual_added = []
    if residual and not args.no_residual and len(sample_lon) > 0:
        arr = np.column_stack([np.asarray(sample_lon, dtype=np.float64), np.asarray(sample_lat, dtype=np.float64)])
        lat = np.radians(arr[:, 1]); lon = np.radians(arr[:, 0]); cl = np.cos(lat)
        from scipy.spatial import cKDTree
        tree_points = cKDTree(np.column_stack([cl * np.cos(lon), cl * np.sin(lon), np.sin(lat)]))
        for feature in residual:
            points = geometry_sample_points(feature.get('geometry') or {})
            if not points:
                continue
            p = np.asarray(points, dtype=np.float64)
            plat = np.radians(p[:, 1]); plon = np.radians(p[:, 0]); pcl = np.cos(plat)
            vecs = np.column_stack([pcl * np.cos(plon), pcl * np.sin(plon), np.sin(plat)])
            distances, _ = tree_points.query(vecs, k=1)
            coverage = float((distances * R <= 250.0).mean())
            if coverage < 0.5:
                props = feature.get('properties') or {}
                ad = None
                for pdef in provinces:
                    if pdef['province'] == props.get('province'):
                        ad = pdef['adcode']; break
                if not ad:
                    continue
                with open(temp_files[ad], 'a', encoding='utf-8') as handle:
                    handle.write(json.dumps(feature, ensure_ascii=False, separators=(',', ':')) + '\n')
                residual_added.append({'name': props.get('name'), 'province': props.get('province'), 'coverage250': coverage})
        print(f'residual candidates {len(residual)}, added {len(residual_added)}', flush=True)
    else:
        print(f'residual candidates {len(residual)}, added 0', flush=True)

    # Finalize province files sorted by OSM way id, then append residual synthetic
    # features after the OSM base features.
    out.mkdir(parents=True, exist_ok=True)
    (out / 'geojson').mkdir(parents=True, exist_ok=True)
    province_entries = []
    total_features = 0
    total_points = 0
    all_provinces = list(base_entries)
    if temp_files.get('710000') and temp_files['710000'].stat().st_size > 0:
        all_provinces.append({'adcode': '710000', 'province': '台湾省', 'short_name': '台湾', 'type': '省'})
    province_entries = []
    for entry in all_provinces:
        ad = entry['adcode']; name = entry['province']
        path = temp_files.get(ad)
        features = []
        synthetic = []
        if path and path.exists():
            for line in path.open(encoding='utf-8'):
                line = line.strip()
                if not line:
                    continue
                try:
                    feat = json.loads(line)
                except json.JSONDecodeError:
                    continue
                oid = str((feat.get('properties') or {}).get('osm_id') or '')
                if oid.startswith('cnrail-inc-'):
                    synthetic.append(feat)
                else:
                    features.append(feat)
            features.sort(key=lambda f: int((f.get('properties') or {}).get('osm_id') or 0))
        # Residual old 2.0 incremental features were written to the temp files in
        # the residual pass; append them after the new OSM base features.
        synthetic.sort(key=lambda f: (str((f.get('properties') or {}).get('name') or ''), str((f.get('properties') or {}).get('osm_id') or '')))
        features.extend(synthetic)
        out_path = out / 'geojson' / f'{ad}-{name}.geojson'
        with open(out_path, 'w', encoding='utf-8') as handle:
            json.dump({'type': 'FeatureCollection', 'name': name, 'crs': {'type': 'name', 'properties': {'name': 'urn:ogc:def:crs:OGC:1.3:CRS84'}}, 'features': features}, handle, ensure_ascii=False, separators=(',', ':'))
        pc = 0
        for feature in features:
            for part in (feature.get('geometry') or {}).get('coordinates', []):
                pc += len(part)
        total_features += len(features); total_points += pc
        entry2 = {
            'adcode': ad, 'province': name,
            'short_name': entry.get('short_name', name), 'type': entry.get('type', '省'),
            'file': f'osm3/geojson/{out_path.name}',
            'feature_count': len(features), 'point_count': pc, 'size_bytes': out_path.stat().st_size,
        }
        province_entries.append(entry2)
        print(f'{name}: {len(features)} features, {pc} points', flush=True)

    metadata = {
        'title': '3.0 全量 OSM 分省线路索引',
        'source': 'OpenStreetMap full China extract (ODbL 1.0, © OpenStreetMap contributors)',
        'source_url': 'https://download.openstreetmap.fr/extracts/asia/china-latest.osm.pbf',
        'source_note': 'full OSM PBF supplied at build time; the committed 3.0 data used the local snapshot with the replication timestamp above',
        'source_file': args.pbf.name,
        'source_replication_timestamp': pbf_timestamp,
        'generated_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
        'province_count': len(province_entries),
        'feature_total': total_features,
        'point_total': total_points,
        'coordinate_system': 'WGS84 (EPSG:4326)',
        'line_geometry': 'Full active OSM railway ways clipped per province; new feature order; segment IDs changed',
        'classification': 'cnrail 2.0 attributes inherited by OSM way id, then by line name; unique cnrail API, z10 name type fallback; otherwise conservative fallback',
        'residual_cnrail_feature_count': len(residual_added),
        'residual_cnrail_base_names': sorted({row['name'] for row in residual_added if row.get('name')}),
        'selected_base_count': len({row['name'] for row in residual_added if row.get('name')}),
        'old_save_compatibility': 'New segment IDs; old V1 saves require matching 2.0/legacy source and are rejected under 3.0',
        'classification_source_counts': dict(source_counts),
        'class_counts': dict(class_counts),
        'pbf_basename': args.pbf.name,
    }
    json.dump({'type': 'province_index', 'metadata': metadata, 'provinces': province_entries},
              open(out / 'provinces_index.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    json.dump({'source': metadata['source'], 'pbf': args.pbf.name, 'pbf_timestamp': pbf_timestamp,
               'feature_total': total_features, 'province_count': len(province_entries),
               'residual_added': residual_added, 'class_counts': dict(class_counts),
               'classification_source_counts': dict(source_counts),
               'sample_count': len(sample_lon), 'active_ways': active_ways},
              open(out / 'manifest.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    for fn in ('lines.json', 'station_connections.json'):
        src = ROOT / 'data/cnrail' / fn
        if src.exists():
            (out / fn).write_bytes(src.read_bytes())
    print(f'done: provinces {len(province_entries)} features {total_features} points {total_points} residual {len(residual_added)} elapsed {time.time()-t0:.0f}s', flush=True)


if __name__ == '__main__':
    main()
