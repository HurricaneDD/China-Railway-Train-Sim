# 3.0 全量 OSM 分省线路

`3.0` 是新的默认线路数据版本：用完整 OSM 中国提取重新生成全部 33 省线路几何，替换原正式数据的几何与要素顺序，再继承 `2.0 (cnrail)` 的线路分类并补回仍缺失的 cnrail 增量线路。

## 来源与许可

- 线路基础几何：OpenStreetMap 中国全量 PBF（OSM France 中国提取系列；本数据使用本机全量文件 `china-latest.osm.pbf`，`osmosis_replication_timestamp = 2025-08-12T20:21:30Z`），遵循 ODbL 1.0，© OpenStreetMap contributors。
- 线路分类/车站与增量线路：继承 `data/cnrail/`、`data/cnrail-full/`（中国铁路地图 cnrail，CC BY-SA 4.0；几何底图 OSM ODbL）。
- 省界裁剪：China-GeoData `china_province_full.geojson`（MIT，© 2025 圈集），只用于数据生成，不进入运行包。

## 与 2.0 的关系

- 线路几何不再复用 `data/geojson`：`osm3/geojson` 的每个 Feature 都来自当前 OSM 全量提取，按省裁剪、按 OSM way id 重新排序，因此区段 ID 与 0.1 demo/2.0 不同。
- 既有线路的 `cnrail_class/cnrail_tracks/cnrail_id/cnrail_name/cnrail_color` 等属性优先按 `osm_id`+`layer` 继承 2.0；新 way 按线路名继承，再按唯一 cnrail API、z10 名称类型和保守规则补齐。
- 2.0 中仍未被新 OSM 覆盖的 cnrail 增量线路会追加到省文件末尾（`cnrail-inc-` 要素，`cnrail_source=incremental`）。本次追加 16 条基础线路的要素。
- 车站/设施仍共享 `data/cnrail/stations.json`；`lines.json` 与 `station_connections.json` 复制自 `data/cnrail/`。

## 文件

- `geojson/`：33 个省文件；每省要素按 OSM way id 升序，随后是仍缺失的 cnrail 增量要素。
- `provinces_index.json`：33 省索引、要素/点数/字节数与 3.0 元数据。
- `manifest.json`：基础 OSM 快照、增量线路名单、分类来源统计。
- `lines.json` / `station_connections.json`：自包含的 cnrail 线路元数据副本。
- 生成脚本：`data/scripts/build_osm3_dataset.py`（需要 `pyosmium`、`numpy`、`scipy`、`shapely` 和 cnrail 抓取缓存）。

## 统计

- 基础 OSM 在用铁路 way：403,572；裁剪后基础要素 402,633；追加 cnrail 增量要素 16；总计 **402,649** 个要素、2,885,630 个坐标点。
- 相对 0.1 demo 的 324,634 个要素增加 78,015 个（全覆盖在用 OSM way 类型：rail、light_rail、subway、tram、monorail、miniature、narrow_gauge、funicular）。
- 线路分类要素数：passenger 180,867、other 85,964、hsr 63,512、freight 32,567、fast 29,559、intercity 10,180。
- 分类来源：api 126,397、name+spatial 95,847、fallback 76,580、name 42,621、inherited 32,060、spatial 29,128、incremental 16。
- 仍保留的 cnrail 增量基础线路：包西高速线、哈伊高速线、宜兴高速线、巢马高速线、广湛高速线、曹坊联络线、杨闵联络线、杭衢高速线、淮蚌高速线、淮阜高速线、盘兴高速线、衢州西联络线、西延高速线、西渝高速线、郑州国际陆港专用铁路、金建高速线。

## 存档与版本

- 3.0 区段 ID 与 0.1 demo/1.0 OSM增强/2.0（formal/enriched/cnrail/cnrailFull）不兼容。V1 存档新增可选 `railwayData` 来源字段；`GameSession.restore` 在读取前检查，旧存档或 3.0 存档在错误版本下会拒绝并提示切换。
- 旧存档仍可在对应的 0.1 demo/2.0 数据下继续读取；3.0 存档只应在 3.0 下读取。
- 3.0 使用 `cnrail` 车站/设施数据集；省选地图上的台湾在 cnrail 车站数据中存在，但当前 OSM 中国提取和 cnrail 瓦片源都没有台湾 rail 线路，3.0 仍为 33 省。

## 已知边界

- 本机全量 PBF 的 OSM 快照为 2025-08-12；2.0 的 cnrail 分类数据版本为 2026-11-25，故 3.0 是“较新全量 OSM 基础 + 仍缺失的 cnrail 增量”的组合，而不是同一个时间点的数据。若后续提供更新的全量 PBF，可直接运行生成脚本替换基础。
- 新 OSM 基础包含大量站场、专用线、城市轨道和未命名服务线；未被 2.0/cnrail 名称/API 覆盖的要素使用保守 `fallback` 分类（多为 `other`）。
- 拓扑与 2.0 不同：3.0 的 0.1 demo/2.0 拓扑测试结果和断点列表不能直接沿用；见下文拓扑检查。

## 拓扑检查

用与驾驶相同的 `RailNetwork` 拓扑引擎加载 3.0 全部 33 省，`analyzeProvince` 逐省统计 `code=6101` 区段；对照旧正式数据（同一检查代码）：

- 3.0：376,263 个区段、466,721 个节点；断点组 58,815，其中 `isolated` 5,460、`filtered` 148、`nearby` 53,207；被过滤连接 10,409；属性冲突连接 108；弱连通分量 2,742。
- 旧正式：299,121 个区段、372,102 个节点；`isolated` 5,348、`filtered` 114、`nearby` 40,596；被过滤连接 8,149；属性冲突连接 122；弱连通分量 2,636。
- 3.0 区段数增加 25.8%。绝对断点数随网络增大而增加，但每区段 `isolated` 率由 1.788% 降到 1.451%，弱连通分量率由 0.881% 降到 0.729%，被过滤连接率 2.724%→2.766% 基本不变，属性冲突连接反而从 122 降到 108。
- 因此未发现需要额外编造联络线的系统性提取缺陷；剩余断点主要来自全量 OSM 中新增的站场、专用线、支线和城市轨道。0.1 demo/2.0 的断点列表和区段 ID 不能直接用于 3.0。完整逐省数据见 `topology_report.json`。
