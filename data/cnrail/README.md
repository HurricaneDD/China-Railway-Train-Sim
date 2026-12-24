# cnrail 2.0 数据版本（2.0（来自cnrail））

- 来源网站：[中国铁路地图 cnrail](<https://cnrail.geogv.org/zhcn/>)，数据版本 `wtrans2-20261125`。
- 抓取日期：2026-12-24T16:09:27+00:00。
- 许可：除特别注明的图文外，cnrail 内容按 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.zh-hans) 提供；线路几何原始版权为 © OpenStreetMap contributors（ODbL 1.0）。

## 文件

- `provinces_index.json`：33 个省级分省线路文件索引。
- `geojson/`：33 个省级线路 GeoJSON。几何、要素顺序和 `osm_id` 与正式数据一致，新增 `cnrail_*` 属性。
- `stations.json`：车站/设施站点，含 cnrail 分类、运营路局、电报码、省市区、坐标和 `lineIds`。
- `lines.json`：cnrail 线路元数据、车站序列/里程、终点、设计速度、电气化、轨道数和分类。
- `station_connections.json`：按车站保存的 cnrail `prev`/`next` 正线相邻站与线路终点方向（运行时暂不加载，预留）。

## 线路分类与颜色

| 类别键 | 中文 | 颜色 |
|---|---|---|
| `hsr` | 高速铁路 | `#ff3300` |
| `fast` | 快速铁路 | `#ff9900` |
| `intercity` | 城际铁路 | `#ffcc00` |
| `passenger` | 普通铁路（客运） | `#33a02c` |
| `freight` | 普通铁路（货运） | `#86b300` |
| `other` | 其他（专用线、联络线） | `#6464b5` |

`cnrail_class` 来自 cnrail 矢量瓦片 `rail` 图层的 `type`（HSR/RR/R/F/NONE），其中名称含“城际”的线路归入 `intercity`；`LINK`、联络线和专用线归入 `other`。双线/单线由 cnrail 线路 API 的 `lines` 字段优先确定，字段为多区段混合时退回该区段瓦片类型的 `2` 后缀。

- 双线/单线另存为 `cnrail_tracks`（1/2）。
- `cnrail_id` 指向 `lines.json` 中的线路；无法按名称匹配线路 API 时只保留 `cnrail_name`/`cnrail_tile_type`。
- `cnrail_source` 记录分类来源：`name`（按线路名匹配瓦片类型）、`name+spatial`（同名线路的就近区段类型）、`api`（线路 API 元数据）、`spatial`（无名称时按最近 cnrail 线路）、`fallback`（未匹配，归入其他）。

## 车站分类

| 类别键 | 中文 |
|---|---|
| `station0` | 重要枢纽（客/货） |
| `station1` | 主要车站（客/货） |
| `station2` | 中等车站（客/货） |
| `station4` | 小型车站（客/货） |
| `station5` | 小型车站（无旅客服务） |
| `stationf1` | 重要货运车站 |
| `stationf2` | 次要货运车站 |
| `stationf5` | 小型车站 |
| `marshaling_yard1` | 大型编组站 |
| `marshaling_yard2` | 中小编组站 |
| `signal_station` | 线路所/信号站 |
| `facility` | 其他铁路设施 |
| `depot` | 铁路货场 |
| `coach_yard` | 动车整备场 |
| `unknown` | 未分类 |

站点分类来自 cnrail 的 `railpoi` 图层 `type`/`icon`；线路所/信号站来自同一图层；`railway_facility`、`railway_depot`、`railway_coach_yard` 来自通用 `imptpoi` 图层（站点瓦片附近的设施，覆盖不保证全国完整）。

## 坐标

cnrail 地图使用一套平移后的展示坐标（不是 WGS84/GCJ-02）。本数据用中文电报码匹配正式车站坐标拟合仿射变换：

```json
{"x": [0.9842341415519673, 4.767064994243895e-05, 5.040776551972164], "y": [1.2143574708724397e-05, 0.9880965002165161, -1.1021029129801376]}
```

逐站拟合中位残差约 114.9 m，P90 约 236.5 m。站点保留 WGS84 经纬度；线路几何沿用正式 OSM 数据，不做二次偏移。

## 本次生成统计

- 车站/设施记录：9241 条（其中设施 35 条）；待补坐标：0 条；未分类：69 条。
- 线路分类要素：324634 条；匹配到线路 API：253473 条。
- 分类来源：{"name+spatial": 98951, "api": 124062, "spatial": 30601, "name": 43745, "fallback": 27275}。
- 线路类别：{"passenger": 171879, "hsr": 50776, "freight": 30346, "other": 36618, "intercity": 9436, "fast": 25579}。

## 限制

- cnrail 仅通过矢量瓦片提供线路几何，且其几何取自 OpenStreetMap；为避免降低轨道精度和破坏 V1 区段编号，本版本复用现有 OSM 几何，仅叠加 cnrail 分类与关系数据。
- 线路分类按线路名/最近 cnrail 瓦片区段匹配，密集枢纽或未命名站场可能取到相邻线路的类别；`cnrail_source` 与 `cnrail_tile_type` 可用于筛选或后续修正。
- 设施（其他铁路设施、铁路货场、动车整备场）只在车站附近 z15 瓦片中采集，非全国全量。
- `station_connections.json` 的 `prev`/`next` 是 cnrail 线路序列的前/后一站，不等同于国铁“上行/下行”或联锁方向；未推断上下行。
