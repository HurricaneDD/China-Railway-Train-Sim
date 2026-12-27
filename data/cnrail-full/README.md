# 2.0 (cnrail) 增量线路数据

- 站点与线路分类来自 [中国铁路地图 cnrail](https://cnrail.geogv.org/zhcn/)（数据版本 `wtrans2-20261125`，内容按 CC BY-SA 4.0 提供）。
- 线路几何来自 cnrail `rail` 矢量瓦片（站点校准仿射转换到 WGS84），原始 OSM 区段保持不变；新增区段按省追加到原有分省文件末尾。
- 中国省界裁剪使用 [China-GeoData](https://github.com/Supeset/China-GeoData) 的 `china_province_full.geojson`（MIT，© 2025 圈集）。

## 与 “2.0 仅车站设施” 的关系

- 基础线路、车站、线路元数据和连接资料来自 `data/cnrail/`；本目录的 `geojson` 复制现有几何并在末尾追加 cnrail 缺失线路。
- 车站/设施数据集共享 `data/cnrail/stations.json`；`lines.json` 与 `station_connections.json` 从 `data/cnrail/` 复制，保持自包含。
- 现有要素的顺序、`osm_id`、派生区段 ID 和原有属性全部保留；只新增区段。

## 增量方法

- 以 cnrail z10 瓦片线路名对比原正式分省 OSM 线路名，得到 297 个名称缺口；剔除仅作为隧道/桥梁分段且基础线路名已存在的 8 个名称，得到 226 个目标基础线路名。cnrail 另有 14 条含台湾省车站的 API 线路，但其当前数据版本的 z14/z15 瓦片只有 `water` 图层、没有 `rail` 图层，无法提取线路几何，因此本数据版本仍为 33 省，不含台湾线路。
- 沿这些目标线路的 z10 几何抓取 z14 `rail` 瓦片（4444 个缓存文件），按 250 m 邻域统计每个基础线路与既有 OSM 的重合覆盖率。
- 覆盖率 ≥ 0.80 的线路视为既有几何已有、仅名称/分段不同，不重复添加；覆盖率 < 0.30 的线路整条加入；介于两者之间的线路只加入自身覆盖率 < 0.50 的 z14 分段。
- 新几何按基础线路名合并，裁剪到 34 个省级行政区（当前台湾无 rail 图层，实际输出 33 省），每个基础线路/省写成一个 `MultiLineString` 要素，追加在原有要素之后。
- 线路分类/轨道数优先取 `lines.json` 的 API 记录；没有唯一 API 匹配时按 cnrail z10 瓦片类型归类。`cnrail_source` 为 `incremental`。

## 结果

- 省级文件：33 个（与基础一致；台湾线路无法从 rail 瓦片取得，不含台湾省文件）。
- 新增要素：61 个，15624 个线段；新增覆盖基础线路 55 条（按覆盖率选中 58 条，部分在裁剪后无有效几何）。
- 因既有几何覆盖率 ≥ 0.80 而跳过不重复添加的基础线路：168 条。
- 新增要素的属性：`name`、`province`、`osm_id`（`cnrail-inc-...`）、`code=6101`、`fclass=rail`、`layer=0`、`cnrail_class`、`cnrail_tracks`、`cnrail_name`、`cnrail_source`、`cnrail_color`；有唯一 API 匹配时附加 `cnrail_id`、`cnrail_railtype`、`cnrail_design_speed`、`cnrail_electrification`。

## 已知边界

- 只补充 cnrail 有名称且原正式数据中缺少的线路；对已由其他名称/分段表示的线路只做覆盖率判断，不重命名、不对已有几何重复添加。
- z14 瓦片按目标线路的 z10 几何选路，可能遗漏 z14 简化与原 z10 线段偏差处的极短区间；未导入未命名站线/场线。
- 新线路拓扑只依赖几何端点；与既有线路的联络接入未额外生成，驾驶时可通过省域地图直接选线出发。
- `cnrail_id` 等 API 关联仅在基础线路名唯一匹配时写入；多分段线路可能只保留分类。
- 台湾省在 cnrail 车站/线路 API 中存在 253 站和 14 条 API 线路，但在当前瓦片源中 z14/z15 只有 `water` 图层；本增量数据不包含台湾线路，地图上仍按无线路索引处理。
