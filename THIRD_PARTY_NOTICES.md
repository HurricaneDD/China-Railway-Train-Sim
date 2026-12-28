# Third-party notices

## China-GeoData

- Source: <https://github.com/Supeset/China-GeoData>
- Used files: `geojson/china_province_full.geojson` (province-level boundaries)
- Usage: simplified and projected into `src/data/chinaProvinces.ts` for the
  station-departure province picker; the unmodified province polygons are also
  used by `data/scripts/build_cnrail_full_dataset.py` to clip incremental cnrail
  line geometry to the 34 province-level divisions. The runtime display use is
  for the picker only; the data is not used for distances, topology, station
  lookup or saves.
- License: MIT License, © 2025 圈集

```text
MIT License

Copyright (c) 2025 圈集

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## FlatGeobuf

- Source: <https://github.com/flatgeobuf/flatgeobuf> (npm package `flatgeobuf`)
- Used files: runtime dependency for decoding optional `data/enriched/fgb/*.fgb`
- Usage: browser-side deserialization of the optional “新版” railway data only; the default
  “旧版” path never loads it.
- License: BSD 3-Clause, © 2018 Björn Harrtell

## cnrail / 中国铁路地图

- Source: <https://cnrail.geogv.org/zhcn/> (中国铁路地图, by Kejing Peng / GeoV)
- Used data: line classification, double/single-track, design speed/electrification,
  station categories, operators, telegraph codes, locations, line station sequences
  and per-station previous/next/destination relationships, plus vector-tile
  station/facility points. Imported data lives in `data/cnrail/` and is described in
  [data/cnrail/README.md](data/cnrail/README.md). The incremental “2.0 (cnrail)”
  line dataset lives in `data/cnrail-full/` and is described in
  [data/cnrail-full/README.md](data/cnrail-full/README.md); its station dataset is
  shared with `data/cnrail/`.
- Geometry: the site exposes line geometry through vector tiles derived from
  OpenStreetMap. To preserve the simulator's existing precise topology and V1
  segment IDs, the “2.0 仅车站设施” data version reuses the per-province
  OpenStreetMap geometry and adds cnrail classification attributes. The
  “2.0 (cnrail)” version copies those features unchanged and incrementally
  appends missing named cnrail line features taken from z14 `rail` vector tiles,
  transformed with the station-calibrated affine transform and clipped to the
  34 province polygons; original feature order and segment IDs are preserved.
- Station marker icons: cropped from the cnrail map sprite (`wtrans2-general-default-zhcn`)
  and stored under `media/station-icons/`; label colors/bold weights follow the same
  cnrail style. Used only for map display.
- License for cnrail content: Creative Commons Attribution-ShareAlike 4.0
  International (CC BY-SA 4.0), except images and other material with noted
  exceptions. See <https://creativecommons.org/licenses/by-sa/4.0/deed.zh-hans>.
- Underlying OpenStreetMap data: © OpenStreetMap contributors, ODbL 1.0;
  attribution “© OpenStreetMap contributors” is retained in the in-app data credits
  and in `data/cnrail/README.md`.
- Coordinates: cnrail display coordinates are not WGS84. The import fits a single
  affine transform from telecode-matched stations before storing WGS84 station
  coordinates; line geometry is not offset.

## OpenStreetMap full China extract (3.0)

- Source: <https://download.openstreetmap.fr/extracts/asia/> (China full extract, `china-latest.osm.pbf`; the committed 3.0 data uses a local copy with `osmosis_replication_timestamp = 2025-08-12T20:21:30Z`).
- Used data: active `railway=rail|light_rail|subway|tram|monorail|miniature|narrow_gauge|funicular`
  ways and node locations, imported as the 3.0 per-province line geometry; cnrail classification
  and residual incremental lines are layered on top.
- License: OpenStreetMap data © OpenStreetMap contributors, ODbL 1.0.
  See <https://www.openstreetmap.org/copyright> and <https://opendatacommons.org/licenses/odbl/>.
- Attribution: “© OpenStreetMap contributors” is retained in the in-app data credits and
  `data/osm3/README.md`.

## Map tile services

The application displays raster tiles from the following public tile services.
Tiles are fetched directly in the browser and are not redistributed.

- 高德地图 (AMap): vector streets (`style=8`) and satellite imagery (`style=6`),
  GCJ-02 coordinates. Attribution shown in-app: © 高德地图.
- 百度地图 (Baidu Maps): vector streets (`onlinelabel`, `styles=pl`) and satellite
  imagery (`type=sate`), addressed in Baidu's BD-09MC ellipsoidal Mercator
  (TMS row order). Attribution shown in-app: © 百度地图.
- Esri ArcGIS Online: World Street Map and World Imagery, WGS84 Web Mercator.
  Attribution shown in-app: Tiles © Esri — HERE, Garmin, © OpenStreetMap
  contributors / Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics.
- Cesium ion: Bing satellite imagery via `createWorldImageryAsync`.

Baidu and AMap tiles use Chinese coordinate systems (BD-09MC / GCJ-02). The
simulator converts them to WGS84 for display only; no converted coordinates are
written back to railway data, stations, topology or saves.
