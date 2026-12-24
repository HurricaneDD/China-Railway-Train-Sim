# Third-party notices

## China-GeoData

- Source: <https://github.com/Supeset/China-GeoData>
- Used files: `geojson/china_province_full.geojson` (province-level boundaries)
- Usage: simplified and projected into `src/data/chinaProvinces.ts` for the
  station-departure province picker. The data is used for display only and is
  not used for distances, topology, station lookup or saves.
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
