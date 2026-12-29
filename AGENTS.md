# AGENTS.md — 国铁列车驾驶模拟器

> **从今往后，每次开始开发前，请你先读取 AGENTS.md，了解项目内容和文件结构。若要对该应用做出修改，修改后，请你在 AGENTS.md 中添加相关说明。**
>
> 修改代码时必须同步更新本文的“当前实现”“已知边界”或“更新日志”，避免文档与实际代码脱节。

## 开发协作约定

### 多 Agent 协作

- 为节省 GPT 的有限额度，GPT 主要负责拆解任务、协调分工、组织工作、审核和整合结果，并对最终交付负责。适合第三方模型完成的写作、资料整理、代码分析或实现等工作，可委派给第三方模型。
- 可以根据任务需要自由调用 Antigravity CLI 的 Gemini 3.8 Flash，以及 OpenCode CLI 中 Deepseek Harness 的 Ukraine 分组里的免费 Deepseek 模型。实际使用前确认当前可用的模型标识、鉴权和费用；模型不可用时记录原因，选择可用方式继续推进，不虚构调用结果。
- 委派时明确目标、修改范围和交付要求；多人或多个 Agent 同时工作时协调文件边界，避免互相覆盖。GPT 应检查交付内容并按任务需要验证，不把第三方输出直接当作已验证事实。

### Git 与多人开发

- 本项目仓库：[HurricaneDD/China-Railway-Train-Sim](https://github.com/HurricaneDD/China-Railway-Train-Sim)。开发前检查当前分支、远程仓库和工作区状态，识别其他开发者或 Agent 已有的修改，保留来源不明的工作。
- 开发过程中涉及仓库状态的变动，应说明相关仓库链接、分支和变动内容；有提交、推送或合并时同时记录对应提交或链接，便于多人追踪。不要擅自覆盖、清理或回退他人的更改。

## 1. 项目概况

- 中文名：国铁列车驾驶模拟器。
- 英文名：China-Railway-Train-Sim。
- 目标：在真实中国铁路地理数据上运行可驾驶列车，而不是静态地图演示。
- 架构：Vue 3 + TypeScript + Vite + CesiumJS 的纯前端静态应用。
- 运行与存档均在浏览器本地完成；无后端、无账号、无云数据库、无 Cookie 进度。
- 部署目标：GitHub Pages 仓库子路径。Vite `base` 为 `./`，不硬编码仓库名。
- 当前版本：Demo 0.2（全国自由驾驶 + 车站线路图选线/方向）+ 线路人工检查工具；存档结构继续使用 V1；首次开发日期 2026-11-01。

## 2. 开发命令与依赖

要求 Node.js 22 或兼容的新版本。

```bash
npm install       # 安装项目依赖
npm run dev       # Vite 开发环境
npm run build     # 类型检查 + Vite 构建 + 复制运行数据 + dist 产物校验
npm run verify:dist # 仅校验已生成的 dist（构建脚本会自动调用）
npm test          # Vitest 核心逻辑测试
npm run preview   # 本地预览 dist，仅用于开发验证
```

`npm run dev` 默认监听 `0.0.0.0:8062`（`strictPort`），并通过 `server.allowedHosts: true` 允许外部域名/反向代理访问；该设置仅影响开发服务器，不改变生产构建产物。当前开发机的常驻服务由 Docker 容器 `crts-dev-8062` 提供（`--restart unless-stopped`，映射 `0.0.0.0:8062`）；DSH 会话级后台任务会在对话结束后被回收，不能作为长期服务。

主要版本：

| 依赖 | 版本 |
|---|---|
| Vue | 3.5.13 |
| CesiumJS | 1.127.0 |
| Vite | 6.1.0 |
| TypeScript | 5.7.3 |
| vite-plugin-cesium | 1.2.23 |
| Vitest | 3.0.5 |

启动修复后通过 `package.json.overrides` 固定 Cesium 子依赖为 `@cesium/engine 15.0.0`、`@cesium/widgets 11.0.0` 和 `@zip.js/zip.js 2.7.57`，并同步锁文件。避免 widgets 引入另一套 engine，以及新版 ZIP 包取消旧导出路径导致 Vite 开发模式失败。跨系统复制项目后使用 `npm ci`，不要复用其他系统的 `node_modules`。

2026-11-01 构建验证使用系统临时目录中的便携版 Node 22.14.0 / npm 10.9.2，未修改系统 Node 配置。已生成 `package-lock.json`，并完成 `npm install`、`npm run build`、`npm test` 和 `dist/` 静态浏览器验证，结果见第 8 节。

## 3. 文件结构

```text
China-Railway-Train-Sim-Kimi/
├─ index.html                    页面入口与中文元信息
├─ package.json                  脚本和固定版本依赖
├─ package-lock.json             可复现依赖锁文件，Actions 使用 npm ci
├─ tsconfig.json                 TS/DOM/路径别名配置
├─ vite.config.ts                Vue/Cesium、相对 base、多页面入口、开发数据中间件、构建复制
├─ AGENTS.md                     本说明，后续开发必读
├─ THIRD_PARTY_NOTICES.md        第三方数据/代码许可（China-GeoData MIT）
├─ dev/
│  └─ railway-check/             线路人工检查页
│     ├─ index.html              嵌套页面入口
│     ├─ main.ts                 Vue 启动
│     ├─ Inspector.vue           分省加载、断点列表、详情与导出
│     ├─ dataSources.ts          检查页数据类型选项、默认值与车站数据集映射
│     ├─ RailwayMap.vue          2D Canvas 线路与断点绘制
│     ├─ analysis.ts             断点、被过滤连接、最近线路与弱分量分析
│     ├─ basemap.ts              兼容导出：共享底图源与坐标系元数据
│     ├─ mercator.ts             兼容导出：共享 EPSG:3857 投影工具
│     ├─ stationLabels.ts        车站显示坐标、站名截断与 12 级显示阈值
│     ├─ style.css               检查页独立样式
│     └─ README.md               使用方式、规则与限制
├─ .github/workflows/deploy.yml  GitHub Pages 自动构建部署
├─ data/                         用户提供的正式数据，保持原字段和含义
│  ├─ README.md                  数据权威说明
│  ├─ stations.json              有坐标车站及 pending_stations
│  ├─ provinces_index.json       33 个分省文件索引
│  ├─ geojson/                   按需加载的正式分省线路（0.1 demo）
│  ├─ enriched/                  1.0 OSM增强线路数据：增强 GeoJSON、FlatGeobuf 副本与覆盖率索引
│  ├─ cnrail/                    2.0 仅车站设施：分类 GeoJSON、车站/线路/连接资料（抓取缓存在 cnrail/cache/，不入库）
│  ├─ cnrail-full/               2.0 (cnrail)：增量补齐线路的 33 省线路 GeoJSON、索引、连接/清单与 README
│  ├─ osm3/                      3.0：更新 OSM 全量分省几何 + cnrail 分类/车站；新区段 ID
│  ├─ cnrailway.geojson          全国合并文件，浏览器和构建均不使用
│  └─ scripts/                   数据生成/自检脚本与裁剪参考边界，不进入运行包（cnrail_common.py、crawl_cnrail.py、build_cnrail_dataset.py、build_cnrail_full_dataset.py、build_osm3_dataset.py、china_province_full.geojson）
├─ media/
│  ├─ index/                     主界面背景图（1 张静态装饰图，非正式数据）
│  └─ station-icons/             cnrail 站点/设施图例图标（地图显示用）
├─ src/
│  ├─ main.ts                    Vue 启动
│  ├─ App.vue                    页面流程、键盘、存档和模块协调
│  ├─ config.ts                  ion Token、车辆、物理、拓扑、相机等集中参数
│  ├─ types.ts                   原始数据、派生拓扑、运行状态、存档类型
│  ├─ style.css                  深/浅色主题令牌引用、黑白扁平化界面、荧光绿状态色和响应式布局
│  ├─ theme.css                  深色/浅色主题设计令牌（默认深色，:root[data-theme='light'] 覆盖）
│  ├─ components/
│  │  ├─ MapView.vue             Cesium 生命周期
│  │  ├─ HomeBackdrop.vue        主界面单图全屏背景与左侧渐变
│  │  ├─ StartMenu.vue           开始/继续/设置入口
│  │  ├─ NewGamePanel.vue        两步选点：先选省份，再进入省份地图预览（省内车站搜索/地图选点）
│  │  ├─ ProvinceMap.vue         中国省级行政区划图选省（SVG、标签、禁用态、移动端列表）
│  │  ├─ DrivingHud.vue          顶部菜单、左侧控制栏、模拟速度、时间与底部行程栏
│  │  ├─ PerformanceMonitor.vue  开发者选项的性能监测：内存、帧率、延迟、流量速度
│  │  ├─ TimeSettingsDialog.vue  世界时钟设置：现实时间/昼夜更替、年月日时分秒与锁定态
│  │  ├─ JunctionDialog.vue      宽屏道岔选择：左侧配线图、右侧线路选项
│  │  ├─ JunctionMap.vue         道岔二维配线图、高德 GCJ-02 底图、缩放/平移与点线选择
│  │  ├─ StationDepartureDialog.vue  车站始发：线路点击、方向选择与最近线路快捷出发
│  │  ├─ StationDepartureMap.vue     车站线路图：缩放/平移、高德卫星/街道底图与选线
│  │  ├─ SavePanel.vue           读取、删除、导入、导出和手动保存
│  │  └─ SettingsPanel.vue       设置、界面外观（跟随系统/浅色/深色）、键位说明、数据来源与许可、固定左上角关闭按钮
│  ├─ data/
│  │  ├─ stations.ts             车站读取、筛选、搜索、pending 处理、地区显示名
│  │  ├─ chinaProvinces.ts       省级边界简化路径与标签（显示用，China-GeoData MIT）
│  │  ├─ cnrailLines.ts          cnrail 线路六类分类、颜色和双线/单线宽度
│  │  ├─ stationDeparture.ts     车站周边可选线路快照（无编号、无拓扑计算）
│  │  └─ railway.ts              分省加载、GeoJSON 适配、空间索引、派生拓扑
│  ├─ core/
│  │  ├─ session.ts              固定步长循环、线路推进、分岔、编组路径历史
│  │  ├─ time.ts                 世界时钟、现实时间/昼夜更替联动、日期校验与格式化
│  │  ├─ dynamics.ts             与 Cesium 解耦的一维纵向动力学
│  │  ├─ elevation.ts            Cesium 地形采样、缓存、坡度估计
│  │  ├─ storage.ts              IndexedDB 存档、localStorage 设置、V1 校验
│  │  ├─ performance.ts          性能监测的内存/网络读取与显示格式化工具
│  │  ├─ diagnostics.ts          地图/地形诊断日志、网络错误采集与脱敏复制
│  │  ├─ theme.ts                界面主题模式解析、DOM 应用与系统外观跟随
│  │  └─ audio.ts                Web Audio 合成鸣笛，可独立替换
│  ├─ map/
│  │  ├─ CesiumMap.ts            地球、影像、地形、站点、相机与地图拾取
│  │  ├─ cameraPose.ts           第三人称后方/前方视角位姿、视场与缩放
│  │  ├─ StationLabelRenderer.ts 三维车站图文图标、悬浮站名、距离范围与标签防重叠
│  │  ├─ stationLabels.ts        站名截断、近邻筛选与屏幕标签防重叠纯函数
│  │  ├─ RailRenderer.ts         双钢轨和批量轨枕 Primitive
│  │  ├─ TrainRenderer.ts        浅绿机车、深绿车厢、位置与朝向回调
│  │  ├─ CabRenderer.ts          三维座舱、实时纹理仪表和动态手柄
│  │  ├─ cabGeometry.ts          米制座舱、显示屏与手柄几何
│  │  ├─ basemap.ts              底图源、游戏内地景/选站/道岔瓦片选项与 WGS84/GCJ-02/BD-09 元数据
│  │  ├─ canvasLayer.ts          二维图共享底图瓦片、网格、北箭头与比例尺
│  │  ├─ tileWarp.ts            通用瓦片纠偏计划、Web Mercator 边界与分数计算
│  │  ├─ tileWarpImageryProvider.ts 通用本地重采样 imagery provider 工厂
│  │  ├─ gcj02Warp.ts            高德 GCJ-02 纠偏计划与低缩放快路径
│  │  ├─ gcj02ImageryProvider.ts 标准 WGS84 网格上本地重采样高德 GCJ-02 瓦片
│  │  ├─ bd09Warp.ts             百度瓦片网格、缩放映射与 BD-09MC 纠偏计划
│  │  ├─ bd09ImageryProvider.ts  标准 WGS84 网格上本地重采样百度 BD-09MC 瓦片
│  │  ├─ junctionMap.ts          道岔配线图视图适配、候选线命中、缩放与路径取点
│  │  └─ provinceView.ts        省份预览取景矩形：右 60% 居中、保持画布宽高比
│  └─ utils/
│     ├─ assets.ts               GitHub Pages 兼容的数据/媒体 URL 与 fetch
│     ├─ gcj02.ts                WGS84 ↔ GCJ-02 显示坐标转换，仅用于高德底图
│     ├─ bd09.ts                 WGS84 ↔ BD-09、百度墨卡托投影与瓦片索引
│     ├─ mercator.ts             EPSG:3857 投影、瓦片级别与米制比例
│     └─ geo.ts                  米制距离、方位角、线段投影、里程插值、轨距偏移
├─ tests/
│  ├─ geo.test.ts                线段投影和里程
│  ├─ camera-pose.test.ts        第三人称后方/前方视角位姿、视场与缩放
│  ├─ province-view.test.ts      省份预览取景矩形、右 60% 居中与宽高比
│  ├─ dynamics.test.ts           制动、惯性、坡度、黏着与撒砂
│  ├─ storage.test.ts            错误存档拒绝、设置迁移与存档事务
│  ├─ performance.test.ts        性能指标读取、流量汇总与显示格式
│  ├─ diagnostics.test.ts        地图诊断日志、令牌脱敏、环形缓冲与异常格式化
│  ├─ theme.test.ts              界面主题模式解析、默认跟随系统与设置迁移
│  ├─ time.test.ts               世界时钟推进、现实时间/昼夜更替联动、日期校验
│  ├─ railway-check.test.ts      检查页断点分类、间隙、桥隧过渡与数据类型
│  ├─ mercator.test.ts           WGS84/Web Mercator 投影与底图 URL
│  ├─ station-labels.test.ts     检查页车站 GCJ-02 配准、站名截断与显示阈值
│  ├─ station-display.test.ts    三维车站近邻筛选、站名截断与标签屏幕防重叠
│  ├─ gcj02.test.ts              WGS84/GCJ-02 正反转换与已知站点校验
│  ├─ gcj02-warp.test.ts         三维高德瓦片源范围、低缩放快路径与配准计划
│  ├─ bd09.test.ts               BD-09 转换、百度墨卡托投影与瓦片索引
│  ├─ bd09-warp.test.ts          三维百度瓦片源范围、纠偏计划与索引一致性
│  ├─ junction-map.test.ts       道岔配线图等比适配、线路命中、路径取点与缩放
│  ├─ station-departure.test.ts  车站线路快照、方向与指定线路始发
│  ├─ station-region.test.ts     直辖市/普通省份地区标注
│  ├─ china-provinces.test.ts    省级地图路径、视图框与要素覆盖
│  └─ ...                        拓扑、会话、渲染、全国回归
```

## 4. 核心实现方法

### 4.1 数据流与加载

1. 启动仅并行读取 `stations.json` 和 `provinces_index.json`；打开新游戏不再默认加载任何省份，必须先点选具体省份，再读取该省 `geojson/<adcode>-<省份>.geojson` 进入省份地图预览。
2. 选站或选省后才加载对应 `geojson/<adcode>-<省份>.geojson`；同一省份的并发请求复用 Promise。
3. 运行时不读取 `cnrailway.geojson`，构建也不复制该文件及数据脚本。
4. 驾驶时结合邻近车站和显式省份邻接表，顺序预载相邻省份；不再仅依赖车站提示。端点提供重新检查入口，跨行程异步结果隔离。全国入口开放，但不会启动时读入全国文件。
5. 选省时概览显示该省全部国铁区段（原始坐标贴地绘制）和有坐标车站；进入驾驶后轨道只在当前位置周围按设置半径显示；远景行驶距上次绘制中心超过 2.5 km 时后台重绘；近景另按 250 m 分块、120 m 位移刷新，不阻塞物理循环。

### 4.2 铁路适配与派生拓扑

- 默认保留 `properties.code === 6101`；仅当 `code` 缺失时以 `fclass === 'rail'` 补充。
- 逐个解析 `MultiLineString` 的每个 part，绝不把不连续 part 拼成一条线。
- 保留 `osm_id/layer/name/bridge/tunnel/province`；`bridge/tunnel` 仅在字符串严格等于 `T` 时为真。
- 以 `(osm_id, layer)` 去重；同一个 Feature 的各 part 使用不同派生区段 ID。
- 原始文件不添加节点字段。程序内部生成 `node-*` 节点和 `<adcode>:<feature>:<part>` 区段 ID。
- 节点仍按默认 2 m 容差生成几何候选；实际驾驶连接另按切线、0.25 m 间隙和桥隧/层级变化判定，隔离接近掉头及证据不足的连接。**原始坐标完全重合的共享端点（间隙 < 0.01 m）不再因桥/隧/`layer` 标签差异被切断**：35° 内保留为 `uncertain` 候选，桥隧直连、桥与桥不同层、层差 2–3 也按几何连续性推定。非共享端点（0.01–0.25 m）仍保守筛选。规则、江苏实测和误判边界见 `docs/RAILWAY-TOPOLOGY.md`。不连接仅在折线中间二维相交的线路，不移动原始坐标。
- 节点除原始折线端点外，还识别端点接入另一折线已有内部顶点的位置。`nextBoundary/exitsAt` 在原始区段里程上返回下一个连接位置与有向出口，不切分或改写原始折线，也不改变原区段 ID。内部接入时保留原折线继续行驶的出口。仅几何交叉、没有已有共享顶点的线不连接。
- 拓扑缓存按需惰性计算：`nextBoundary/boundariesOf` 只计算所查询区段的边界；`exitsAt` 只计算所查询节点附近区段的出口。加载新省份时仅清空已缓存边界/出口，不立即重建；下次查询再按区段和节点回填。因此列车从静止起步、首次调用 `nextBoundary` 时不会同步重建全部已加载省份的拓扑。
- 只有一个出口时自动续行；前进遇多个出口需玩家选择，倒车可沿已记录走廊回溯。完全相同的跨省几何以 ID 别名共享，裁切不同部分保留，恢复会补载 ID 来源省份。
- 端点连接容差是几何近似，不是真实铁路联锁或信号系统。

### 4.3 最近点、车站与地图选点

- 驾驶行程栏分别显示“上一最近站”（沿当前运动方向正在远离的最近站）与“下一最近站”（正在接近的最近站），各显示站名和公里数。`src/core/nearbyStations.ts` 按 WGS84 方位与即时运动切线的投影正负分组，再各取直线距离最近站；重合/正侧向点不分组。倒车/倒滑按实际速度符号判断，停车保留最近运动方向；初始或停车换向后按换向器方向，中立保留方向。`GameSession.nearbyStations` 按 `performance.now()` 每真实秒最多重算一次（换向、新行程、读档清缓存），不随 50× 倍速或 HUD 渲染增频。
- 上述距离是地理直线距离，不是沿铁路的线路里程；可能显示邻线车站，不保证为当前线路上一停站/下一停站。转弯或经过站点时按下次采样重新分类，最多约 1 秒显示延迟。没有该方向候选站时显示“—”；不推断道岔后路径、不批量计算铁路拓扑。

- `utils/geo.ts` 在局部等距近似平面上计算点到**每个折线线段**的投影，再转为 WGS84 经纬度。
- 最近结果包含派生区段 ID、区段里程、投影点和偏差距离；不是最近顶点吸附。
- 地图选点最大吸附 5 km；车站最大吸附 2.5 km。超阈值明确失败，不随机传送。
- `pending_stations` 可检索但禁用出发按钮，不赋予 `(0,0)` 或任何虚构位置。
- Cesium 始终使用 `longitude/latitude` 和 GeoJSON 的 `[lon,lat]`；`*_gcj02` 不参与三维地图。

### 4.4 列车运动与编组跟随

- 当前位置由 `segmentId + offset + direction` 表示，动力学不依赖长方体模型。
- 有符号速度决定沿区段前进或后退；跨节点时根据共享端点重设新区段方向和里程。
- 分岔预告距离 120 m，距节点 35 m 时冻结运行推进并显示选项；玩家选择前没有默认分岔路径。
- 分离总行驶里程（绝对累计）与内部有符号路线位置。固定提交的历史点与当前机车点分离，低速微步不会吞采样；车厢按路线位置插值。换向不翻转车体朝向；倒车跨区段保留移动符号；改走新分岔会废弃对应方向旧走廊，防止车厢沿旧支线走。
- 初始车尾沿原折线或唯一可确定来路放置；没有可确定车尾路径时不虚构岔路、不把缺失车辆堆在机车上。存档仍为 V1，保存时将历史坐标平移到累计里程轴，恢复保留前后走廊。
- 历史保留最近 2,500 m，超出后裁剪；区段衔接沿用同一累计里程。

### 4.5 驾驶动力学

`core/dynamics.ts` 使用固定 1/60 秒步长，与渲染帧率无关。整列车质量为机车和全部车厢之和。

- 牵引：手柄比例 × 最大牵引力 × 随速度下降的简化曲线，再受黏着上限约束。
- 默认启用陡坡牵引辅助：只读取会话已有的车体前向坡度。换向器指令方向上坡 ≥60‰、牵引 ≥80%、驻车/制动输入关闭、实际制动 ≤0.1%，且沿指令方向速度 <8 km/h、常规牵引（含手动撒砂）不足以抵消坡道与低速阻力时锁定；静止及倒滑均可触发。按坡道力 + Davis 阻力 + 整列质量 × 0.15 m/s² 补正缺口，同时临时放宽有效牵引和等效黏着；总牵引上限为 4,000 kN，高于当前 346 t 编组整列重力（约 3.39 MN），因此有限坡度下补力不会再先撞上限（旧 750 kN 上限约在 208‰ 以上就不足），300‰ 及更陡坡也能起步并维持 15 km/h 爬行。锁定后不在 8 km/h 切断，12–15 km/h 线性收掉加速余量，持续陡坡维持低速爬行。司机收柄至 <80%、制动、驻车、中立或实际换向撤销；坡顶缺口消失当步停补力，常规牵引连续足够 1 秒模拟时间才清除锁定。`GameSession.steepGradeAssist` 独立保存锁定方向/计时/实际补力，不写入 V1 存档，新行程与读档重置；HUD 只在补力 >0 时显示“陡坡牵引辅助”。参数集中在 `train.steepGradeAssist`，原牵引、黏着、撒砂、制动及物理积分公式保留。
- 黏着：默认系数 0.20，仅机车质量计入黏着质量；需求超限时显示“黏着不足”。撒砂仅在此时有效，8 秒内增加 0.12。
- 制动：按住空格时指令以 25 个百分点/秒增长，4 秒到 100%；松开按独立 4 秒行程释放。实际制动力再追随指令，列车管压力简化为 `600 - 1.7 × 实际制动百分比` kPa。
- 合力：有符号牵引力 − 制动阻力 − Davis 型运行阻力 − 坡道重力分力。
- 坡度：动力学始终用车体前向轴，轨面按原折线已测顶点高程插值，采样分母使用实际采样里程跨度，倒车不翻转重力物理方向；HUD 单独转换为运动方向坡度。地形仍非真实铁路纵断面。
- 新行程默认全制动驻车，松开驻车后可起步；零速时制动与阻力能平衡坡道力。P/Esc 和顶部“暂停与保存”菜单可暂停，设置/操作说明打开时暂停；失焦或切后台只释放按住的牵引增减、空格制动和鸣笛，不自动暂停驾驶。
- 换向：仅绝对速度 ≤ 0.5 km/h；切换时速度清零，不用换向制造瞬间反向。
- 限速：保留车辆/线路扩展空间，但 V1 不生成全国虚构限速，HUD 显示“未配置”。

键位：Shift/Ctrl 牵引增减（55 ms 重复、每次 1%）、Space 制动、H 鸣笛、X 撒砂。HUD 也提供鼠标和触摸控件。

### 4.6 Cesium 场景

- Vue 侧使用 `shallowRef<CesiumMap>` 保存地图实例，不深度代理 Cesium Viewer、地形 provider 和内部四叉树，避免原始对象与代理对象混用破坏引用一致性。
- Viewer 先用椭球基础地球启动，ion 地形后台加载并设 30 秒超时；失败可降级继续、显式重试。Viewer 关闭 Cesium 自带的 `showRenderLoopErrors` 居中错误面板；渲染错误仍会暂停驾驶，错误提示统一显示在底部地图状态栏（含诊断日志复制），不再让远程服务阻塞出发。
- 三维影像源由设置 `mapTiles` 决定，默认 `amap-satellite`（高德卫星），可选 `amap-hybrid`（高德卫星带路网）、`amap-street`（高德街道）、`baidu-satellite`（百度卫星）、`arcgis-satellite`（ArcGIS 卫星）和 `bing`（Cesium ion 卫星）。切换只替换影像层，不重建 Viewer、轨道或存档；Bing 失败时保留高德卫星回退并提示。
- “选择出发位置”页面（`App.screen === 'new'`）使用“选站界面瓦片” `departureMapTiles`，默认 `amap-hybrid`（高德卫星带路网），可切换为 `amap-street`（高德矢量街道）、`amap-satellite`（高德卫星）、`baidu-street`（百度街道）和 `arcgis-street`（ArcGIS 街道）；`App.mapTilesForScreen` 在省份/车站选择时传入该值，离开页面后恢复 `mapTiles`（游戏内地景瓦片）。该设置也控制“选择始发线路与方向”二维弹窗，但不再控制道岔界面；道岔界面使用独立的 `junctionMapTiles`。
- 设置面板中的地图瓦片选择归入“开发者选项”折叠组（`SettingsPanel.vue` 的 `<details class="developer-options" open>`），默认展开、可收起；组内有三个独立选择：“游戏内地景瓦片”（全局 `mapTiles`：高德卫星/带路网/街道/百度卫星/ArcGIS 卫星/Bing）、“选站界面瓦片”（`departureMapTiles`：高德卫星带路网/矢量街道/卫星/百度街道/ArcGIS 街道，默认带路网；用于“选择出发位置”三维页与车站始发二维弹窗）和“道岔界面瓦片”（`junctionMapTiles`：同一组候选选项，默认带路网；仅用于道岔选择二维弹窗）。三者分别保存，互不覆盖；持久化与 GCJ-02/BD-09 说明仍放在该组内。
- 高德瓦片是 GCJ-02，铁路、车站、地形与拓扑仍是 WGS84。`createGcj02ImageryProvider` 不改变 Cesium 的标准 Web Mercator tiling scheme，而是在本地把请求的 WGS84 瓦片从同缩放高德 GCJ-02 源瓦片重采样为 WGS84 画布：按瓦片投影中心求平移量，低缩放（<10 级）直接使用同索引源瓦片，高缩放（≥10 级）拼接源瓦片后用 Canvas 平移输出。源图使用 `crossOrigin=anonymous`，缓存上限 192 张；转换值只用于显示，不写回区段、车站、拓扑或存档。
- 不采用自定义 GCJ-02 tiling scheme：它需要同时维持 Cesium 自己的瓦片索引、地理矩形和原生纹理坐标三者一致，调试和回归成本高；本实现保留标准 scheme，只替换影像内容，并在南京南高缩放实图中验证 WGS84 站房中心与高德影像对齐。
- 百度瓦片使用 BD-09MC（百度墨卡托）：克拉索夫斯基椭球（a=6378206）的椭球墨卡托投影，坐标先经 WGS84→GCJ-02→BD-09 转换。**百度瓦片不是标准 2^z Web Mercator 金字塔**：Baidu zoom `z` 的地面分辨率为 2^(18-z) m/px，一块 256 px 瓦片覆盖 2^(26-z) 米 BD-09MC；瓦片 x 自本初子午线向东计数，y 自赤道向北计数（没有 TMS 翻转）。因此北京在百度 z=12 的瓦片是 (790, 294)，而不是标准 XYZ 的 (3372, 2541)。`bd09TileIndices`/`bd09TileFraction` 按该公式计算，`bd09ZoomForLevel` 取 Web Mercator 级 +1（上限 18，使每块目标瓦片最多拼接 3×3 源瓦片），`planBd09Warp` 以 `flipY: true` 把自北向南的源行翻转到画布。百度墨卡托与标准 Web Mercator 在中国纬度相差 13–34 km，因此每块目标瓦片都要在本地重采样，没有同索引直取快路径。纠偏计划由通用 `src/map/tileWarp.ts` 的 `planTileWarp` 统一计算（高德/百度只是传入不同的 `fractionOf`/缩放），`tileWarpImageryProvider.ts` 统一构建 provider；铁路、车站、拓扑、动力学和存档仍全部是 WGS84。百度瓦片域名只有 `maponline0`–`maponline3` 可解析，`basemap.ts` 的 `BAIDU_SUBDOMAINS` 固定为 0–3，其余会导致 DNS 失败。
- 高程使用 `sampleTerrainMostDetailed`，每批最多 100 点，去重并发请求，整次采样最多 12 秒；失败点不冒充已测零高程并可重试。轨道采样不再截断前 6,000 点，高程不完整时保留旧图，首次仅显示已有完整采样的区段。
- 轨道中心线两侧按 1.435 m 轨距偏移生成钢轨；远景为低亮细线和简化道床。近景由 SceneryManager 每 250 m 分块，含实体钢轨、0.72 m 间距轨枕、道床肩及程序化轨旁设施，半径 1.1 km、最多 48 块、本线优先，重叠块复用并释放远块；旧的全局 1,800 根轨枕绘制已移除。
- 钢轨、道床与轨枕合批为 Cesium `Primitive`，不是每根轨枕一个 Entity；新 Primitive 就绪后替换旧图，请求代次防止过期结果覆盖，清理使未完成绘制失效。
- 轨道显示高度有微小偏移，动力学使用未加显示偏移的采样高程。
- 机车与车厢是独立 Entity，但位置和朝向由共享会话回调更新。默认机车为 20 m 长、3.3 m 宽、4.7 m 高的长方体，尺寸按本地 X/Y/Z = 长/宽/高定义，使长轴与轨道切线平行。
- 默认第一人称驾驶室为 Cesium 场景中的三维座舱：车体前移 7 m、左偏 0.55 m、轨面上方 2.15 m 的驾驶员眼点，距玻璃 1 m、相对车体俯视约 3.81°、55°竖直 FOV、0.15 m近裁剪；眼点和座舱共享航向/坡度变换并在 preUpdate 同步。实体窗框、倾斜驾驶台、两块实时显示器、圆形速度表和动态手柄取代 CSS 前景；外部占位编组在驾驶室中隐藏，操纵继续使用现有侧栏。参数集中在 config.ts。
- HUD 顶部“视角”菜单提供“第一人称（驾驶室）/第三人称自由（外部视角）/第三人称后方/第三人称前方”四种相机；第三人称首次进入使用配置的斜向角度，避免继承选站地图的垂直俯视角。自由视角支持左键旋转、滚轮缩放、35–900 m 距离限制和地形最低高度修正。
- 第三人称后方/前方：`src/map/cameraPose.ts` 用同一 `FixedCameraView` 状态和 `camera.fixedView` 参数。后方相机位于车头正后方、与车头连线仰角 30°、高于车头 150 m（水平后移 259.8 m），默认朝向与车头一致、俯角 -10°；前方相机位于车头正前方、与后方关于车头对称（同为 30°、150 m、259.8 m），默认朝向与车头相反（yaw 180°），俯角同为 -10°。两种视角共享鼠标左键/单指拖动、滚轮/双指捏合、20–1500 m 高度限制和 50° 竖直视场：拖动只改变朝向、不改变位置（向右拖看右、向下拖看下），滚轮/捏合只调整高度并同步改变前后水平距离，不改变朝向。每次进入后方或前方都恢复各自的默认高度、位置和朝向；切回驾驶室/自由视角时恢复默认 60° 横向 fov。参数集中在 `config.ts` 的 `camera.fixedView`。
- `lookAt` 会建立目标点局部参考系；地形修正得到的世界坐标必须通过 `worldToCameraCoordinatesPoint` 转回该参考系后再写入 `camera.position`，防止相机瞬移和渲染中断。

### 4.7 存档与设置

- IndexedDB 数据库 `china-railway-train-sim`，对象仓库 `saves`，主键 `id`。
- V1 存档包含名称、时间、位置、区段、里程、方向、速度、牵引、制动、管压、编组、累计时间及真实路线历史 `routeHistory`；恢复时沿用该历史，避免车厢瞬移或堆叠。
- 自动存档每 30 秒及切换后台时执行，固定 ID `autosave`；不依赖 `beforeunload` 异步写入。
- 手动保存生成独立 ID；导入先检查版本、必要字段、所有驾驶数值、路线历史、数值范围和换向值，再写入。
- 导出为单个 JSON 文件；删除需用户在界面确认；同 ID 导入另存副本。IndexedDB 等待 transaction.oncomplete，最终 abort 会报错；校验地理范围、历史单调性和编组数值。
- V1 存档新增可选字段 `railwayData` 记录创建时的线路数据版本；旧存档没有该字段。`formal/enriched/cnrail/cnrailFull` 共用原几何/区段 ID，旧存档可互读；`osm3`（3.0）整体更换区段 ID，3.0 与 0.1 demo/2.0 旧存档不能互读。`GameSession.restore` 在加载前校验，旧存档在 3.0 下或 3.0 存档在 0.1 demo/2.0 下都会拒绝并提示切换数据版本，避免同序号区段被静默误读。
- `localStorage` 只存音效、自动保存、相机距离、轨道显示范围、游戏内地景瓦片 `mapTiles`、选站界面瓦片 `departureMapTiles`（`amap-hybrid` / `amap-street` / `amap-satellite` / `baidu-street` / `arcgis-street`，默认 `amap-hybrid`；用于“选择出发位置”三维页与车站始发二维弹窗）、道岔界面瓦片 `junctionMapTiles`（同组候选，默认 `amap-hybrid`；仅用于道岔二维弹窗；旧设置缺少该字段时继承旧的 `departureMapTiles`，迁移后两者独立）、铁路数据版本 `railwayData`（`formal` / `enriched` / `cnrail` / `cnrailFull` / `osm3`，默认 `osm3`；`formal` 显示为“0.1 demo”，`enriched` 显示为“1.0 OSM增强”，`cnrail` 显示为“2.0 仅车站设施”，`cnrailFull` 显示为“2.0 (cnrail)”，`osm3` 显示为“3.0”）、界面主题偏好 `theme`（`system` / `light` / `dark`，默认 `system`）、性能监测开关 `performanceMonitor`（仅布尔 `true` 开启，默认关闭）、设置结构版本 `settingsVersion` 和世界时钟字段 `timeUseRealTime` / `timeDayNight` / `timeValue`；旧设置缺少这些字段时使用默认值，未知瓦片回落到默认，未知铁路数据版本回落到默认 `osm3`，未知主题回落到“跟随系统”。`settingsVersion < 2` 的旧设置会迁移为默认同步现实时间并开启昼夜更替（`timeUseRealTime=true`、`timeDayNight=true`）；已写入 v2 的设置尊重用户显式关闭，但仍按“现实时间 ⇒ 昼夜更替”“昼夜更替关闭 ⇒ 现实时间关闭”校正。

### 4.8 模拟倍速

- HUD 顶部菜单栏“视角”之后的“模拟速度”菜单提供 1× / 2× / 5× / 10× / 20× / 30× / 50×。`GameSession.simulationSpeed` 只放大每真实帧加入累加器的模拟时间，物理仍以 1/60 秒固定步长逐 tick 推进，不把 `dt` 直接乘倍速。
- 每帧最多 300 个物理步，超出后清空积压，防止卡顿后瞬移；切换倍速会清空累加器。50× 在 10 fps 以上可达到满速，低于 10 fps 时会因单帧上限丢弃积压。
- 按键重复、坡度采样、邻省预载、自动保存按真实时间节流（阈值乘以倍速）；`elapsed`、里程和存档仍是模拟时间/模拟位置。
- 新行程和存档恢复回到 1×；分岔、线路中断和显式暂停逻辑不变，失焦/切后台不再自动暂停。30×/50× 下地形坡度仍按真实时间刷新，长距离高速行驶会滞后于真实纵断面，这是已知边界。

### 4.9 线路人工检查

- 页面位于 `dev/railway-check/`，开发地址 `http://<host>:8062/dev/railway-check/`（末尾 `/` 不可省略），构建输出 `dist/dev/railway-check/index.html`。开发服务器对无尾斜杠的 `/dev/railway-check` 返回 302；否则 Vite SPA 回退会返回主应用首页。主应用“设置 → 数据来源与许可”也提供入口。该页是只读工具，不修改正式数据、不写存档、不参与驾驶。
- 顶部“线路数据类型”下拉由 `dataSources.ts` 提供五项：**3.0**（默认）、2.0 (cnrail)、2.0 仅车站设施、1.0 OSM增强、0.1 demo。默认值与主应用 `GameSettings.railwayData` 相同均为 3.0，但独立存储，检查页不读取也不写回主应用设置或 `localStorage`。每个检查页会话打开后固定先检查 3.0。
- 切换数据类型会丢弃 `RailwayRepository`/`RailNetwork`、`StationRepository`、已加载省份、派生拓扑缓存、分析结果、断点选中项和车站，再按当前省份重建并加载；不继承上一类型已加载的邻省。加载按钮和两个下拉在加载期间禁用，避免并发混用。2.0/3.0 使用 `data/cnrail/stations.json`（9,241 条，含 35 个设施），0.1 demo/1.0 OSM增强使用 `data/stations.json`（2,879 条）；迟到车站请求按当前 `dataSource` 丢弃。导出 JSON 增加 `dataSource`/`dataSourceName`/`stationDataset`，文件名带类型后缀。
- `analysis.ts` 复用 `RailNetwork.boundariesOf/connectionsAt/segmentsNear`，按省统计：无可行驶出边的断点组、被过滤的非掉头候选、100 m 内最近线路、桥/隧区段、弱连通分量。
- 断点分类：红色 `filtered`（有被拒候选）、橙色 `nearby`（100 m 内有其它线路）、灰色 `isolated`（100 m 内没有其它线路）。接近掉头的候选不列为断点，因为应由换向处理。
- `RailwayMap.vue` 使用 2D Canvas + 标准 Web Mercator 绘制原始区段（普通/桥/隧分色）和断点；底图为高德普通（style=8）或高德卫星（style=6）。高德瓦片是 GCJ-02，线路、断点、最近线路和车站的正式数据仍是 WGS84；绘制时用 `src/utils/gcj02.ts` 生成显示副本再投影，网格/底图为 GCJ-02 显示坐标。断点详情、导出 JSON 和鼠标 WGS84 读数保持 WGS84。`Inspector.vue` 负责分省加载、筛选、详情、复制坐标/JSON 和导出；`加载邻省` 会把相邻省份加入同一 `RailNetwork`，本次会话内不卸载。
- 车站通过注入 `StationJsonFetcher` 的 `StationRepository` 读取当前数据类型的车站数据（`data/stations.json` 或 `data/cnrail/stations.json`），只使用有效经纬度记录；页面计数统一显示“站点/设施”，2.0/3.0 含线路所、货场、机务段等 POI。`stationLabels.ts` 负责车站 GCJ-02 显示坐标、站名截断和显示阈值；瓦片级别 ≥12 时绘制车站标记和站名，并做简单标签防重叠，低于阈值不显示。`车站标注` 可关闭；车站数据失败不影响线路/断点检查。
- 地图采用高对比度绘制：普通线路为荧光黄绿、桥梁为青蓝、隧道为紫色，均有深色描边；断点使用高饱和红/橙/灰填充，外加白色内圈和黑色外圈；底图叠加暗色遮罩，网格/比例尺文字提亮。
- 性能：断点标记按类型/状态预渲染为 Canvas 精灵，主图只做 `drawImage`；悬停高亮放在独立透明覆盖层，指针移动不触发主图重绘。断点/车站绘制前缓存视图变换，避免逐点读取 Vue ref，并移除每标记阴影；把 `!/?` 符号烘焙进精灵，避免逐帧文字绘制和逐点精灵缓存查找。
- 共享底图定义位于 `src/map/basemap.ts`，投影、米制比例和瓦片级别位于 `src/utils/mercator.ts`；检查页的同名文件只是兼容导出。底图失败时提示并回退深色网格。
- 数据读取通过 `RailwayRepository`/`RailNetwork` 构造器注入的 `JsonFetcher` 与 `BinaryFetcher`，页面用 `../../data/` 解析嵌套路径；增强数据类型优先读取 `enriched/fgb/`，FGB 失败后由仓库回退增强/正式 GeoJSON。Vite 多页面入口使用 `dev/railway-check/index.html`；`railway-check-html` 插件只在该页面移除 `vite-plugin-cesium` 注入的 Cesium CSS/JS 标签。
- 检查页不是 Cesium 立体地形图：底图只是 2D 栅格参考，不显示立体桥梁、隧道洞口或真实纵断面；断点是派生拓扑输出，不能直接当作原始数据错误。

### 4.10 道岔选择界面

- `JunctionDialog.vue` 为宽屏双栏（桌面最大 1,180 px；≤940 px 纵向堆叠、≤620 px 紧凑布局）。顶部改为紧凑头部：`JUNCTION AHEAD · 前方道岔` 小标题下，`选择走行线路` 与放大的 `当前线路：…` 同排显示，不再显示“列车已暂停推进”或“几条可行线路”；左侧配线图直接占据剩余高度，不再显示“附近配线图”标题、说明文字、“点击线路选择”蓝色提示、地图下方说明或右侧“选择后仍可…”。右侧保留候选线路、选中状态和确认按钮；确认按钮下不再显示“确认后列车按所选线路继续…”提示，列车在选择前仍冻结。
- 打开道岔时，`GameSession.openJunction` 在原有 `JunctionOption.preview`（最多 2 km）之外，额外快照 `JunctionRequest.context`：以节点为中心、2 km 内最多 320 条邻近区段，以及沿来路最多 500 m 的接近几何。`context` 只用于绘图和点击命中，不参与 `drivableExits`/连接判定，也不写入存档或正式数据。
- `JunctionMap.vue` 用 2D Canvas 绘制底图、两侧线路和候选走线；底图瓦片来自独立的 `junctionMapTiles`（默认高德卫星带路网），弹窗内不再提供底图切换。地图北向上、横纵同尺度，显示比例尺、北箭头、底图归属、道岔节点和行驶方向箭头；底图瓦片失败时保留线路并提示。
- `JunctionMap.vue` 与 `StationDepartureMap.vue` 一样支持 GCJ-02（`src/utils/gcj02.ts`）与 BD-09MC（`src/utils/bd09.ts`，含百度墨卡托投影）两套显示坐标转换，绘制显示副本、视图中心、点击命中和底图使用同一显示坐标，切换底图时用逆变换保留真实地理中心；ArcGIS 街道为 WGS84 无需转换。
- 地图支持鼠标滚轮/触控板以光标为锚点缩放，＋/－按钮围绕画布中心缩放，⤢ 复位到完整候选预览；键盘 `+`/`-`/`0` 同样可缩放/复位。移动端双指捏合以起始两指中点为锚点缩放，并跟随两指中点平移；触发捏合后不会误选线路。按住左键或单指拖动平移；拖动超过 3 px 不触发选线，静止点击按 14 px 屏幕阈值命中候选线。缩放比例为初始适配的 0.4–40 倍。
- 候选线路以青色绘制并在约 66% 路径处编号。选中线路以荧光绿粗线、发光暗边和连续方向箭头标记，右侧卡片同步高亮；确认后沿用原有 `chooseJunction` 逻辑。
- 底图瓦片缓存上限 480，CORS 使用 `anonymous`，离开弹窗后取消重绘。线路快照仍限制为节点周围 2 km、最多 320 条；底图仅作地理参考，不代表信号联锁。

### 4.11 车站始发：线路图、方向与最近线路

- “车站出发”点击有坐标车站后打开 `StationDepartureDialog.vue`，先显示车站周边线路图，再由玩家点击一条线路并选择地理方向，确认后调用 `GameSession.startOnTrack` 放置列车；地图选点仍保持原有的直接吸附出发。
- 弹窗为紧凑两栏：顶部“选择始发线路与方向”与车站名、电报码、省份、市区同排显示；左侧线路图不显示“车站周边线路图”标题、操作说明、“点击线路选择”提示、GCJ-02/底图说明和地图内操作提示，直接占据剩余高度；右侧选择栏较窄（桌面约 292 px），线路图区域加高（对话框高 `min(92vh, 960px)`、最大 `min(97vh, 1040px)`，地图最小高度 420 px）。≤940 px 改为纵向堆叠，地图固定 460 px 高；≤620 px 地图 380 px 高。车站名 18 px、省份/市区 17 px、电报码 16 px；站名显示时由 `stationDisplayName` 统一补“站”（已有“站”不重复），地图车站悬浮标签同样使用该显示名。方向、最近线路和确认按钮的逻辑不变。
- 数据快照 `src/data/stationDeparture.ts` 只使用 `segmentsNear`/`nearestOnSegment` 读取车站 1,500 m 内最多 240 条原始国铁线路，每条显示折线截取最近点两侧各 900 m。**不调用 `nextBoundary`/`drivableExits`**，因此不会为弹窗触发全网络边界/出口计算；实测 10 省 99,635 区段时快照构建约 6 ms。
- 不计算站场、股道或编号：线路只显示 OSM 名称（无名称时为“未命名线路”），不生成“01/02”等编号，也不推断正线/侧线、站台或连接关系。最近线路快捷出发使用距车站最近的一条原始线路，界面明确提示它不一定是正线。
- 方向不从数据推断上下行：选中线路后可选择沿原始坐标前进/后退两个方向，界面按 `compassDirection` 显示“向东北”“向西南”等地理方位和角度；若数据无法判定行别就完全不使用“上行/下行”文案。方向只决定初始 `SavePosition.direction` 和地图箭头，存档仍为 V1。
- `StationDepartureMap.vue` 使用 2D Canvas + 标准 Web Mercator，支持高德卫星（带路网）、高德卫星、高德街道、百度街道（BD-09MC）和 ArcGIS 街道（WGS84）五种底图，默认高德卫星带路网；底图瓦片来自 `departureMapTiles`（选站界面瓦片，与“选择出发位置”三维页共用），弹窗内不再提供底图切换。鼠标滚轮以光标为锚点缩放，＋/－/复位按钮缩放，单指拖动平移；触屏双指捏合以起始中点为锚点缩放并跟随中点平移，捏合结束不会触发选线。点击选线按 14 px 屏幕阈值命中，拖动超过 3 px 不触发选择；选中线路以荧光绿绘制，并按所选方向绘制箭头。
- 出发位置取所选线路距站最近点；列车以驻车、全制动、1× 倍速开始。确认后立即提示“已从车站出发 · 向…”，不等待三维轨道绘制完成。
- 高德瓦片是 GCJ-02、百度瓦片是 BD-09MC，线路数据仍是 WGS84。`StationDepartureMap.vue` 与道岔图一样，只在绘制显示副本时按底图坐标系转换（`src/utils/gcj02.ts` 的 GCJ-02 或 `src/utils/bd09.ts` 的 BD-09，含百度墨卡托投影），视图中心、线路、车站标记、点击命中和底图使用同一显示坐标。切换底图时用逆变换保留真实地理中心。二维 Canvas 的 `BasemapTiles.draw` 按坐标系分两条路径：`wgs84`/`gcj02` 走标准 Web Mercator 瓦片循环，`bd09` 走 `drawBaidu`——百度 zoom 取视图级 +1，x 索引用 `0.5 + x·tileWorld` 对齐本初子午线，行号由 `bd09RowAtViewFraction` 从视图纬度换算、上下边分别用 `bd09RowTopViewFraction`/`bd09RowBottomViewFraction` 定位，因此百度自有金字塔与球面 Web Mercator 显示几何正确对齐。原始区段、车站、拓扑、动力学和存档始终为 WGS84。

### 4.12 主界面单图背景与按需地图加载

- `StartMenu` 显示期间由 `HomeBackdrop.vue` 提供静态背景，图片固定为 `media/index/04-trunk-lines.png`（我国铁路干线的分布）；图片通过 `mediaUrl()` 以 `document.baseURI + BASE_URL + media/...` 解析，兼容 GitHub Pages 子路径，不进入 `data/`，也不是运行时铁路数据。
- 图片作为全屏背景：`.home-backdrop-image` 覆盖视口，`img` 使用 `object-fit: cover` 铺满屏幕，按原图 1518:1154 比例以中心裁切；桌面和竖屏都铺满。
- 遮罩保留原先的左侧渐变：深色主题下横向由左侧约 99.5% 深色渐隐到右侧约 22%，并叠加顶部/底部暗色渐变；浅色主题切换为对应的浅色渐变，背景图始终铺满；移动端使用更强的遮罩保证标题可读。没有轮播、指示点或切换计时。
- 主界面不再创建 Cesium：`App.vue` 用 `mapMounted` 控制 `<MapView v-if="mapMounted">`，首次进入省份地图预览、继续游戏或从存档管理处读档时才挂载 `MapView` 并调用 `CesiumMap.initialize`；主菜单只读取 `stations.json` 和省份索引，不再同步创建 `Viewer`、渲染循环、影像或地形请求。
- 首次进入的等待链：`App.ensureMap()` 置位 `mapMounted` 并等待 `MapView` 的 `ready`。省份选择第一步是纯 SVG 行政区划图，`newGame` 不再提前创建 Viewer；点击省份进入预览时，`selectProvince` 先开始下载该省数据、随后 `await ensureMap()`，再绘制省级预览与车站。`startMapLocation`/`departFromStation`/`loadSave` 在真正使用地图前同样统一等待。等待期间显示“正在初始化三维地图…”（仅在真正需要地图的页面），失败时保留当前页面并由 `MapView` 的错误横幅提供“重试地图”，不带着未初始化的 Viewer 进入驾驶。
- `MapView` 挂载后先 `nextTick` + 连续两帧 `requestAnimationFrame` 再同步 `new Viewer`，让省份选择/驾驶界面先完成一次绘制；`ResizeObserver` 仍立即监听容器尺寸。返回主菜单不销毁 `MapView`/`Viewer`，再次进入游戏直接复用，第二次之后没有冷启动。
- 主界面页脚的就绪条件只依赖 `stations.json` 与省份索引（`ready = dataReady`），首次加载时不再显示“地图瓦片与地形后台加载中”；已创建地图后返回主菜单、且地形/影像仍在加载时，`mapStatus` 仍用于页脚提示。加载失败等非加载类提示仍显示。
- 已知边界：首次进入省份地图预览、继续游戏或读档会有一次 Cesium `Viewer` 冷启动（同步构造、WebGL/着色器初始化、影像与地形请求），期间停留在“正在初始化三维地图…”提示；`vite-plugin-cesium` 仍会在生产构建的 `index.html` 注入 `Cesium.js` 脚本，因此主菜单和选省界面节省的是 Viewer/场景、渲染循环与影像/地形请求，不是 Cesium 运行时脚本本身的下载。
- `StartMenu` 按钮区为三行：第一行“开始新游戏”（主按钮），第二行 `.menu-row` 等宽并排“存档管理”（左）+“继续游戏”（右，继续游戏保留“恢复最近进度/暂无有效存档”小字），第三行“游戏设置”；原先标题下方的“驶上真实中国铁路网络。全国选站出发，沿原始铁路自由探索。”介绍文字、标题上方的“真实地理 · 自由驾驶”眉标行和按钮下方的“存档管理/游戏设置”文字链接均已删除。大标题上移至按钮组上方：`.hero` 改为 `align-items: flex-start` + `margin: 0 auto` + `padding-top: 24px`（去掉 `margin: auto` 的垂直居中，内容块贴顶排列），`.hero-copy` 为 `padding: 0 0 40px`（≤600 px 为 `0 0 20px`），`h1` 与按钮组之间留 `margin-bottom: 20px`（约 1 行空行），`src/style.css` 同步移除 `.hero-description`/`.secondary-actions`/`.hero .eyebrow` 规则，`src/theme.css` 删除已无引用的 `--start-description`/`--start-eyebrow` 令牌。桌面保持三行；≤600 px 时 `.menu-row` 改为纵向排列，“存档管理”“继续游戏”各占一整行（共四行全宽按钮），按钮高度 54 px，避免“继续游戏/暂无有效存档”被挤成多行；≤560 px 高度时进一步收紧头部、标题和按钮，并允许开始页纵向滚动，防止横屏或矮窗口下底部按钮被版权栏遮住。
- `vite.config.ts` 的 `railwayData.closeBundle` 会把整个 `media/` 复制到 `dist/media`；开发服务器由 Vite 直接提供项目根目录静态文件。因 `publicDir: false`，新增媒体不能依赖 public 自动复制。

### 4.13 驾驶界面窗口式布局（顶部菜单栏 / 左侧控制栏 / 底部行程栏）

- `DrivingHud.vue` 从“顶部按钮条 + 左侧速度卡 + 右侧状态卡 + 底部四栏控制台”改为一张窗口式驾驶界面：顶部是 macOS 风格菜单栏（`设置`、`时间`、`视角`、`模拟速度`、`操作说明`、`暂停与保存`）；左侧是固定控制栏（`速度板块` 与 `运行状态` 并排、`牵引`、`制动`、`换向`、底部 `鸣笛` / `撒砂`）；中间剩余区域是驾驶显示区；底部是 `距离`、`运行时间`、`省份`、`线路`、`最近车站` 五段行程栏。第一人称与第三人称三维画面都显示在同一个 `.drive-display` 区域内。
- `时间` 位于 `设置` 与 `视角` 之间，显示 HH:mm 短时钟；下拉菜单提供“使用现实时间”“昼夜更替”（右侧 ✓）和“时间设置菜单”，菜单头部显示完整本地日期时间。`时间设置菜单` 打开 `TimeSettingsDialog.vue`，可设置年月日时分秒并再次开启/关闭两个开关；开启现实时间时六个时间输入和“现在”按钮全部锁定。菜单与弹窗的联动规则一致：开启现实时间自动开启昼夜更替；关闭昼夜更替自动关闭使用现实时间；只开启昼夜更替不强制现实时间。
- `视角`、`模拟速度` 和 `暂停与保存` 是点击展开的下拉菜单，支持打开后悬停切换、点击菜单外或按 `Esc` 关闭。视角菜单显式提供“第一人称（驾驶室）/第三人称自由（外部视角）/第三人称后方（后上方）/第三人称前方（前方对向）”，复用 `App.setCameraMode` → `CesiumMap.setCameraMode`；暂停菜单提供暂停/继续（`P / Esc`）、保存进度、存档管理和返回主菜单。`设置` 与 `操作说明` 是直接动作，行为沿用原设置/帮助弹窗。菜单栏右侧显示运行/暂停状态与练习进度；原顶栏的“返回主菜单”按钮移入暂停菜单。
- 模拟速度位于顶部菜单栏 `视角` 之后，点击展开 1× / 2× / 5× / 10× / 20× / 30× / 50× 列表，仍调用 `GameSession.setSimulationSpeed`，切换后清空物理累加器。练习进度从行程条移到菜单栏状态区，1 km 练习逻辑不变。
- 窄屏（≤820 px）不显示常驻左侧控制栏，改为由菜单栏“控制”按钮打开的抽屉（遮罩、× 或 `Esc` 关闭）；≤640 px 收紧菜单栏和五段行程栏。`.driving-ui` 根节点保持 `pointer-events: none`，菜单、控制卡、行程栏和弹出层单独接收指针，因此 `.drive-display` 区域仍可拖动/缩放了地图。驾驶时 `MapView` 的地图服务提示上移到行程栏之上，避免遮挡底部数据。
- 暂停菜单的“暂停/继续”文案读取 App 传入的 `paused`（即 `userPaused`），不直接用 `session.paused`：`session.paused` 还包括 Cesium 渲染错误、分岔、帮助/设置弹窗等状态，直接取反会误触发用户暂停。本轮未修改存档 V1、动力学、派生拓扑、Cesium 相机或正式数据。
- 开发者选项启用性能监测时，`.drive-display` 右上角挂载灰白色小字的 `PerformanceMonitor`；有状态横幅（线路中断/邻省检查/连接提示）时 `.has-performance-monitor .route-status` 下移，避免窄屏下与监测数据重叠。默认关闭时不挂载组件、不采样。

### 4.14 三维地图车站站名标注

- `StationLabelRenderer.ts` 负责三维地图车站图标和悬浮站名；`stationLabels.ts` 提供近邻筛选、站名截断和屏幕标签防重叠纯函数。选省概览/地图选点通过 `CesiumMap.showStations` 显示该省有坐标车站；进入驾驶后由 `CesiumMap.animate` 每帧把机车位置传给渲染器，自动切换到列车周边标注。返回主菜单、读档或重新进入驾驶时清理旧标注。
- 车站点位改为 cnrail 图例图标，站名改为 cnrail 粗体/配色样式（见 `src/map/stationStyles.ts`）：图标是从 cnrail 地图 sprite (`wtrans2-general-default-zhcn`) 裁出的 2× PNG，位于 `media/station-icons/`；`station0` 重要枢纽（深藏青、粗体、20 px）、`station1` 主要车站（蓝、粗体、18 px）、`station2/4` 中等/小型客运站（蓝、16 px）、`station5` 无旅客服务（灰、14 px）、`marshaling_yard1/2` 编组站（棕黄、20/18 px）、`stationf1/2/5` 货运站（灰、18/16/14 px）、`signal_station` 线路所/信号站、`facility/depot/coach_yard` 设施（深灰、16 px）。标签用 FILL_AND_OUTLINE、类别颜色和 700/500 字重、白色半透明描边（宽 2 px）、无底板、锚点在图标上方 12 px，字号 16 px、碰撞框高 26 px；`stationLabelTextFor` 使用 `full_name`（0.1 demo `full_name` 已含“站”；cnrail 设施名如“西安机务段”不强行追加“站”）。cnrail 2.0 站点按 `category` 取样式；0.1 demo/1.0 OSM增强数据没有分类，按小型客运站（`station4`）回落；未知类别也回落，不写回数据。概览标签防重叠按类别优先（`station0` 等高优先级先于普通站）再按距屏幕中心距离排序；驾驶模式仍优先近处站点。实体与标签集合改用 `stationKey`（cnrail kid 或 0.1 demo 电报码）作为键。
- 缩放分级：`station5`（小型车站无旅客服务）、`stationf5` 和未知类别标注为 `detailOnly`；相机高度超过 `APP_CONFIG.stationLabels.detailMaxCameraHeight`（35,000 m，约省级概览/低缩放）时隐藏其图标和站名，降到约市级缩放（height ≤ 35 km）后重新显示。每帧 `StationLabelRenderer.update` 仅在跨阈值时切换 billboard，标签在候选筛选时跳过；`showOverview` 立即应用阈值，因此不会在省级概览出现大量灰色小站。
- 距离与数量限制：驾驶时只在列车 20 km 内创建车站实体（`renderDistance`），图标和站名在 14 km 内显示（`displayDistance`），二者共用同一个 `NearFarScalar(11200, 1, 14000, 0)` 透明度带，从约 11.2 km 开始同步淡入/淡出到 14 km 完全透明；最多 120 个周边车站实体。列车移动超过 2 km 才重新筛选周边车站，避免 50× 倍速下每帧增删实体；标签屏幕布局每 200 ms 最多重算一次。
- 标签防重叠：用当前相机把候选站投影到屏幕，最多保留 60 个互不重叠的站名。选省概览也使用同一防重叠逻辑，避免省域视图 88–235 个站名堆叠；没有通过防重叠的站点仍保留图标。最近或前方站名不保证一定可见，密集站场需放大地图或查看站点图标。
- 选省预览的相机移动期间（`camera.moveStart` 到 `moveEnd`）保留当前站名标签（标签挂在站点实体上，随地图自然移动），不先隐藏文字；仅暂停屏幕空间防重叠重排，避免拖动/缩放时反复做整省投影造成卡顿；相机静止后立即重排并补上进入视野的站名。驾驶模式不受影响。
- 相机后方和屏幕外的标签不参与布局；驾驶时超出 14 km 的标签也不参与。标签屏幕框使用估算字宽，补“站”后超过 14 字截断为“…站”；估算误差可能让边缘标签有数像素偏差。
- 高德底图是 GCJ-02，车站标签仍使用 WGS84 坐标，由三维高德影像 provider 统一配准，不做二次 GCJ-02 转换。`StationDepartureMap` 的二维悬浮标签也改为显示具体站名，不再显示通用“车站”。

### 4.15 开始新游戏：先选省份，再进入省份地图预览

- `NewGamePanel.vue` 改为两步流程，由 `selectedProvince` 是否为空驱动：第一步显示**中国省级行政区划图**（`ProvinceMap.vue` + `src/data/chinaProvinces.ts`），点击省份色块或站名标签后加载该省数据；第二步显示“当前省份”条、省内“车站搜索 / 地图选点”两个标签页。地图包含 33 个省级区域（31 个内地省级区 + 台湾 + 香港；澳门未绘制），所有数据版本目前都有 32 个省级行政区有线路索引可点击；台湾在 cnrail 车站/线路 API 中有 253 站和 14 条线路，但当前 cnrail 矢量瓦片只有 `water` 图层、没有 `rail` 图层，无法提供线路索引，因此台湾显示为灰色。图下方仅保留 `China-GeoData (MIT)` 来源链接；≤700 px 时在图下追加 3 列省份快速列表，避免小字号地图难以点选。地图使用兰伯特等角圆锥投影（标准纬线 25°N / 47°N、中央经线 105°E、原点 35°N）绘制，标签 20 SVG 单位，北京/天津/上海/香港/海南/台湾等用引线标注；省名标签始终渲染，不再按缩放倍数用 `v-show` 自动隐藏；文字框与视野相交时向视野内收，完全在视野外的标签由 SVG 自然裁切。内收边距按 `20 / zoom` 的字号和 `6 / zoom` 的横向边距计算，缩放/平移后不会因文字框贴边而丢省名或出现半截字。默认视野按视口宽度区分：≥960 px 的电脑端使用 1.4 倍、中心 `(530, 505)`，同时露出新疆/西藏与台湾，避免只显示东部；<960 px 的紧凑布局仍使用 2.0 倍、中心 `(640, 480)`。缩放/复位时按当前视口重新取默认值，可缩小到 1 倍查看全国；滚轮以光标为锚点缩放、右侧＋/－/复位按钮缩放（按钮为独立控件，触摸捏合或拖动后的点击不会被地图选省抑制）、按住拖动平移，触屏双指捏合以起始中点为锚点缩放并跟随两指中点平移，缩放范围 1–8 倍，标签字号随缩放反向补偿以保持屏幕字号；触屏长按或触摸聚焦不显示车站数读数，只有鼠标悬停和键盘 `:focus-visible` 聚焦才显示。悬停高亮使用一个绘制在所有省级路径之后的独立 `province-hover-outline` 路径，避免相邻省份后绘制的填充盖住共享边界；该路径 `pointer-events: none`，不改变点击命中。第一步面板宽 `min(960px, calc(100vw - 32px))`、上下 16 px，并在视口中水平居中（≤1000 px 为视口宽减 32 px，≤600 px 全宽）；1440×900 下地图区域约 902×733 px，第二步面板恢复 450 px。第一步的“01 / 点选省份…”、“点击地图上的省份色块”、可始发/暂无车站数据图例及说明、面板页脚“数据仅保存在你的浏览器中”均已删除；第二步的“检索范围已限定为…；也可直接点击预览地图上的车站圆点出发”说明和面板页脚也已删除，车站名录获得更多纵向空间。
- 桌面端（≥960 px）省份预览第二步改为左右分栏：`.new-game-panel.split-map-mode` 占满左 40% 屏宽、独立面板（`--panel-solid`，右侧分隔线，去掉浮层投影），右侧 60% 完整留给 Cesium 地图；面板不再浮在地图之上，`App.vue` 也只在省份选择第一步渲染 `.map-shade`。≤960 px 回退为原浮层面板（`left: 24px; width: 410px`），移动端不受影响。车站搜索、地图选点、地图点选交互不变。选择省份后，`App` 给 `.app-shell` 加 `is-split-map`；≥960 px 时 `.app-shell.is-split-map .map-canvas` 真正缩到 `left: 40%`（右侧 60%），左侧 40% 不再渲染地图，而不是被面板遮住。`MapView` 用 `ResizeObserver` 监听容器尺寸并调用 `CesiumMap.resize()`（封装 `viewer.resize()`）；`App.selectProvince` 在 `selectedProvince` 切换后先 `await nextTick()`、再 `map.resize()`，然后按整张 60% 画布取景（`provinceOverviewRectangle` 使用默认 `rightPaneFraction=1`），因此省份自然居中于右侧地图。≤960 px 不加宽屏限制，仍保持整屏地图 + 浮层面板。
- 省份线路的即时/移动态预览：`GroundPolylinePrimitive` 需要 Cesium 异步构建贴地几何并等待地形分类，大省（如四川约 12,700 条区段）会在车站圆点出现后数秒才显示线路；缩放/拖动时逐实例贴地分类也会明显拖慢帧率。`CesiumMap.showProvinceRailway` 现在同步构建一层批量 `Primitive`（每条区段一个 `PolylineGeometry`，但整层只有一个绘制命令，而不是上万条各带 Material 的 `PolylineCollection`）作为即时与相机移动期间的线路；贴地几何先保持 `show:true`，让 Cesium 完成几何/分类命令与着色器初始化，检测到 `ready` 且分类着色器可用后才在相机移动时隐藏。
- 相机 `moveStart` 时显示批量折线、隐藏贴地几何并临时关闭 `globe.depthTestAgainstTerrain`，`moveEnd` 且贴地几何 ready 后换回贴地几何并恢复深度测试；若贴地几何迟迟未就绪，则一直使用批量折线。清理、切换省份、进入驾驶或销毁 Viewer 时会移除两层线路并恢复深度测试。已知边界：相机移动/等待地形期间折线是椭球面叠加，极端倾斜或近距离可能与地形有偏差；相机静止且贴地几何就绪后会恢复贴地显示。2.0（cnrail）的省域预览是例外：分类异色批量线在部分无地形/批量异色渲染路径下贴地几何不可见，`CesiumMap.showProvinceRailway` 对含 `cnrailClass` 的区段固定保留椭球面批量折线，贴地几何仍创建并在 ready 后隐藏，同时保持关闭地形深度测试；0.1 demo/1.0 OSM增强继续按上述规则切换。
- 点击省份后立即显示全屏 `province-loading` 遮罩：“正在加载线路和车站数据…”，带百分比进度条和当前阶段说明。加载卡片已去掉“PROVINCE DATA · 省份数据”眉标；标题与省份名同排放置，省份名在右侧且字号大于标题（电脑端 40 px 对 32 px）。≥960 px 时卡片宽 860 px、内边距 38/40/34 px，标题 32 px、详情 14 px、百分比 22 px、轨道 26/34 px（移动/电脑）、圆点 12 px；窄屏保留较小尺寸。阶段详情（如“正在准备线路数据 / 正在下载线路数据 · 字节数 / 正在解析线路几何 · 进度 / 正在加载地图数据”）现在居中显示在标题下方、进度条上方，颜色仍为主题 `--muted`；百分比仍显示在该行右侧。确定进度条的中央覆盖显示 `barLabel`（线路阶段为当前分省文件名，如 `630000-青海省.geojson`；车站/地图阶段为“车站几何”/“地图瓦片”）的卡片底色标签；进度条填充使用 `--accent`→`--accent-bright` 渐变（不依赖 color-mix，旧 Chromium 也能显示）。地图阶段仍改为 5 点动画（居中、8 px 间距、延迟 0/0.16/0.32/0.48/0.64 s），隐藏百分比。`fetchJson` 使用流式 `ReadableStream` 按 `Content-Length` 报告下载字节；`RailNetwork.loadProvince` 每 500 个 feature 上报解析进度并让出事件循环，随后报告车站数与预览绘制阶段（99%）。下载/解析阶段显示的百分比用 `requestAnimationFrame` 逐帧逼近目标值（只增不减），避免进度回调的突变。车站与线路绘制完成后不再停在第 99% 的进度条：进度条位置切换为 5 个圆点的 indeterminate 动画（5 点居中、间距 8 px，CSS 延迟 0/0.16/0.32/0.48/0.64 s，从左到右循环渐亮渐暗），隐藏百分比数字，文案改为“正在加载地图数据”；同时调用 `CesiumMap.waitForProvinceMap()` 等待相机飞行结束和本轮影像瓦片请求全部落定（Cesium 各影像 provider 的 `requestImage` 被统一包裹计数，含高德/百度/ArcGIS/Bing）；稳定 600 ms 后进入完成态：仍保留 5 点动画，遮罩以 180 ms 淡出后关闭，不再短暂切回 100% 条形进度，避免完成时进度条跳起又瞬间消失。超时 12 秒则显示“地图加载较慢，先进入省份地图预览”并继续进入，避免慢网络卡死。该等待只针对影像瓦片，不因地形服务慢/不可用而阻塞；线路百分比来自真实下载字节与 feature 计数，地图阶段由真实瓦片请求状态驱动。
- 省级地图是简化显示资产：由 `china_province_full.geojson` 兰伯特投影、Douglas-Peucker 简化并保留省界内环（北京/天津等飞地）生成，路径和标签只用于选省，不参与距离、拓扑、车站搜索或存档。澳门特别行政区虽有 65 个线路 feature，但车站数据为 0，未绘制且由 `HIDDEN_START_PROVINCES` 排除；`provinces_index.json` 与其他界面仍保留 33 个省级文件。
- 第二步标题使用 `h2.compact`（22 px）；面板宽度保持 450 px（≤900 px 为 410 px、≤600 px 全宽）。为把纵向空间留给车站名录，省份条高度由 56 px 压缩到 43 px，并收紧新游戏面板头部、标签页、搜索框、结果标题和页脚的内边距；1440×900 下车站名录可视高度由 393 px 增至 463 px（900×800 由 293 px 增至 363 px），可多显示约一行车站。
- 车站名录行高由 66 px 压缩到 43 px（上下内边距 13 → 9 px），省份/市区小字从站名下方移到站名右侧；1440×900 下列表 463 px 高可显示约 10–11 行。直辖市（北京/上海/天津/重庆）不再重复显示市名：`stationRegionLabel` 从 `address` 前导部分解析区/县，显示“北京市 朝阳区”；普通省份仍为“江苏省 · 镇江市”。现有 123 个直辖市车站地址全部可解析出区/县，地址缺失或无法匹配时只显示一次市名，不虚构区划。
- 第一步不再默认选中或加载江苏省；`App.newGame()` 只清空上一省预览（轨道、车站圆点、点选回调）并把相机拉回全国视角，`App.resetProvinceView()` 承担该清理与复位。省份加载失败时停留第一步并提示，便于重试；加载成功后才切换到预览步骤。
- 第二步的车站检索固定限定在当前省份（`StationRepository.search(query, selectedProvince, city)`），城市下拉也只列该省城市；无坐标车站不参与省份检索，因此结果行不再出现“暂无坐标”禁用项。原“全国搜站 / 全部省份”入口移除。
- 省份预览期间地图点选保持可用（`App.armProvincePicking()`）：点击铁路附近位置按 5 km 阈值吸附并直接进入驾驶；点击地图上的车站圆点或站名打开车站线路图弹窗。地图实体 id 使用 `stationKey`（cnrail/2.0/3.0 为 `kid`，0.1 demo/1.0 OSM增强为电报码），点选回调必须通过 `StationRepository.byKey(key)` 按同一主键回查；不能只用电报码 `byCode`，否则 2.0/3.0 车站（kid 与电报码不同，且不少设施没有电报码）点击站名后无反应，无法进入车站始发界面。车站线路图打开时清空地图点选，关闭后恢复；吸附失败只提示并保留预览。
- “地图选点”标签页提供的按钮会收起面板进入全屏选点横幅（沿用 `selectingMap` 状态）；无论面板还是横幅模式，预览地图的点击行为一致。`startMapLocation` 的守卫由“必须已进入选点模式”改为“处于新游戏省份预览且已选省份”。
- 返回省份选择（“更换省份”或关闭面板后重进）会清空上一省的点选回调与车站/线路显示，不保留可误触的旧预览。

### 4.16 世界时钟与昼夜更替

- 顶部菜单栏在 `设置` 和 `视角` 之间新增 `时间`，按钮显示 HH:mm；下拉提供“使用现实时间”“昼夜更替”（右侧打勾）和“时间设置菜单”，头部显示完整本地日期时间。`TimeSettingsDialog.vue` 同时提供两个开关和年/月/日/时/分/秒输入。首次运行或旧设置升级后默认开启“使用现实时间”和“昼夜更替”，因此直接进入游戏就跟随设备现实时钟并自动更替，而不是冻结时间；用户关闭后会保存为显式选择。
- `src/core/time.ts` 的 `GameTime` 与列车物理循环解耦：现实时间每次 tick 直接对齐系统时钟；手动模式开启昼夜更替时按 `APP_CONFIG.time.dayNightCycleSeconds`（默认 24 真实分钟走完一天，即 60×）推进，关闭后冻结。`App.vue` 每 250 ms tick 并把当前值同步给 `CesiumMap.setGameTime`；驾驶暂停、弹窗打开或页面失焦都不会冻结世界时钟。
- 联动规则统一由 `normalizeTimeOptions` / `toggleTimeOption` 实现：开启“使用现实时间”自动开启“昼夜更替”；关闭“昼夜更替”自动关闭“使用现实时间”；只开启“昼夜更替”不会强制现实时间。`loadSettings` 读取旧设置时也做同样校正。
- 现实时间开启时，`TimeSettingsDialog.vue` 的六个时间输入和“现在”按钮全部禁用并显示锁定说明；关闭现实时间后草稿刷新为当前时刻。年份限制在 `APP_CONFIG.time.minYear`–`maxYear`，日期按真实日历校验（含闰年），非法日期不能应用。
- `CesiumMap.setGameTime` 把时间写入 `viewer.clock.currentTime`，并在初始化时启用 `scene.globe.enableLighting` 与 `dynamicAtmosphereLighting`；太阳、月亮和地球光照由 Cesium 根据该时间推导。时间只影响显示层，不写入 V1 存档，也不改变区段、车站、拓扑、动力学或正式数据。
- 近地夜间光照：`enableLighting=true` 还不够。Cesium 的 `lightingFadeOutDistance` 默认是 `π/2 × 地球半径`（约 9,985 km），相机距地小于该值时片元着色器执行 `mix(1.0, diffuseIntensity, fade)`，近地 `fade=0` 会强制全亮，导致夜间地表看起来仍是白天。`CesiumMap.initialize` 已把 `lightingFadeOutDistance` 设为 `0`、`lightingFadeInDistance` 设为 `1`，让驾驶室/近地视角保留太阳方向明暗；这不是关闭或未启用 globe lighting。
- 时间状态保存在 localStorage 的 `timeUseRealTime` / `timeDayNight` / `timeValue` 中；切换开关、应用弹窗和返回主菜单时都会保存当前值。昼夜光照不会改变钢轨、列车、车站等无光照材质的亮度，夜间地面亮度由 Cesium 内置环境项决定。
- 地图选择页不参与昼夜光照：`App.vue` 监听 `screen`/`map`，在 `screen === 'new'` 时调用 `CesiumMap.setDayNightLighting(false)`（关闭 `globe.enableLighting` 与 `dynamicAtmosphereLighting`），进入驾驶后恢复。原因是夜间现实时间（例如 19:00 后）中国区域会整体落在背光面，整块地图变黑，用户无法看清瓦片和线路；世界时钟本身仍照常前进，昼夜更替只影响驾驶画面。

### 4.17 界面主题：深色 / 浅色 / 跟随系统

- 设置新增“界面外观”，可选 `跟随系统`（默认）/ `浅色` / `深色`，保存为 `GameSettings.theme`，在 localStorage 中对应 `theme` 字段；旧设置没有该字段或值未知时回落到 `system`。主题只影响本机界面，不写入 V1 存档，也不改变动力学、拓扑、相机或地图瓦片。
- 设计令牌集中在 `src/theme.css`：`:root` 是深色默认值，`:root[data-theme='light']` 整组覆盖为浅色；`src/main.ts` 在 `style.css` 之前导入，`<html data-theme="light|dark">` 决定实际主题。令牌覆盖基础表面（`--bg`/`--panel`/`--surface-1..5`）、文字（`--text`/`--text-soft`/`--text-dim`/`--muted`）、强调色、语义色、遮罩阴影、复合渐变面板（菜单栏/侧栏/行程栏/卡片/下拉/对话框/加载层/toast）、表单控件、制动控件、地图图例、省份示意图和整页背景。
- 强调色拆成三个角色，避免浅色主题亮绿文字对比度不足：`--accent` 用于文字/描边/图标；`--accent-bright` 用于实心填充背景（主按钮、选中块、状态条）；`--accent-ink` 是填充背景上的文字色。`--accent-soft`/`--accent-faint` 用于半透明选中底，`--accent-line`/`--accent-glow` 用于描边与发光。
- `src/core/theme.ts` 提供 `ThemeMode`、`resolveTheme`、`systemPrefersDark`、`applyTheme`、`applyThemeMode` 与 `SYSTEM_DARK_QUERY`。`applyTheme` 写入 `document.documentElement.dataset.theme`、`style.colorScheme`，并同步 `<meta name="theme-color">`，让原生滚动条、表单控件和输入框随主题切换。
- `App.vue` 挂载时创建 `matchMedia('(prefers-color-scheme: dark)')` 监听：只有 `theme === 'system'` 时，系统外观变化才会重新解析并应用；设置里选择固定浅色/深色后立即应用并持久化，系统外观变化不再影响界面。
- 防首屏闪烁：`index.html` 头部的内联脚本在样式表加载前读取 localStorage 的 `theme` 与 `matchMedia`，先写 `data-theme`、`color-scheme` 和 `theme-color`；因此“跟随系统”时不会先渲染深色再跳成浅色。
- 界面规则（`src/style.css` 与各组件 scoped style）只允许引用 `src/theme.css` 的令牌，不要写死界面颜色。主题切换只改变 DOM 界面层：Cesium 三维影像、地形与昼夜光照、列车/座舱材质与 `RailRenderer` 的原版灰色钢轨属于三维场景渲染，`JunctionMap`/`StationDepartureMap` 的 Canvas 底图与线路配色属于地图数据可视化，都不随界面主题变化；这两个二维地图弹窗的外围工具条、图例、按钮和对话框边界仍会切换主题。`ProvinceMap.vue` 的省级行政区划示意图是纯 UI 矢量图，使用 `--schematic-*` 令牌切换深/浅配色。
- 浅色主题使用中性纯白/灰阶底色（页面、面板、对话框、卡片、下拉和加载层均为 `#ffffff` 或 `#f5f5f5`–`#fafafa` 中性灰，不再带绿色底），绿色只保留在强调文字、描边、按钮填充和选中态上。正文与次要文字进一步加深：`--text #0b0b0b`、`--text-soft #181818`、`--text-dim #272727`、`--muted #4a4a4a`、`--muted-strong #303030`；`--accent` 取 `#35530a`。这些颜色在白色/浅灰表面的 WCAG 对比度均 ≥ 8:1（正文约 19.7:1，`--muted` 约 8.9:1），`--accent-ink` 在 `--accent-bright` 上约 15.3:1。深色主题沿用原视觉。
- 浅色主题下“选择出发位置”的省份预览第二步不再显示全屏地图遮罩：`--map-shade` 在 `:root[data-theme='light']` 中设为 `none`，且 `App.vue` 只在省份选择第一步渲染 `.map-shade`。旧浅色渐变从左侧约 97% 白、37% 处仍约 90% 白过渡到 70% 处 30% 白，相当于给卫星影像盖一层近白蒙版，在对话框周围形成明显白色光晕并妨碍地图选点。深色主题第一步仍保留原压暗渐变；面板边框与黑色投影不变；主菜单、驾驶 HUD 或道岔/车站始发弹窗不受影响。

### 4.18 铁路数据版本：0.1 demo / 1.0 OSM增强 / 2.0 仅车站设施 / 2.0 (cnrail) / 3.0（默认）

- 设置新增“铁路数据版本”，`GameSettings.railwayData: 'formal' | 'enriched' | 'cnrail' | 'cnrailFull' | 'osm3'`，localStorage 字段同名，**默认 `osm3`（3.0）**；旧设置没有该字段或值未知时回落 3.0。选项由 `RAILWAY_DATA_SOURCE_OPTIONS` 统一提供，`formal` 的显示名称是 **“0.1 demo”**，`enriched` 是 **“1.0 OSM增强”**，`cnrail` 是 **“2.0 仅车站设施”**，`cnrailFull` 是 **“2.0 (cnrail)”**，`osm3` 是 **“3.0”**；`isCnrailDataSource()` 同时识别 `cnrail/cnrailFull/osm3`（都使用 cnrail 车站/分类）。该设置决定线路数据来源；2.0/3.0 会把车站数据集切到 `data/cnrail/stations.json`，0.1 demo/1.0 OSM增强继续使用 12306 `stations.json`。不改变拓扑/动力学规则；V1 存档新增可选 `railwayData` 来源字段，3.0 与 0.1 demo/2.0 旧存档不互读（见 4.7）。
- 0.1 demo：`data/geojson/` 正式分省 GeoJSON，即此前全部功能使用的数据。1.0 OSM增强：`data/enriched/`（33 省增强 GeoJSON + FlatGeobuf 副本 + `provinces_index.json`），按 `osm_id` 回查 Overpass 追加 `maxspeed/electrified/voltage/frequency/gauge/usage/service/tracks/railway:ref`；几何、要素顺序、原 8 字段与派生区段 ID 与 0.1 demo 完全一致，V1 存档通用。
- 加载链：`RailwayRepository.loadIndex` 在 1.0 OSM增强下先读正式索引并尝试合并 `enriched/provinces_index.json`（改 `province.file`、原路径存 `fallbackFile`）；`loadProvince` 依次尝试 **增强 FGB（`enriched/fgb/`）→ 增强/正式 GeoJSON → `fallbackFile` 正式 GeoJSON**，任一级失败静默降级。0.1 demo 只读正式 GeoJSON。`fetchBinary` 与 `fetchJson` 共用 20 秒超时和流式下载进度；FGB 解析阶段只上报 0/1，不做增量。
- FGB 反序列化为与 GeoJSON 相同的 FeatureCollection 形状（`src/data/flatgeobufLoader.ts`）；转换脚本 `data/scripts/convert_fgb.mjs` 在序列化前按全部特征属性键并集补 `null`，否则逐特征独有键会整列丢失。运行时仍是整文件下载 + 主线程解码，不使用 HTTP Range 或内置 R-tree。
- 运行中切换：设置变更先持久化。驾驶中（`session.running`）只提示“返回主菜单后生效”，不重建仓库；返回主菜单或非驾驶状态下 `GameSession.setRailwayDataSource` 重建 `RailwayRepository` 并清空已加载省份、派生拓扑、限速/电气化缓存，避免新旧数据混用。1.0 OSM增强索引不可用时保留旧仓库并提示。
- HUD 使用 `currentSpeedLimit()` / `currentElectrification()`（按区段缓存）：1.0 OSM增强显示 OSM `maxspeed`（纯数字或 `none`，超速 1 km/h 变红，仅警示不改动力学）和线路名后的“· 电气化 25kV AC 50Hz”；0.1 demo 没有标签，自然显示“未配置”且无后缀。`gauge/usage/service/tracks/railway:ref` 目前只读入 `RailProperties`，不参与拓扑或界面。
- 2.0 仅车站设施：`data/cnrail/`。`geojson/` 与正式分省文件的几何、顺序和 `osm_id` 完全一致，追加 `cnrail_class / cnrail_tracks / cnrail_id / cnrail_name / cnrail_source / cnrail_tile_type / cnrail_color`；分类来自 cnrail `rail` 矢量瓦片的 HSR/RR/R/F/NONE 与线路 API，并拆出名称含“城际”的 `intercity`，`LINK`/铁路渡轮归 `other`。`cnrail_tracks` 优先取线路 API 的 `lines`，多区段混合时退回瓦片类型的 `2` 后缀。站点 `stations.json` 含分类（station0…station5、stationf1/f2/f5、marshaling_yard1/2、signal_station、facility、depot、coach_yard）、运营路局、电报码、省市区和 `lineIds`；完整 `prev`/`next` 正线相邻站与线路终点方向在 `station_connections.json`（当前不随启动加载，预留），线路元数据/车站序列/里程/设计速度/电气化在 `lines.json`。`GameSession.setRailwayDataSource` 会同时换车站数据集并清空 stationCache；`App.selectProvince` 的省域预览与 `CesiumMap.showProvinceRailway` 按类别着色，双线略宽（实际驾驶轨道 `RailRenderer` 保持原版灰色钢轨，不按类别着色）；省域地图选点面板与车站始发弹窗有类别图例。cnrail 只通过矢量瓦片暴露几何且其几何取自 OSM，为保留精确拓扑、派生区段 ID 与 V1 存档，2.0 仅车站设施复用正式 OSM 几何而不复制瓦片几何；分类按线路名/最近瓦片区段匹配，`cnrail_source` 记录来源；设施只在车站附近 z15 瓦片采集；站点坐标用中文电报码匹配正式车站拟合仿射后转 WGS84。抓取/生成脚本为 `data/scripts/cnrail_common.py`、`crawl_cnrail.py`、`build_cnrail_dataset.py`，缓存 `data/cnrail/cache/` 被忽略；字段、颜色、统计和限制见 `data/cnrail/README.md`。
- 2.0 (cnrail)：`data/cnrail-full/`。基础要素与 `cnrail` 完全一致并按原顺序复制，新增缺失线路要素追加在各省要素末尾，既有区段 ID 不变；仍为 33 省（cnrail 另提供 14 条含台湾省车站的 API 线路，但其 z14/z15 瓦片只有 `water` 图层、没有 `rail` 图层，无法提取线路几何，因此不含台湾省线路）。增量目标为 cnrail z10 名称相对原 OSM 缺失的基础线路名（剔除隧道/桥梁名称）；从 cnrail z14 `rail` 瓦片取几何，经站点校准仿射转 WGS84，与已有 OSM 采样点做 250 m 覆盖率判断：基础覆盖率 ≥ 0.80 认为已有几何不重复添加，< 0.30 整条加入，0.30–0.80 只加入自身覆盖率 < 0.50 的 z14 分段；按 China-GeoData 中国省界裁剪到 33 个省级行政区，每个基础线路/省合并为一个 `MultiLineString` 要素。新要素属性含 `cnrail_class/cnrail_tracks/cnrail_id/cnrail_name/cnrail_source=incremental/cnrail_color` 等，原有 `lines.json`/`station_connections.json` 复制，车站仍共享 `data/cnrail/stations.json`。生成脚本 `data/scripts/build_cnrail_full_dataset.py`，裁剪参考边界 `data/scripts/china_province_full.geojson`（China-GeoData MIT）；清单 `incremental_manifest.json` 记录目标、覆盖率、新增线路。`RailwayRepository.loadIndex` 对 `cnrailFull` 读取 `cnrail-full/provinces_index.json`，索引合并代码保留追加新省级条目的能力（当前数据未使用）；`isCnrailDataSource` 两种 cnrail 均切车站数据集。构建/校验同时覆盖 33 省 `cnrail` 与 33 省 `cnrail-full`。
- 3.0：`data/osm3/`。使用本机可用的全量 OSM 中国 PBF（`/root/HDD/maps/osm/china-latest.osm.pbf`，2025-08-12 快照）重新提取全部在用铁路 way，按 China-GeoData 省界裁剪为 33 省，整体替换 0.1 demo/2.0 的 OSM 几何并重排区段 ID。线路分类先继承 2.0 的 `cnrail_*`（按 `osm_id`+`layer`，否则按线路名继承，source=`inherited`），新线路再按唯一 cnrail API、z10 名称类型和保守名称/类型规则补齐；2.0 中仍未被新 OSM 覆盖的 cnrail 增量线继续追加（source=`incremental`）。数据文件 `osm3/geojson`、`osm3/provinces_index.json`、`osm3/README.md`、`osm3/lines.json`、`osm3/station_connections.json`、`osm3/manifest.json`；车站共享 `data/cnrail/stations.json`。生成脚本 `data/scripts/build_osm3_dataset.py`。3.0 的几何/区段 ID 与 2.0/0.1 demo 不同，新增存档 `railwayData='osm3'` 来源校验。检查页默认 3.0；主应用默认 `osm3`。实际基础 OSM 403,572 个在用 way，裁剪后 402,633 个要素，追加 16 个仍缺失的 2.0 cnrail 增量要素，共 402,649 个要素、2,885,630 个点；相对 0.1 demo 增加 78,015 个要素。拓扑对照（同代码，33 省 code=6101）：3.0 376,263 段/466,721 节点，0.1 demo 299,121 段/372,102 节点；`isolated` 每组率 1.45% vs 1.79%，弱连通分量率 0.73% vs 0.88%，被过滤连接率 2.77% vs 2.72%，属性冲突连接 108 vs 122；绝对断点增加主要来自新增站场/专用线/支线，未发现需伪造联络线的提取缺陷。报告 `data/osm3/topology_report.json`。
- 构建：`vite.config.ts` 复制 `enriched/geojson`、`enriched/fgb`、`enriched/provinces_index.json`、`cnrail/geojson`、`cnrail/stations.json`、`cnrail/lines.json`、`cnrail/station_connections.json`、`cnrail/provinces_index.json`、`cnrail/README.md`、`cnrail-full/*` 以及 `osm3/geojson`、`osm3/provinces_index.json`、`osm3/README.md`、`osm3/lines.json`、`osm3/station_connections.json`、`osm3/manifest.json` 到 `dist/data`，不复制任何 `cache`；`verify-dist.mjs` 检查正式/增强/cnrail/cnrail-full/osm3 各 33 个省级 GeoJSON、增强 FGB 和 cnrail 数据文件存在。检查页现可选择五套线路数据类型，默认 3.0，并注入 `BinaryFetcher` 以支持增强 FGB；检查页的 `dataSources.ts` 与主应用默认均为 3.0，但两者设置独立。

### 4.19 游戏设置窗口：固定标题栏与左上角关闭按钮

- 用户要求：游戏设置窗口的关闭“X”号始终显示在左上角，类似桌面窗口；内容滚动时关闭入口不能移出视野。
- 实现：`SettingsPanel.vue` 顶层改为 `role="dialog"`、`aria-modal="true"`、`aria-labelledby="settings-title"`；关闭按钮移动到标题栏 DOM 顺序最前，补充 `type="button"`、`aria-label="关闭游戏设置"` 和 `title="关闭设置"`，标题包在 `.settings-heading` 中。
- 布局：`src/style.css` 将 `.settings-panel` 改为纵向 flex 容器并禁止整窗滚动，`.settings-header` 不参与收缩；关闭按钮与标题栏左对齐，`.settings-panel .settings-body` 成为独立滚动区（`flex:1; min-height:0; overflow-y:auto; overscroll-behavior:contain`）。`SavePanel` 继续使用原整面板滚动，其他弹窗的 `.panel-header` 不变。
- 验证：8062 + headless Chromium（Chromium 99，1440×900 与 375×667），桌面设置窗 720×810 px，正文 `clientHeight=701`、`scrollHeight=972`；滚动到底后关闭按钮视口矩形始终为 `x=389, y=74, 34×34`，标题栏不再随内容滚动；375 px 下关闭按钮位于 `x=33, y=56`，控制台无错误。`npm test` 34 文件 217 项通过，`npm run build`（含 `verify:dist`）通过。

### 4.20 性能监测显示（开发者选项，默认关闭）

- 用户要求：在开发者选项中提供性能监测开关（默认关闭）；开启后在游戏内渲染界面右上角以灰白色小字显示标签页运行内存、游戏帧率、网络延迟和网络流量速度。
- 设置与持久化：`GameSettings.performanceMonitor: boolean` 默认 `false`，`SettingsPanel.vue` 的“开发者选项”新增“性能监测”开关；`loadSettings()` 只接受布尔 `true`，缺失、字符串、数字等旧值/非法值均回落关闭，避免旧设置意外开启。`settingsVersion` 仍为 2，不新增迁移；该开关只存 `localStorage`，不写入 V1 存档。
- 挂载与布局：`App.vue` 把设置传入 `DrivingHud.vue`；仅当开关为 `true` 且处于驾驶页时，在 `.drive-display` 内挂载 `PerformanceMonitor.vue`，组件绝对定位在渲染区域右上角（桌面 `top: 12px; right: 14px`，≤640 px 为 `8px/10px`），字号 10 px/9 px，固定灰白标签与数值并用深色文字阴影保证卫星底图上的可读性；主题令牌 `--performance-label` / `--performance-value` / `--performance-shadow` 在深、浅主题保持同一灰白色。组件不接收指针事件，不阻挡地图拖动。开启后状态横幅（`.route-status`）下移，窄屏下不与监测文字重叠。
- 生命周期：关闭开关或离开驾驶页时组件卸载，停止 rAF、定时器、PerformanceObserver、延迟探测和中止进行中的 fetch；默认关闭时不挂载、不采样、不发请求。切到后台或锁定标签页时停止采样并放弃本轮流量/延迟窗口，回到前台重新开始。
- 内存：读取 Chromium 的 `performance.memory.usedJSHeapSize`，按 KB/MB/GB 显示，每秒刷新；该接口是当前标签页的 JS 堆占用，不等于整个标签页/浏览器进程的全部物理内存。Safari/Firefox 或隐私策略阻止时显示“不可用”，不估算。
- 帧率：组件用独立的 `requestAnimationFrame` 在约 1 秒窗口内统计真实帧数，显示整数 FPS；这是浏览器交给渲染循环的帧率，不拆分 Cesium 与界面绘制耗时；后台标签页暂停统计。
- 网络延迟：每 5 秒（上一次探测完成后计时）向当前页面 URL 发送带唯一查询参数 `__crts_perf_probe` 的 `HEAD` 请求，`cache: 'no-store'`，以 fetch 开始到收到响应头的耗时作为同源往返延迟，超时 4 秒显示“超时”，离线显示“离线”，HTTP 失败显示“不可用”；不访问第三方测速服务。探测会暂停于后台/离线，恢复在线或回到前台立即重测。
- 网络流量速度：使用 `PerformanceObserver` 汇总 Resource Timing 的 `transferSize`，按约 1 秒窗口除以真实经过时间，显示 B/s、KB/s 或 MB/s；支持 `PerformanceObserver` 时不受浏览器资源缓冲区 250 条上限影响。只统计实际经过网络的下载字节（含响应头，缓存命中不计），不包含上传、WebSocket 或未开放 `Timing-Allow-Origin` 的跨域资源（这些资源可能计为 0）；延迟探测查询参数单独排除，避免监测自身贡献流量。无 `PerformanceObserver` 时退回轮询 `performance.getEntriesByType('resource')`；两者都不可用时显示“不可用”。
- 验证：`npm test` 36 文件、236 项通过（新增 `tests/performance.test.ts` 7 项与存储设置 3 项）；`npm run build`（含 `verify:dist`）通过。8062 + headless Chromium 99（1440×900）：主菜单不挂载监测；设置面板开发者选项中的“性能监测”默认未勾选，开启后 localStorage 保存 `performanceMonitor: true`，进入驾驶后 `.drive-display` 右上角出现四行监测（字体 10 px、灰白色与文字阴影、宽 115 px、距右 14 px）；观测到内存约 92.9 MB、帧率与 SwiftShader 环境一致（0–3 FPS）、延迟首次 422 ms 后 15 ms、缩放触发瓦片加载后流量 0–998.5 KB/s；驾驶中关闭开关后组件立即卸载并保存 `false`。脚本监听的运行时/控制台错误为 0。headless SwiftShader 的三维画面为黑屏且帧率低，仅用于验证挂载、位置、样式、指标更新和开关清理，不代表真实 GPU 帧率；真实移动端未验收。
- 范围：新增 `src/core/performance.ts` 与 `PerformanceMonitor.vue`，修改设置/配置/样式/主题/驾驶 HUD/App、测试和本文档；未修改正式数据、拓扑、动力学、V1 存档结构或 Cesium 渲染逻辑。

### 4.21 地图/地形诊断日志与错误提示

- `CesiumMap` 创建 Viewer 时设置 `showRenderLoopErrors: false`，禁用 Cesium 自带的居中淡红色渲染错误面板（`.cesium-widget-errorPanel`）。`scene.renderError` 仍由应用监听：记录错误堆栈、暂停驾驶，并通过 `MapView` 底部地图服务状态栏提示重试，不再需要点击 Cesium 面板关闭。
- `MapView.vue` 的地图服务状态栏提供“重试地图”“复制日志”“诊断日志/收起日志”与关闭（非致命时）；诊断日志面板是状态栏内可展开的只读 textarea，会随新日志更新。“复制日志”优先调用 Clipboard API，失败时自动展开日志供手动选择复制，按钮短暂显示“已复制/复制失败”。地图初始化/渲染错误使用独立 `mapError` 状态，不会被随后到达的“地形加载中/完成/失败”等状态覆盖，只有用户关闭或重试才清除。
- 新增 `src/core/diagnostics.ts`：只在当前页面内存中保留最近 160 条事件，记录应用启动、Cesium 地图初始化、Cesium World Terrain 开始/成功/失败（含耗时与拒绝原因）、地形瓦片错误（前 20 条）、Cesium 渲染循环中断（含错误堆栈）、window error/unhandledrejection、在线状态，以及地图相关 XHR/fetch 失败的 URL、HTTP 状态与耗时（前 30 条）。`src/main.ts` 在挂载 Vue 前调用 `installDiagnosticCapture()`；Cesium 1.127 的 Resource 在浏览器中优先使用 XMLHttpRequest，因此同时包装 XHR 和 fetch，只观察失败、不改变成功请求。
- 网络日志只针对 `*.cesium.com` 与 ArcGIS Elevation 域名；输出前把 `access_token`/`token` 等查询参数、JWT 和 Bearer 值替换为 `***`。日志包包含 UA、视口、时区、在线状态和页面 URL（脱敏），便于用户把问题反馈给开发者。
- 地形 provider 初始化超时由 12 秒调整为 30 秒；仍保持后台异步加载，失败降级椭球、可显式重试。`App.vue` 不再为地图错误额外弹顶部居中 toast，地图错误统一显示在底部状态栏。
- 边界：诊断日志不落盘，刷新页面即丢失，也不写入 V1 存档；超过上限的旧事件和网络/瓦片错误会被丢弃。这些机制不修复 Cesium 渲染异常本身，只避免它用居中面板遮挡界面并保留可复制的排查信息。

## 5. GitHub Pages 构建与部署

1. 仓库 GitHub Settings → Pages → Build and deployment → Source 必须选择 **GitHub Actions**。不能选择 **Deploy from a branch**（例如 `drive:/`）：分支根目录的 `index.html` 是 Vite 源码入口，直接由 Pages 提供时浏览器会请求 `/src/main.ts`，因路径不存在或 MIME 类型不是 JavaScript 而白屏。2026-11-24 已通过 Pages API 将本仓库从 `build_type=legacy`（`drive:/`）切换为 `workflow`。
2. 推送 `main` / `drive` 或手动运行 `Deploy to GitHub Pages` workflow。
3. workflow 使用 Node 22 和锁文件缓存，执行 `npm ci --no-audit --no-fund` 与 `npm run build`（构建后自动运行 `node scripts/verify-dist.mjs`），上传 `dist`。
4. `base: './'` 让应用可部署在 `/<仓库名>/`，`assets.ts` 通过 `document.baseURI + import.meta.env.BASE_URL` 解析数据地址。检查页位于嵌套路径，使用注入的 `JsonFetcher` 以 `../../data/` 读取，不沿用主应用 BASE_URL。
5. `vite-plugin-cesium` 负责 Cesium Workers/Assets/Widgets 等静态资源；不得只复制 JS 而漏掉这些文件。
6. 自定义 Vite 插件复制 `stations.json`、`provinces_index.json`、`geojson/`、`enriched/geojson/`、`enriched/fgb/`、`enriched/provinces_index.json` 和数据说明，并生成 `.nojekyll`。
7. 不启用历史路由，刷新不存在服务端路由回退问题。`vite.config.ts` 使用多页面输入：主应用 `index.html` 和检查页 `dev/railway-check/index.html`；`railway-check-html` 在 `order: post` 阶段移除注入检查页的 Cesium CSS/JS，检查页自身不依赖 Cesium。
8. 已生成并保留 `package-lock.json`；Actions 使用 `npm ci` 和 setup-node 的 npm 缓存，依赖变化时须同步更新锁文件。
9. 构建后必须直接检查 `dist/index.html` 仍包含 `cesium/Cesium.js`，`dist/dev/railway-check/index.html` 不含 Cesium 标签且资源路径为 `../../assets/...`；再用静态服务器实际打开检查页。`npm run build` 已自动调用 `scripts/verify-dist.mjs` 检查这些条件、33 个分省文件、Cesium 运行时、背景图和 `.nojekyll`。
10. 发布后检查线上 `index.html` 是否引用 `./assets/main-*.js` 且不含 `/src/main.ts`；若仍是源码入口，先确认 Pages Source 没有被切回“Deploy from a branch”。

## 6. Cesium ion Token

Token 集中在 `src/config.ts` 的 `APP_CONFIG.cesiumIonToken`，初始化时赋给 `Ion.defaultAccessToken`。这是纯前端应用的公开运行时配置，不能视作服务端秘密。若更换 Token，需允许 GitHub Pages 域名并确认有卫星影像和地形权限。

## 7. 开发踩坑与必须遵守的约束

| 问题 | 当前处理 / 后续注意 |
|---|---|
| 全国 GeoJSON 约 124 MB，解析可能占 1.5–2 GB | 永远不要把它放进启动流程或默认构建资源；按省加载。 |
| 车站原始坐标含 GCJ-02，Cesium 使用 WGS84 | 禁止二次坐标转换；正式字段已校正。 |
| `MultiLineString` 含多个不连续 part | 每 part 独立成区段，不能只读第一段或全部拼接。 |
| `bridge: 'F'` 在 JS 中仍是 truthy | 必须严格比较 `'T'`，不可 `Boolean(raw.bridge)`。 |
| 经纬度固定差值不是全国统一米制容差 | 节点和吸附均用实际米制距离。 |
| 二维相交不一定连通 | 只按端点位置连接，不把折线中间的几何交叉自动建为节点；仅几何交叉、没有共享端点的线不连接。 |
| 共享端点上的桥隧/`layer` 标签不同 | 不能因此切断正线。原始坐标重合（<0.01 m）且转角≤35°时保留为 `uncertain`；桥隧直连、桥与桥不同层、层差 2–3 也按几何连续性推定。非共享端点继续保守筛选。 |
| 检查页嵌套路径 | 不能用主应用 `dataUrl`（BASE_URL 相对检查页会解析错）；通过 `JsonFetcher` 用 `../../data/`。Cesium 插件会向所有 HTML 注入标签，检查页需在 post 阶段剔除。 |
| WGS84 线路叠加底图 | Esri/OpenStreetMap 是 WGS84，可直接叠加；高德瓦片是 GCJ-02，必须先用 `src/utils/gcj02.ts` 生成显示副本再投影，禁止把未转换线路直接叠在高德底图上（通常偏移数百米）。转换值只用于显示，不得写回区段、车站、拓扑或存档。 |
| GCJ-02 底图视图 | 配线图视图中心、线路、节点、点击命中和底图必须使用同一坐标系；切换不同基准的底图时用逆变换保留真实地理中心。坐标转换不是加密纠偏服务，不能用于正式测量或信号定位。 |
| 道岔配线图与真实拓扑 | `JunctionRequest.context` 是弹窗打开时的显示快照，只能画图/命中选择；不能据此新增行驶出口、判定连通或写入存档。可行驶性仍只由 `connectionsAt`/`drivableExits` 决定。 |
| 道岔图点击与拖动冲突 | 支持滚轮/按钮缩放与拖动平移；拖动超过 3 px 不得触发选线，静止点击按 14 px 命中。相近线路完全重合时使用右侧列表，不能声称图上可分辨。 |
| 列表滚动定位 | 滚动容器需 `position: relative`，否则 `offsetTop` 相对 fixed 背景，会滚到错误位置；道岔列表已修正。 |
| 车站线路图与编号 | 不生成站场/股道编号，也不推断上下行；方向只按地理方位显示。线路名称来自 OSM，无名称时用“未命名线路”。 |
| 车站线路图触发拓扑 | 车站快照只允许局部几何；不要在弹窗里批量调用 `nextBoundary`/`drivableExits`。拓扑已改为按区段/节点惰性计算，但批量遍历整个已加载网络仍会累积成本。 |
| 列车首次移动卡顿 | 旧实现把全网络 `ensureAttachments` 建在首个 `nextBoundary` 上；5 省 45,380 区段实测约 1.2 s，正好卡在速度从 0 变正的第一帧。现改为按区段/节点惰性计算，加载省份只失效缓存；首次移动的局部拓扑查询合计约 16 ms。 |
| 车站线路图拖动与选线 | 拖动超过 3 px 不得触发选线；点击按 14 px 命中，缩放以光标为锚点，平移按像素/比例换算。 |
| 车站图高德底图与坐标系 | 车站线路图与道岔图均使用高德卫星/街道 GCJ-02 瓦片；WGS84 线路必须先生成 GCJ-02 显示副本再投影，车站标记、点击命中和视图中心同坐标系。不得把未转换线路叠在高德底图上，也不得把显示坐标写回正式数据。 |
| 驾驶 HUD 会挡住地图拖动 | `.driving-ui` 根节点必须保持 `pointer-events: none`，只给菜单、控制卡、行程栏和弹出层设置 `auto`；`.drive-display` 不得接收指针。窄屏抽屉打开时若再打开顶部菜单，先关闭抽屉，否则顶部下拉会落在抽屉层叠上下文之后。 |
| Cesium `PINCH_MOVE` 类型与实际负载不一致 | d.ts 标注为 `TwoPointMotionEvent`，运行时实际为 `{ distance, angleAndHeight }`；固定视角捏合使用 `distance.startPosition.y` / `endPosition.y` 的比值缩放，不能按 `previousPosition1/2` 读取。 |
| 在 `v-if`/`v-else` 链中插入组件 | 新增弹窗若插在 `StartMenu`/workspace 与 `DrivingHud` 的 `v-else` 之间，会破坏条件链，导致开始页也渲染驾驶 HUD；弹窗必须放在整条 `v-if`/`v-else-if`/`v-else` 链之后。 |
| 多页面构建 | `vite.config.ts` 必须同时列出主应用和 `dev/railway-check/index.html`；只加 HTML 不加 rollup 输入不会产出检查页。 |
| 倍速直接乘物理 `dt` | 会改变动力学积分和事件判定；应放大累加器并继续按 1/60 s 固定步长 tick，限制每帧最大步数，切速清空积压。 |
| 同名线路不代表同一要素 | 去重使用 osm_id + layer，不按名称删除。 |
| 车站和 OSM 线路无外键 | 每次选站动态求最近线段，失败要明示；不得虚构关联字段。 |
| 无坐标车站 | 独立标记、只检索，不上图、不选为出生点。 |
| 大量轨枕 Entity 会造成渲染压力 | 使用批量 Primitive 和数量/距离上限。 |
| 地形采样异步且可能失败 | 采样集中管理、缓存、分批；不要在每帧物理循环中请求。 |
| 帧率会直接改变列车速度 | 物理采用固定步长和帧差上限，渲染只读取状态。 |
| 相机 `lookAt` 会改变相机参考框架 | 自由飞行前先恢复 `Matrix4.IDENTITY`，跟随期间保留用户朝向。 |
| 在 `lookAt` 后直接写入世界坐标导致相机抽搐 | `camera.position` 使用当前参考系坐标；世界坐标修正值必须先用 `worldToCameraCoordinatesPoint` 转换，不得直接赋值。 |
| GitHub Pages 子路径和中文文件名 | 使用相对 base 和标准 URL 编码，不拼接硬编码根路径。 |
| GitHub Pages 白屏 | Pages 必须从 Actions 的 `dist` 发布；若来源是分支根目录，页面会引用 `/src/main.ts` 并以 404/MIME 错误显示空白。`npm run build` 的 `scripts/verify-dist.mjs` 会拒绝这种产物；发布后核对线上 `index.html` 含 `./assets/main-*.js`。 |
| Actions 的 npm 缓存通常要求 lockfile | 已提交 `package-lock.json`，使用 `npm ci` 并启用 setup-node 的 npm 缓存；依赖变化时同步更新锁文件。 |
| 浏览器关闭时 IndexedDB 异步保存不可靠 | 周期自动保存、后台保存和手动导出共同保障。 |
| 全屏背景裁切 | 背景图固定 `inset: 0`，1518:1154 原图用 `cover` 居中裁切；边缘可能被裁掉，这是铺满屏幕的预期结果，不是失真。 |
| 主界面不创建三维地图 | 主菜单不要挂载 `MapView`/`viewer`；首次进入新游戏或读档时才 `ensureMap()` 挂载并等待 `ready`。返回主菜单也不销毁 Viewer，直接复用。不要在菜单预创建或预热 Viewer，也不要在 `MapView` 挂载前调用 `CesiumMap` 的相机/车站/轨道方法。 |
| `publicDir: false` 下的静态媒体 | 开发由 Vite 根目录静态服务提供；构建需在 `railwayData.closeBundle` 复制 `media/` 到 `dist/media`，运行时用 `mediaUrl()` 解析子路径。 |
| 世界时钟与物理暂停 | `GameTime` 是独立世界时钟，不随 `session.paused` 或弹窗暂停；现实时间必须如此，手动昼夜更替也沿用同一时钟。不要让暂停逻辑间接冻结 Cesium 的太阳/月亮。 |
| 时间开关联动 | 开启现实时间必须同时开启昼夜更替；关闭昼夜更替必须同时关闭现实时间。菜单、弹窗和 localStorage 读取都走 `normalizeTimeOptions`，不要在单个组件里另写一套判断。 |
| 现实时间与手动时间 | 现实时间开启时禁止编辑年月日时分秒；关闭后必须把草稿刷新为当前时刻，避免应用时跳回打开弹窗时的旧时间。 |
| Cesium 三维高德瓦片 | 高德瓦片按 GCJ-02 索引，直接使用标准 Web Mercator 会偏移约 500 m。必须通过 `gcj02ImageryProvider.ts` 在本地把 WGS84 输出瓦片从 GCJ-02 源瓦片重采样，不能只改 URL 或把未转换影像直接叠在 WGS84 线路上。 |
| 三维 GCJ-02 自定义 tiling scheme | 自定义 `WebMercatorTilingScheme` 必须同时保持索引、地理矩形和原生纹理坐标一致，Cesium 内部地表渲染对不一致很敏感。本实现保留标准 scheme，只在 `gcj02ImageryProvider.ts` 中替换影像内容；不得在未做真实浏览器回归时改用自定义 tiling scheme。 |
| 地图瓦片来源切换 | 设置变化只应调用 `CesiumMap.setMapTiles` 增删影像层；Bing 失败回退高德时要保留明确提示，切回高德时必须清除旧失败信息。地形与影像加载互相独立，影像选择不写入存档。 |
| 界面颜色与主题 | 界面规则只能引用 `src/theme.css` 的语义令牌，禁止在 `style.css` 或 scoped style 中写死深色色值；否则浅色模式会残留深色块。新增面板/弹窗时必须同时检查深色与浅色。 |
| 强调色对比度 | 浅色主题不能用亮荧光绿作正文/图标色。文字与描边用 `--accent`，实心填充用 `--accent-bright` + `--accent-ink`；不要把同一个令牌同时用于两种角色。 |
| 主题首屏闪烁 | `index.html` 内联脚本必须在样式加载前按 localStorage + `matchMedia` 写入 `data-theme`；`App.vue` 只在挂载后补应用和监听，不能只靠 Vue 挂载后才设置。内联脚本读取的设置键 `crts-settings` 与主题字段必须和 `src/core/storage.ts` 的 `SETTINGS_KEY` / `GameSettings.theme` 保持一致。 |
| 跟随系统与固定主题 | 系统外观变化只能影响 `theme === 'system'`；固定浅色/深色时 `matchMedia` 事件必须被忽略。切换设置后立即应用并写入 localStorage，不要要求刷新页面。 |
| 三维/二维地图配色 | Cesium 影像与光照、列车/座舱材质、轨道颜色、`JunctionMap`/`StationDepartureMap` 的 Canvas 底图与线路配色属于地图数据可视化，不随界面主题切换；不要为浅色模式给卫星底图叠加浅色蒙版或重画线路。 |
| 1.0 OSM增强 FGB 列集合 | FlatGeobuf 列集合由特征集推导，逐特征独有键会整列丢失；转换前必须按全部特征属性键并集补 `null`。运行时把 `null` 当 `undefined`，不得据此判断标签存在。 |
| 铁路数据版本切换 | 驾驶中只保存设置并提示“返回主菜单后生效”，不得原地重建 `RailwayRepository`：旧仓库仍有位置、拓扑和 HUD 缓存。切换必须重建仓库并清空已加载省份、边界/出口与限速缓存；cnrail 还会重建车站数据集并清空 `stationCache`；1.0 OSM增强索引不可用时保留旧仓库并提示。 |
| 1.0 OSM增强数据缺失 | 构建必须复制 `enriched/geojson`、`enriched/fgb`、`enriched/provinces_index.json`，否则 `verify-dist` 失败；运行时逐级回退正式数据，不得让增强数据缺失阻断启动（默认 3.0，不受影响）。 |

## 8. 数据检查结果

2026-11-01 使用现有 Python 执行：

```bash
D:/APPS/miniconda3/python.exe data/scripts/verify_outputs.py
```

结果：全部通过。

- 有坐标车站 2,879 条，无坐标 525 条。
- 电报码重复 0，字段缺失 0，坐标越界 0。
- WGS84/GCJ-02 偏移中位 543 m，最大 677 m。
- 分省 GeoJSON 33 个，Feature 合计 324,634，省份标注一致。
- 全国合并文件 Feature 324,045，几何均为 MultiLineString。
- 原始数据未作任何修改。

### 构建与静态部署验证

2026-11-01 使用便携版 Node 22.14.0 / npm 10.9.2 实际执行：

- `npm install`：成功，生成 `package-lock.json`。
- `npm run build`：`vue-tsc` 类型检查和 Vite 构建通过，成功生成 `dist/`。
- `npm test`：3 个测试文件、7 个 Vitest 用例全部通过。
- `dist/` 共 414 个文件，约 136.48 MB；包含 33 个分省 GeoJSON 及完整 Cesium Workers/Assets/Widgets，不包含 `data/cnrailway.geojson`。
- 使用同一个 Python 静态服务器直接托管 `dist/`，浏览器验证开始页、Cesium 初始化、新游戏面板、搜索“广州南”、选择 `IZQ 广州南` 并进入驾驶 HUD 均成功，浏览器控制台无错误。
- 上述验证针对本地静态部署产物，不等同于已在远程 GitHub Pages 实际发布。

### 2026-11-02 桥隧拓扑修正、倍速与检查页验证

- `npm test`：12 个测试文件、63 项全部通过；新增 `railway-check.test.ts` 3 项、20× 时间推进 1 项、桥隧/层级共享端点 1 项及既有拓扑回归。
- `npm run build`：`vue-tsc` 与 Vite 多页面构建通过；主页面仍注入 Cesium，检查页产物 `dist/dev/railway-check/index.html` 不含 Cesium 标签，资源为 `../../assets/...`。
- 开发服务器 + headless Chromium：检查页自动加载江苏，显示 9,839 区段、1,728 个断点组、280 条被过滤连接、桥 2,930 / 隧 76、弱分量 100、最大分量 9,470；打开红色断点详情、切换被过滤连接、加载 5 个省级数据集后断点 1,728 → 1,660、弱分量 100 → 91；控制台无应用错误。
- 同一生产构建通过 Python 静态服务器实际打开检查页并加载成功；`dist/index.html` 仍包含 `cesium/Cesium.js`。
- 主应用 + headless Chromium：南京南进入驾驶，HUD 显示 1×/5×/10×/20×，选择 20× 后运行时间按倍速推进；headless SwiftShader 有 WebGL 警告和黑屏，未作为视觉验收。
- 江苏正式数据未修改；本轮只改派生拓扑、会话倍速、检查页和文档。

### 2026-11-03 目录更正与 WGS84 底图

- 用户确认目录应为 `dev/railway-check`，已用 `git mv` 从 `dev/raliway-check` 重命名，并更新 Vite 入口、302 跳转、设置链接、测试导入和全部文档；旧路径不再存在。
- 检查页从自制的等距经纬度画布改为标准 Web Mercator（EPSG:3857）。新增 `basemap.ts` 和 `mercator.ts`；街道使用 Esri World Street Map，卫星使用 Esri World Imagery，均为无密钥的 WGS84 Web Mercator 瓦片，直线叠加 WGS84 线路/断点，不做 GCJ-02/BD-09 纠偏。CARTO 公共瓦片实测出现 “API KEY REQUIRED” 水印，已放弃。
- 新增底图切换（街道/卫星/无）、暗色遮罩、瓦片归属、加载失败提示和深色网格回退；瓦片缓存上限 480，离开页面后停止重绘。
- `npm test`：13 个文件、67 项通过；新增 `mercator.test.ts` 覆盖经纬度往返、极区截断、米制比例、瓦片级别和 Esri URL。
- `npm run build` 通过；`dist/dev/railway-check/index.html` 仍无 Cesium 标签。headless Chromium 实测街道、卫星和无底图三种模式，江苏线路、断点与底图空间对齐，控制台无应用错误。

### 2026-11-09 检查页高德底图与车站标注

- 检查页底图改为高德普通（style=8）和高德卫星（style=6），使用共享 `BasemapTiles`；线路、断点、候选连接、最近线路和车站只在绘制显示副本时从 WGS84 转 GCJ-02，网格/底图统一使用 GCJ-02 显示坐标，详情、导出 JSON 和鼠标 WGS84 读数保持 WGS84。
- `StationRepository` 增加可注入 `StationJsonFetcher`，检查页读取 `../../data/stations.json` 的 2,879 个有坐标车站；新增 `stationLabels.ts`，过滤无效坐标、截断站名并提供 12 级阈值。
- `RailwayMap` 在瓦片级别 ≥12 时绘制车站白色标记和深色站名标签，按候选位置做简单防重叠；“车站标注”可关闭，车站加载失败不影响线路/断点检查。省域适配视图不显示车站，选中南京附近断点放大到 13 级后可看到“南京”“南京南”“中华门”等站名。
- `npm test`：18 个文件、90 项通过；新增 `station-labels.test.ts` 3 项。`npm run build` 通过；dev 和生产构建检查页实际加载高德普通/高德卫星、断点、站名，控制台无应用错误。
- 正式数据未修改；底图瓦片和车站标签只用于显示，不参与距离、拓扑、存档或修复判定。

## 9. 当前已知边界（不是已完成能力）

- 陡坡牵引辅助是针对异常地形坡度的游戏辅助，4,000 kN 总力上限高于当前编组整列重力，因此有限坡度不会先因力上限失去补力；但极端坡度下的牵引力/等效黏着没有真实机车物理意义，也不代表真实铁路可爬。不修正线路数据或真实纵断面，也不提供坡中停车/驻坡补偿。辅助复用已有坡度输入，采样滞后仍存在。坡顶恢复满柄常规牵引后仍会按原动力学加速，退出延时不额外推车；倒滑恢复时阻力有利于止退，瞬时减速可略大于目标 0.15 m/s²。HUD 的“黏着不足”仍表示常规黏着限制，手动撒砂判断与计时独立。

- 程序化轨旁设施只作驾驶参照，不是实测站场；接触网仅限南京南京沪高铁样板范围。轨面仍来自地形顶点插值，桥梁未获得真实桥面高程，隧道未裁切地形/建洞体；驾驶室不再随地表抬升，真实纵断面缺失时可能穿地形。OSM2World 建筑生产与外部场景包尚未接入；高倍速/慢网可能超出已就绪近景，手机性能和长期运行仍待验证。

- 派生拓扑基于几何端点近似，不包含真实道岔联锁、信号、站场股道或调度。2026-11-02 已修正“共享端点仅因桥隧/层级标签不同而切断”的误断，但标签相同或坐标重合仍不证明物理连通；原始缺口或没有共享顶点的几何交叉不会自动补连，不能据此保证全国任意路线连续可达。
- 检查页是只读 2D Canvas + 高德栅格底图诊断：底图只是空间参考，不显示立体桥梁、隧道洞口或真实纵断面；断点分组、100 m 邻近线路和弱分量均为几何启发式。江苏加载后仍有 1,722 个几何孤立端点，未逐个核验；其中可能包含真实站场尽端、支线终点、>2 m 原始缺口或省界断点。
- 检查页加载邻省后本次会话不卸载，后续分析会继续使用已加载数据；不加载邻省时省界断点可能误报。检查页未实现断点聚合/聚合展开，省域缩放下标记可能重叠；触摸缩放和超长省份性能未验收。
- 检查页底图依赖高德普通/卫星在线瓦片（GCJ-02），离线或服务不可用时显示提示并回退到深色网格；未内置离线瓦片缓存，也没有离线车站标注。底图与车站显示转换只做显示，不参与距离和拓扑计算。车站只在瓦片 ≥12 级且 `车站标注` 开启时显示；标签防重叠会主动跳过部分站名，密集站场需继续放大。
- 道岔配线图使用高德卫星/街道在线瓦片（GCJ-02），底图失败时仍显示 WGS84 配准后的线路；弹窗支持滚轮/按钮/双指捏合缩放（初始适配的 0.4–40 倍）、拖动平移和复位，但没有离线瓦片包。附近区段快照限制为节点周围 2 km、最多 320 条，候选预览最多 2 km，超出范围的股道不会显示。
- 高德底图是 GCJ-02，显示用的转换坐标不参与拓扑、距离、出发位置或存档；底图偏移校准来自公开转换公式，并非官方测绘服务。底图不可用时线路仍可缩放/平移和选线，但用户会失去道路/影像参考。
- 道岔图上的线路点击只按屏幕距离吸附到已有候选，不能从底图或邻近股道创造新连接；两条候选线完全重合时图上难以区分，需用右侧列表。底图和箭头是几何提示，不代表真实联锁、信号开放、股道编号或现场可通行。
- 省级行政区划图是显示用简化资产（China-GeoData MIT，兰伯特等角圆锥投影 + Douglas-Peucker 简化，保留省界内环），默认缩放 2.0 倍并偏向东中部，支持 1–8 倍滚轮/按钮/双指缩放和单指拖动平移；与正式行政边界存在几何偏差，不能用于测量、距离或边界判定。主图未绘制澳门，海南仅保留主岛，南海诸岛/九段线未作插图；台湾因无车站数据显示为灰色不可选。窄屏地图标签会缩小，主要依靠下方 3 列快速列表选择；未实现双指旋转或惯性滑动。触屏长按省份不会弹出车站数读数。加载进度中的下载与解析为真实字节/feature 进度，但“绘制预览”阶段以 99% 表示，无法细分 Cesium 图元绘制进度，也不能取消加载。
- 车站名录中的直辖市“市 + 区/县”由 `address` 文本前导部分解析，并非独立区县字段；当前 123 个直辖市车站均可解析，但地址格式变化或缺失时会回退为只显示一次市名。不在搜索、存档或拓扑中使用该解析结果。
- 车站始发没有官方正线/侧线、站场、股道或信号数据：线路快照只列车站 1.5 km 内最近 240 条 OSM 区段，最近线路不一定是正线；线路重叠时图上可能难以区分，需要放大或改用最近线路快捷出发。
- 上行/下行无法从数据判定，界面只显示地理方向（如“向东北”），不声称真实行别；方向只决定初始朝向。
- 车站线路图依赖高德卫星/街道（GCJ-02）、百度街道（BD-09MC）和 ArcGIS 街道（WGS84）在线瓦片，离线或服务不可用时保留已配准的线路并提示；未内置离线瓦片包，也没有股道/站台标注。支持单指拖动平移和双指捏合缩放，未实现双指旋转、惯性滑动或双指单独平移。
- 三维地图默认使用高德卫星在线瓦片，依赖 `webst`/`webrd` 服务；可选百度卫星（`maponline*.bdimg.com`，BD-09MC 配准）、ArcGIS 卫星（`server.arcgisonline.com`，WGS84）和 Bing；离线或服务不可用时显示基础地球并提示，不内置离线瓦片包。带路网选项由 style=6 卫星底图 + style=8 透明道路/标注叠加层组成，两层都依赖在线服务；Bing 仍经 Cesium ion，连接超时（12 秒）会自动临时回退高德卫星。
- 百度瓦片使用百度自有金字塔（zoom z 分辨率 2^(18-z) m/px，x 自本初子午线、y 自赤道），与标准 2^z Web Mercator 完全不同；2026-12-04 已按百度瓦片下载器（`scale = 2^(18-z)`）与火星科技 Leaflet 插件交叉验证，并在 8062 + headless Chromium 中实图确认青海百度街道瓦片与线路对齐。百度域名仅 `maponline0`–`maponline3` 可解析；z19 需要 5×5 源瓦片拼接，故 `BD09_TILE_MAX_ZOOM` 取 18（3×3 以内）。百度对非浏览器/高频请求可能返回空白占位瓦片，表现为地图发白或出现深色条带，属服务端行为，应用侧只在单块输出瓦片内容忍部分源瓦片失败。
- 三维高德 GCJ-02 配准采用每瓦片局部平移近似：10 级以下直接使用同索引源瓦片（最多约 2 px 偏差），10 级及以上按瓦片中心重采样，瓦片内部残差远小于一个高缩放像素。百度 BD-09MC 不使用同索引快路径，所有级别都按目标瓦片四角映射到百度网格后拼接源瓦片（y 行需要翻转），瓦片内部残差远小于一个高缩放像素。两者都不是官方测绘纠偏服务，不应用于正式测量、信号定位或安全决策。
- 本地 Canvas 纠偏会增加每个输出瓦片的源图加载和解码开销（高缩放通常 1–4 张源瓦片，源图缓存 192 张），并在极弱设备上占用额外内存；影像瓦片错误不会阻断驾驶，但可能暂时显示基础地球或上一级影像。
- 30×/50× 倍速下坡度采样、邻省预载和自动保存按真实时间节流，长距离高速行驶时地形坡度滞后；倍速不改变动力学模型和真实铁路纵断面边界。50× 受每帧 300 步、最大 100 ms 帧差限制，低于 10 fps 时不能保持满速。
- 失焦/切后台不自动暂停驾驶（2026-11-15 起）：`window.blur`/`document.hidden` 只释放按住的牵引增减、空格制动和鸣笛，牵引级位保留；`P`/`Esc`、设置/操作说明/存档弹窗、分岔、线路中断和 Cesium 渲染错误仍会暂停。标签页被隐藏或被浏览器判定为完全遮挡时，浏览器会暂停 `requestAnimationFrame`，物理循环停在原处，返回后按单帧最大 100 ms 继续，不补算后台时间；若窗口仍可见（例如并排显示或仅失去焦点），列车会按当前牵引级位继续运行。后台节流策略由浏览器决定，应用没有后台定时补算。
- 显式省份邻接表辅助预载，不代表真实跨省铁路路径；省界实际续接仍以原始共享位置为准。
- 拓扑缓存按需回填：加载省份会清空已缓存的边界/出口，首次查询某区段或节点时再计算。首次移动不再有全网络同步重建，但省份 GeoJSON 解析和首次局部节点出口扫描仍在主线程执行；没有 Web Worker 或后台拓扑线程。
- 已加载省份会保留在当前会话内；`maxCachedProvinces` 参数尚预留，未实现内存压力下的自动卸载。
- 地形高程不等于真实铁路纵断面，桥梁和隧道高程也未做专用模型。
- 编组采用固定演示车辆参数；存档保留编组字段，但尚未开放不同车型和编组编辑器。
- 鸣笛使用 Web Audio 合成，不依赖外部音频文件；后续可在 `audio.ts` 替换机车专属音效。
- 第一版没有真实车辆模型、站房、站台、真实空气制动和限速报警，符合需求范围。
- 驾驶界面是固定位置的 HTML/CSS 覆盖层，不是可拖拽窗口；顶部菜单和左侧控制栏不支持自定义排列，窄屏改为抽屉。顶部菜单未实现 macOS 的完整键盘导航（方向键、全局菜单快捷键），只支持鼠标/触摸点击、打开后悬停切换和 Esc 关闭。
- 驾驶室已改为程序化三维座舱，但不是精确车型内饰；仪表/手柄随侧栏控制更新，未实现直接点击三维手柄、头部自由转动或真实悬挂。窄竖屏会裁掉部分侧向仪表；外部车型仍是长方体占位。沿用地形/卫星影像，站房与桥梁等不会成为真实立体场景，轨道高程和连通性仍受前述数据边界影响。
- 第三人称后方/前方视角是纯几何跟随：后方在车头后上方 30°、相对车头高 150 m，默认朝向车头；前方在车头前上方 30°、同样高 150 m，默认位置与后方关于车头对称、朝向与车头相反。两者共享左键/单指拖动只改变朝向、不改变位置（向右拖看右、向下拖看下），以及滚轮/双指捏合在 20–1500 m 间调整高度并同步改变水平距离、不改变朝向；每次进入恢复各自默认高度、位置和朝向。视线转向后列车可能离开画面，这是“只旋转镜头、不移动位置”的预期结果。两种视角都使用 50° 竖直视场，广角透视强于驾驶室/自由视角；相机不做地形遮挡、隧道或陡坡避让，车头高度取自当前区段采样高程；急转弯时朝向直接跟随车头，不做平滑过渡；触摸端已支持双指捏合缩放（只调整高度/位置，不旋转）；没有双指旋转或平移手势。
- 早期静态浏览器验证处于 `hidden` 状态。启动修复后已在可见开发浏览器确认进入广州南驾驶、物理时间和里程推进、牵引与制动输入有效，并在本次观察中推进约 166 米；不代表持续驾驶通过。地图选点、换向、分岔、保存恢复、导入导出及长时间稳定性仍待完整回归。
- 2026-11-02 全国自由驾驶 demo 已修复共享顶点续接、编组历史、倒车、分岔回调、暂停及存档事务等问题；`docs/PROJECT-AUDIT-2026-11-01.md` 是历史审查，不代表这些项目仍全部未修。当前验收与限制见 `docs/DEMO-ACCEPTANCE-2026-11-02.md`。
- Demo 练习为任意地点累计行驶 1 km 后停稳，不包含站间导航、时刻表或真实限速。邻近车站距离明确为直线距离，不作为前方到站承诺。
- 全国数据可选不等于每个任意方向都可连续通行。新疆真实几何检查在 1,123.225 m 遇到孤立端点，最近其他铁路约 4.697 m，超过 2 m 容差，不擅自补线。
- 主界面背景使用用户提供的单张静态铁路示意图（`04-trunk-lines.png`，我国铁路干线的分布），只作装饰，不代表当前路网、时刻或拓扑；图片随构建打包，离线可用，但不会随正式数据更新。
- 主界面背景为单张图全屏 `cover`，按原图比例居中裁切；左侧保留横向深色渐变，移动端使用更重的暗色遮罩。
- 主界面不再创建 Cesium Viewer，首次“新游戏/继续游戏/读档”才会挂载并初始化，期间显示“正在初始化三维地图…”；这是一次性冷启动，网络慢或设备弱时可能停留数百毫秒到数秒。返回主菜单保留 Viewer 继续渲染（不销毁，便于复用），所以第二次进入没有冷启动。生产构建的 `Cesium.js` 仍由 `vite-plugin-cesium` 在页面加载时注入，主菜单节省的是 Viewer/场景、渲染循环、影像/地形请求，不是 Cesium 运行时脚本本身的下载。
- 首次进入新游戏时 Viewer 与省份线路数据并行初始化；选择省份会等待地图就绪后才绘制省级预览，因此“正在准备地图预览”可能比数据下载停留更久。地图初始化失败时停在当前页面并保留“重试地图”入口，不会带着未初始化的地图进入驾驶；`ensureMap()` 返回 false 时各入口会提示而不继续。
- 新游戏两步流程中，省份预览地图的单击会直接吸附出发（5 km 内无线路则仅提示，不进入驾驶），没有额外的二次确认；缩放/平移使用拖动，不会触发选点，但快速单击地图仍可能误触发。省份网格不显示无坐标车站，省份检索也不包含 `pending_stations`。已有省份数据在会话内累积，切换省份只是新增加载，不会卸载旧省数据。
- 三维车站站名标注只覆盖 `stations.json` 的有坐标记录：驾驶时仅创建 20 km 内最多 120 个实体，14 km 内最多 60 个不重叠标签；省域视图和密集站场会主动隐藏部分站名，因此不能据此判断站场全貌。标签高度为地形表面上方 30 m（`RELATIVE_TO_GROUND`，地形未加载时按椭球面），不代表站台、股道、行别或信号；标签屏幕防重叠投影复用 `globe.getHeight` 的当前已加载地形高度，地形瓦片未加载区域可能出现短暂投影偏差。站名统一补一次“站”，字号 16 px；圆点与站名共用同一距离透明度带，接近 14 km 时二者同步淡出。相机后方和屏幕外的站点不显示标签；标签防重叠以估算字宽为准，边缘可能有数像素误差；按 2 km 位移刷新在 50× 高速驾驶时可能出现短暂标签更新延迟。
- 世界时钟独立于列车物理：`GameTime` 按真实时间推进，现实时间严格跟随系统时钟，手动昼夜更替按 60×（24 真实分钟一天）；暂停、打开设置/时间弹窗或失焦都不会冻结。关闭昼夜更替只冻结时钟，不代表关闭 Cesium 光照。
- Cesium 昼夜光照只作用于地球影像/地形、天空和太阳/月亮；钢轨、列车、车站等使用无光照材质，夜间不会同步变暗。夜间地面亮度由 Cesium `enableLighting` 的内置环境项和地面大气共同决定，不是绝对纯黑；不模拟真实天文、月相、时区偏移或日落色温；模拟倍速也不会额外加快世界时钟。
- 时间设置保存在 localStorage，不写入 V1 存档；同一浏览器内的所有行程共享世界时钟，读档不会恢复存档时的时刻。默认跟随设备本地时区（用户所说的“现实北京时间/设备时间”）；设备时区不是 Asia/Shanghai 时，显示和光照按设备时区解释，切换系统时区后随之变化。
- 界面主题偏好同样只保存在本机 localStorage，不写入 V1 存档，也不随浏览器/设备同步；换设备或清除站点数据后回到“跟随系统”。没有手动自定义强调色、高对比度模式或为地图单独设置主题的入口。
- 主题只切换 DOM 界面；三维影像/地形/光照、列车与座舱材质、二维地图 Canvas 的底图与线路配色保持数据可视化原样。浅色模式下卫星底图和线路仍使用高对比暗色叠加，这属于地图可读性取舍，不是遗漏。
- `prefers-color-scheme` 由浏览器/操作系统提供；不支持该媒体查询的旧环境按深色处理。跟随系统只响应系统外观变化，不探测省电模式或强制深色网站设置。

## 10. 后续开发流程

1. 先读本文件和 `data/README.md`，再读相关模块。
2. 不修改正式数据字段、坐标和含义；派生信息只放内存或独立存档。
3. 修改物理时保持其不依赖 Cesium/Vue，并补 Vitest。
4. 修改数据结构时更新存档版本及迁移/校验，不让错误导入覆盖有效存档。
5. 修改部署配置后检查仓库子路径、中文 GeoJSON URL 和 Cesium 静态资源。
6. 修改 UI 后实际测试：开始新游戏、车站出发（线路图缩放/平移、点线、方向、最近线路快捷出发）、地图选点、牵引/制动/换向、分岔（道岔图缩放/平移/点线/复位）、保存恢复、导入导出；倍速改动需至少检查 1×、30× 与 50× 的模拟时间推进。
7. 修改拓扑或断点规则后，运行 `npx vite-node scripts/railway-diagnostics.ts <adcode>` 并打开 `/dev/railway-check/` 对照红色/橙色断点和真实数据；修复必须区分“规则误断”和“原始 OSM 缺口”。
8. 完成后在下方更新日志追加日期、变更和验证结果；发现新限制同步更新第 9 节。

## 11. 更新日志

### 2026-11-01 — V1 首次开发

- 建立 Vue 3、TypeScript、Vite、CesiumJS 静态工程和 GitHub Pages Actions。
- 接入全国车站、分省索引与 33 个分省 GeoJSON 的按需加载。
- 实现站名/全称/电报码/旧称搜索、省市筛选、pending 禁用、车站与地图选点吸附。
- 实现 MultiLineString 全量解析、国铁过滤、分层端点拓扑、连续区段续行和主动分岔选择。
- 实现双钢轨、批量轨枕、地形高程、坡度、浅绿机车、深绿车厢与曲线编组跟随。
- 实现固定步长动力学、牵引曲线、制动 4 秒施加/释放、惯性、阻力、坡道、换向、鸣笛、黏着和撒砂。
- 实现第三人称相机、完整中文黑白 HUD、开始页、选区选站、设置和响应式布局。
- 实现 IndexedDB 自动/手动存档、恢复、删除、V1 JSON 导入导出和 localStorage 设置。
- 增加几何、动力学、存档校验 Vitest 用例。
- 正式数据自检全部通过；便携版 Node 环境下构建、7 个 Vitest 用例及 `dist/` 静态浏览器基础流程验证通过。
- 代码复查修正：列车朝向回调返回 Quaternion、运行中按里程增量绘制轨道、无 lockfile 的 Actions 安装方式、初始化失败时安全销毁 Viewer。
- 静态审查修正：Viewer 创建前访问 terrainProvider 的启动阻断、恢复存档立即预载邻省、路线历史随存档恢复、换向保留编组历史、短区段沿唯一来路回溯、全部 HUD 数值的存档校验、相机距离设置即时生效。
- 参数与显示修正：基础黏着系数调整为 0.20，使黏着不足和撒砂实际可触发；可见编组历史补采样地形高度；快速按 Shift/Ctrl 立即改变 1%，长按再按固定间隔重复；继续游戏会应用已保存的观察距离。
- 实际构建修正：补齐设置与最近距离的可变数值类型，适配 Cesium 1.127 的 `terrainProvider`、`ColorGeometryInstanceAttribute`、`PolylineColorAppearance` 和 `CallbackPositionProperty` API；修正制动测试的四秒目标值。
- 生成并保留 `package-lock.json`，GitHub Actions 改用 `npm ci` 和 npm 缓存；静态产物经实际 HTTP 托管验证可运行。

### 2026-11-01 — 相机抖动修复

- 复现进入驾驶后画面剧烈跳动及 Cesium `Rendering has stopped` 错误，定位为地形最低高度修正把 ECEF 世界坐标直接写入 `lookAt` 局部参考系下的 `camera.position`。
- 修正 `CesiumMap.follow`：先构造修正后的世界坐标，再用 `worldToCameraCoordinatesPoint` 转为当前相机参考系坐标，保留地形防穿透能力。
- `npm run build` 与全部 7 项 Vitest 用例通过；在浏览器中对广州南和新疆线路分别执行连续 600 个物理/相机跟随步，未出现非有限坐标或异常跳变。完整可见浏览器中的长时间驾驶和其他 UI 金路径仍按第 9 节待验证。

### 2026-11-01 — 运行与实施审查（未修改应用代码）

- 审查报告见 `docs/PROJECT-AUDIT-2026-11-01.md`，区分已复现故障、静态审查风险和待验收能力。
- macOS arm64 发现随目录携带的 Windows node_modules 导致权限/原生模块错误；保留锁文件执行 npm ci 后，build 和现有 7 项测试通过，但 dev 仍因 zip.js 2.24.0 不导出 zip-no-worker.js 而退出，不能继续以 build 成功代表开发环境可运行。
- 可见浏览器日志出现 TileAvailability rectangles 异常和 Rendering has stopped；独立 Cesium/Vue 对照实验复现深度代理混用原始引用导致同类异常，App.vue 的 ref<CesiumMap> 应优先改为非深度响应式实例，并完成项目内 A/B 回归。
- 真实广东数据拓扑审查发现大量桥隧/层级标签不同的同坐标断端候选；不能把严格属性一致连接规则当作已验证路网。
- 核心脚本复现车厢路线历史不持续追加及倒车跨区段错误；分岔回调绑定、坡度符号、轨道地形采样、存档事务完成等仍需修复/回归。以上均为当前已知问题，不是已完成修复。

### 2026-11-01 — 缩小范围并恢复开发启动

- 按用户要求仅处理开发启动与 Cesium 实例边界：固定兼容的 engine/widgets/zip.js 子依赖，更新 package-lock.json；App.vue 地图引用改为 shallowRef。
- macOS Node 24.19.0 / npm 11.17.0 下，Vite 开发服务器成功启动并实际提供页面、Vue 模块和分省数据；npm run build 与全部 7 个现有测试通过。
- 可见浏览器完成开始新游戏、搜索广州南、进入驾驶和牵引/空格制动输入检查，确认物理时间与里程推进；读取地图和 Viewer 均非 Vue 深度代理，观察期间 Cesium 渲染循环保持启用、无错误面板。
- 启动修复不包含网络失败降级及全部审查项；可见浏览器累计推进约 65 秒仿真时间、166 米里程，无渲染中止，但尚未通过连续驾驶或全部 UI 金路径验收。

### 2026-11-01 — 默认驾驶室视角

- 用户反馈驾驶画面为俯视矩形后，针对表现层调整：默认使用朝线路前方的第一人称相机，驾驶室隐藏长方体占位编组；增加窗框、驾驶台、雨刷及桌面/手机仪表布局。
- 顶栏增加驾驶室/外部视角切换；第三人称首次进入不再沿用地图俯视角。此次未修改动力学、正式数据、路网或存档结构。
- build 与全部 7 项现有测试通过；可见浏览器从广州南进入驾驶，确认驾驶室 pitch 约 -0.07 rad、占位车体显示数为 0、渲染循环正常；实际检查视角切换、牵引与空格制动，以及 390×844 手机布局。截图位于 output/playwright/cab-desktop.png 与 cab-mobile.png。
- 此轮为驾驶视角和轻量驾驶台，不代表精细车型、真实轨旁环境或长距离驾驶验收完成。

### 2026-11-01 — 推送 GitHub 仓库

- 将本地目录接入 HurricaneDD/China-Railway-Train-Sim，保留远端 main 原有历史和许可证，补充 README 运行说明。
- Git 排除 node_modules、dist、浏览器调试日志、output 及超过 GitHub 单文件限制且不参与运行的 data/cnrailway.geojson；正式 33 个分省数据与车站/索引继续纳入版本控制，本地全国合并文件保留。
- 本次仅整理版本控制与文档，运行验证沿用本轮构建、7 项测试及可见浏览器驾驶检查；远端 Actions/Pages 状态需以推送后的实际结果为准。

### 2026-11-02 — 江苏原始数据入口与机车尺寸/朝向

- 未改动 data/ 下正式数据；江苏文件原已包含 12,325 个要素，其中国铁 9,830 个，车站库有 88 座江苏有坐标车站。本轮接入新游戏默认江苏入口与全省国铁/车站概览，仍保留其他省份选择和国铁类别筛选。
- 移除内存派生拓扑中桥梁、隧道、layer 标签一致才能连接端点的限制；保留 2 m 位置容差、独立 part、区段里程与分岔选择，原始坐标不变。
- 默认机车改为 20×3.3×4.7 m；修正长宽轴与 Cesium 朝向约定不一致引起的车体横置。未更改驾驶室默认相机与存档结构。
- npm run build 通过；5 个测试文件共 10 项测试通过，新增真实江苏全部已载入区段坐标一致性、南京南吸附、跨桥隧/层级端点续接、非端点交叉不连通，以及机车尺寸和五个航向的长轴验证。
- 可见 Playwright 浏览器通过新游戏默认江苏、全省线路与车站概览、搜索南京南并进入驾驶、切换外部视角检查；观察到速度推进，控制台无错误。截图：output/playwright/jiangsu-overview.png、output/playwright/jiangsu-locomotive.png。未执行完整 UI 金路径或长距离连续驾驶验收。江苏线路、车站、分省索引三份文件修改前后 SHA-256 一致。

### 2026-11-02 — 全国自由驾驶 Demo 0.2

- 全国 33 份原始分省数据继续开放，补全国搜站、分页显示、地图选点透传与手机选点模式；正式数据不变，机车仍为 20×3.3×4.7 m 长方体。
- 修复原始端点接入其他折线已有内点的程序漏连，不切分原始区段/改坐标；完善空间索引、跨省几何别名与邻省预载。
- 修复低速历史吞点、往返编组轴、倒车跨段、分岔回调、改走支线残留走廊与异步跨行程污染。增加驻车、暂停、失焦释放输入、行程信息、操作引导和可选第一公里练习。
- 完善地图降级/重试、地形采样时限与未知高程处理、轨道替换；增加简化道床与密集近处轨枕。存档事务与同 ID 导入保护已补齐。
- 已实际调用 Antigravity 的 Gemini 3.8 Flash High 与 OpenCode 桌面的 DeepSeek V4.1 Flash Free (High) 做脱敏只读审查，相关建议经主代理核对后纳入；模型审查不替代测试。
- 验证详情、证据来源和未覆盖范围见 docs/DEMO-ACCEPTANCE-2026-11-02.md。

### 2026-11-02 — 收尾视角调整

- 按用户反馈降低驾驶室视点：轨面上方 3.2 m 改为 2.2 m，俯角由 -0.07 改为 -0.12 rad，让视线更贴近前方轨道；未改变机车尺寸、外部相机或正式数据。
- 用户要求额度收尾，不再扩展功能；完整演示验收记录见 docs/DEMO-ACCEPTANCE-2026-11-02.md。
- 视角调整后 npm run build 通过；此前最终逻辑回归为 10 个文件、49 项测试全部通过。

### 2026-11-02 — Demo 提交与推送

- 按用户要求提交 Demo 代码、测试及文档到当前 drive 分支；不包含本地 output、dist、调试产物和独立提示词文件。
- 验证沿用本轮 49 项测试及最终构建结果。

### 2026-11-02 — 道岔专项（部分完成）

- 在保留原始区段 ID 和 V1 存档格式下，对几何节点的出边增加方向、转角、间隙及桥隧冲突判断；可疑连接被隔离，诊断保留原因。具体启发式与限制见 `docs/RAILWAY-TOPOLOGY.md`。
- 有界追踪各候选路径，分岔弹窗改为相对方向与局部示意图，预览和确认分离；移除将直线最近车站暗示为前方目的地的提示。
- 当前开发和验收状态见 `docs/DEVELOPMENT-STATE.md`；未经实地核验的派生连接不等于真实道岔。本次未改变正式数据或存档结构。
- 2026-11-02 回归：完整测试 11 文件 54 项通过，生产构建通过；可见浏览器从广州南行驶到约 2 km，两次选择道岔，第二个选中的区段与存档位置一致，牵引、制动、外部视角、保存和刷新恢复已操作；390×844 仅检查浏览器布局，未验证真实触摸。
- 真实广州南 2.5 km 抽样 159 区段得到 44 个有向多出口边界及 175 个隔离候选；这是算法输出，并非现场核验。复杂枢纽的相近股道可能高度重叠，示意图和文字仍不足以区分所有路径；省级连通分量统计、真实长途驾驶及全面移动端验收未完成。

### 2026-11-02 — 枢纽辨识与离线诊断继续开发

- 外部端点接近另一折线内部顶点但间距超过 0.01 m 时隔离，保留同一折线续行及精确共享顶点；唯一桥隧疑点连接在前方显示提醒。这仍是启发式，重合位置也不保证实际连接。
- 道岔预览改为两轴相同尺度，所选路径置顶；独立编号索引明确不表示真实股道位置。
- 增加 `scripts/railway-diagnostics.ts`，可选单省生成几何度数、弱区段分量和有向过滤统计；不是实际可达性或真实道岔统计。验证及剩余问题见 `docs/DEVELOPMENT-STATE.md`。
- 本轮 `npm test` 11 个文件、57 项通过，`npm run build` 通过。广州单省诊断及 390×844 可见浏览器中的道岔编号切换和确认检查结果见开发状态；未完成真实触屏或 20 km 实线驾驶。

### 2026-11-02 — drive 分支 Pages 部署

- GitHub Pages 工作流的 push 触发分支增加 `drive`，使道岔专项分支可以通过同一 Actions 工作流构建并部署；`main` 触发保持不变。
- 提交 `e34224f` 的 Actions run `41411284219` 中 build 与 deploy 均成功，但仓库 Pages 仍配置为 `build_type=legacy`、来源 `drive:/`；实际访问 `https://hurricanedd.github.io/China-Railway-Train-Sim/` 返回旧的开发入口 `/src/main.ts`，浏览器显示空白，不能视为部署验收通过。
- 当前 GitHub 账号对仓库仅有 push 权限，切换 Pages 发布模式的 API 请求返回 404。需仓库管理员在 Settings → Pages → Build and deployment 将 Source 改为 **GitHub Actions**，随后重新运行 Deploy to GitHub Pages workflow，再检查线上首页和界面。

### 2026-11-02 — 桥隧误断修复、5×/10×/20× 与线路检查页

- 查明“桥隧处理”实际只是 OSM 标签：`bridge === 'T'` / `tunnel === 'T'`，不做结构、地形或几何分类；旧连接规则把 `layer` 差异也当作断线条件，共享端点仅因桥隧/层级标签不同即被隔离。江苏实测 1,108 个被拒属性候选全部位于完全重合端点，其中 812 个仅层差。
- 修正 `connectionsAt`：共享端点（<0.01 m）且属性冲突转角≤35°时保留为 `uncertain` 可行驶候选；桥隧直连、桥与桥不同层、层差 2–3 均可连续；非共享端点仍保守。江苏有向无出边边界 2,616→1,735、带候选断点 894→13、属性冲突 1,108→0、弱分量 469→100、最大分量 3,535→9,470；南京周边多条正线恢复连续。剩余 1,722 个几何端点仍需人工核查。
- 增加 1×/5×/10×/20× 模拟倍速：固定 1/60 s 物理步长不变，按真实帧放大累加器并限制每帧 300 步；切速清空积压。按键重复、坡度采样、邻省预载、自动保存按真实时间节流，新行程/恢复回到 1×。
- 新增 `dev/railway-check/` 分省只读检查页：普通/桥/隧分色，红色标出被过滤断点、橙色标近邻未接入、灰色标孤立端点；可加载邻省、查看来路/候选角度/间隙/OSM ID、复制坐标/JSON、导出本省报告。Vite 多页面构建，检查页不加载 Cesium；数据路径通过注入 `JsonFetcher` 解析，避免嵌套页面 BASE_URL 错误。
- `npm test` 12 文件 63 项通过；`npm run build` 通过。开发服务器和静态 `dist` 均实际打开检查页；江苏加载 9,839 区段、1,728 个断点组、280 条被过滤连接；加载 5 省后断点 1,660、弱分量 91。主应用南京南进入驾驶并选中 20×，模拟时间按倍速推进；headless SwiftShader 的 WebGL 警告未作为视觉验收。
- 正式 `data/` 未修改；未完成逐省人工核对、真实长途 20× 驾驶、真实触屏和 GitHub Pages 线上验收。详见 `docs/RAILWAY-TOPOLOGY.md`、`docs/DEVELOPMENT-STATE.md` 和 `dev/railway-check/README.md`。

### 2026-11-03 — 开发服务器外部 Host 放行

- `vite.config.ts` 增加 `server.host: '0.0.0.0'`、`server.port: 8062`、`server.strictPort: true` 和 `server.allowedHosts: true`，允许通过 `fangxx.fun` 等外部域名、IP 或反向代理访问开发服务器；该配置只影响 `vite dev`，不改变生产构建、正式数据或存档。
- 在 8062 端口重启后验证：`0.0.0.0:8062` 监听正常；本机、局域网和 `http://fangxx.fun:8062/` 均返回 200；伪造 `Host: fangxx.fun` 请求不再被 Vite 拦截。`npm run build` 通过。
- 发现 DSH 会话级后台任务会在对话结束后被回收，导致 8062 中断；改用 Docker 容器 `crts-dev-8062`（Node 22.23.4，绑定工作区，`--restart unless-stopped`，映射 `0.0.0.0:8062`）常驻。验证本机、局域网、`http://fangxx.fun:8062/`、分省数据与检查页均返回 200。

### 2026-11-03 — 检查页入口修正

- 修正用户反馈“访问检查页却像主应用首页”：无尾斜杠的 `/dev/railway-check` 会落入 Vite SPA 回退，返回主应用 `index.html`。`vite.config.ts` 的开发中间件现在对该路径返回 302 到 `/dev/railway-check/`，查询参数保留；本机和 `http://fangxx.fun:8062/dev/railway-check` 实测均跳转成功。
- `SettingsPanel.vue` 的“数据来源与许可”增加“打开检查页 ↗”链接，直接指向 `./dev/railway-check/`，生产子路径下同样可用。
- `dev/railway-check/README.md` 更新为 8062 端口并强调末尾斜杠。
- 验证：`curl` 确认 302 和跳转后的标题为“线路人工检查”；`npm run build` 通过（检查页仍不含 Cesium 标签）。

### 2026-11-03 — 道岔宽屏配线图与点击选线

- 道岔提示框由 540 px 单栏改为最大 1,180 px 的双栏界面：左侧为更大、可交互的附近配线图，右侧为候选线路卡片、选中状态和确认按钮；≤940 px 自动纵向排列，≤620 px 使用紧凑地图与 310 px 图高。
- 新增 `JunctionMap.vue` 和共享 `src/map/junctionMap.ts`：以标准 Web Mercator 等比绘制来路、候选预览和节点周围 2 km 内最多 320 条邻近线路，支持卫星/街道 Esri 底图、比例尺、北箭头、编号与方向箭头。点击候选线按 14 px 屏幕阈值选择，右侧列表与地图双向同步。
- 选中后左侧绘制荧光绿粗线、暗色描边和连续箭头，并同步右下角“已标记”状态；确认流程继续复用 `GameSession.chooseJunction`，不改存档 V1、正式数据或拓扑连接规则。`JunctionRequest` 新增仅在内存中的 `context` 显示快照。
- 抽离共享底图与投影：新增 `src/map/basemap.ts`、`src/utils/mercator.ts`；`dev/railway-check/basemap.ts` 和 `mercator.ts` 改为兼容导出，避免主应用与检查页维护两套 WGS84 底图定义。
- `npm test`：14 个测试文件、71 项通过；新增 `junction-map.test.ts` 3 项（等比适配、点击命中阈值、路径长度取点）和会话 context 快照 1 项。`npm run build` 通过，主页面与检查页产物均正常。
- 使用完整主应用（headless Chromium 关闭 WebGL，避开 SwiftShader 干扰）加载广东真实线路并在广州南附近真实道岔打开提示：弹窗 1,180×774、地图 714×544、147 条邻近线路、2 个候选；点击地图候选线 02 后右侧同步选中且确认按钮启用，确认后 `preferredNext` 设为对应区段、弹窗关闭，控制台无应用错误。另用独立 Vite 预览页验证卫星底图、绿色走线/方向箭头和 390×844 纵向布局，内部滚动可达确认按钮。
- 主应用验证是通过实际数据加载后程序化设定列车位置并打开真实节点，不是从车站自然行驶触发；本轮未重新执行长时间实线驾驶，也未验证真实触摸、离线底图和所有重叠股道。
- 正式 `data/` 未修改；`output/` 下预览与截图不进入版本控制。

### 2026-11-03 — 车站始发：上行/下行与始发股道配线图

- “车站出发”改为两步：选择车站后打开 `StationDepartureDialog.vue`，先选上行/下行，再在车站配线图或右侧股道列表选择始发股道，确认后才进入驾驶；地图选点保持原有直接吸附。
- 新增 `src/data/stationDeparture.ts`：以车站坐标读取 1,200 m 内原始国铁区段，按最近点距离排序，最多列出 60 条股道；显示折线只截取最近点两侧各 650 m，原始坐标、区段 ID 和拓扑不变。界面初始显示 24 条，可“显示更多股道”扩展到 60 条。
- 上行/下行按“从股道出发点指向北京”的几何方位推定；切换方向同步翻转配线图箭头、列表箭头和选中状态。该推定只设置初始朝向，不改变存档 V1，并在界面和文档中明确不代表真实行别、信号或调度。
- `GameSession.startOnTrack(segmentId, offset, direction)` 支持按所选股道与朝向出发；复用原有驻车、全制动、历史与倍速初始化，`startAt` 行为不变。
- 新增 `StationDepartureMap.vue`：Canvas + 标准 Web Mercator，卫星/街道 Esri 底图，青色可选股道、错位编号、灰色周边轨道、车站标记、北箭头、比例尺、14 px 点击命中与方向箭头；选中后按下行/上行绘制荧光绿走线。底图失败时保留线路。
- 抽取 `src/map/canvasLayer.ts` 共享底图瓦片、网格、北箭头和比例尺，`JunctionMap.vue` 改用该模块；修复车站与道岔列表滚动容器缺少 `position: relative` 导致选中行滚到错误位置的问题。
- `npm test`：15 个测试文件、78 项通过；新增 `tests/station-departure.test.ts` 7 项，覆盖股道距离排序、上下行方向推定、650 m 窗口、60 条截断、指定股道方向/朝向与非法区段。`npm run build` 通过。
- 开发服务器 + headless Chromium 实测：南京南显示 60 条可选股道；点击配线图青色线路命中第 20 条“京沪高铁”，右侧同步选中并滚动到该行；切下行后箭头由东北翻为西南；确认后 HUD 出现“已从南京南站下行方向始发”，列车驻车。另验证“显示更多”24→48→60、390×844 布局可滚动到方向和股道列表，控制台无应用错误。
- 同一轮从南京南按新流程始发，以 20× 和满牵引行驶约 7 秒自然触发真实道岔：道岔弹窗显示 2 条候选、卫星底图、比例尺与归属，确认共享 `canvasLayer.ts` 重构未破坏原道岔配线图；控制台无应用错误。
- 修复车站始发加载变慢：`buildStationDeparture` 原先为每条候选股道调用 `nextBoundary`/`drivableExits`，会触发旧的全网络 `ensureAttachments`；已加载多省时首建可达数秒至数十秒，表现为选站/加载车站数据卡顿。现改为只读车站周边局部几何，实测 10 省 99,635 区段时构建由 2,530 ms 降至 6 ms；同时重启长期运行的 8062 开发容器清理 HMR 状态。南京南/广州南实测选省约 4.2 s、选站到弹窗约 0.8 s，与旧版本一致。
- 修正开始页/新游戏面板误显示驾驶 HUD 及开始按钮被遮挡：`StationDepartureDialog` 原先插在 `StartMenu`/workspace 的 `v-if` 与 `DrivingHud` 的 `v-else` 之间，破坏相邻条件链，使 `v-else` HUD 始终渲染。已把弹窗移到 `DrivingHud` 之后，并把 `.start-screen` 层级提高到 HUD 之上；`newGame` 进入前清理残留的始发弹窗、设置/存档浮层和地图选点状态。浏览器实测 127.0.0.1 与 `fangxx.fun:8062` 的开始按钮均可用（`elementFromPoint` 命中按钮本身），开始页、新游戏面板、始发弹窗的 `.driving-ui` 数量为 0，确认始发后为 1，控制台无错误。
- 正式 `data/` 未修改；`output/` 下脚本与截图不进入版本控制。已知限制见第 9 节及 `docs/DEVELOPMENT-STATE.md`。

### 2026-11-03 — 回滚车站股道选择/命名

- 按用户反馈，车站出发恢复为“选中车站后直接吸附线路并进入驾驶”，不再弹出上行/下行与股道配线图。
- 删除 `StationDepartureDialog.vue`、`StationDepartureMap.vue`、`src/data/stationDeparture.ts`、`tests/station-departure.test.ts`，以及对应的 `StationDeparture*` 类型、`APP_CONFIG.stationDeparture` 配置、`GameSession.startOnTrack` 和文档章节。
- 保留与股道弹窗无关的修复：开始页 HUD 条件链、开始按钮层级、道岔列表滚动定位、共享 `canvasLayer.ts` 与道岔宽屏配线图。
- 验证：`npm test` 14 个文件、71 项通过；`npm run build` 通过；浏览器选择南京南后直接进入驾驶 HUD，无始发弹窗，开始页/新游戏面板 HUD 数量均为 0，控制台无应用错误。

### 2026-11-03 — 重做车站始发：线路图、方向与最近线路

- 按新需求重做车站始发：选站后打开车站周边线路图，直接点击线路选择始发位置；不再生成站场/股道编号，也不推断上下行。方向以“向东北/向西南”等地理方位显示，选中线路后选择两个方向之一，确认后以驻车状态从该线路距站最近点出发。
- 提供“直接使用最近线路”快捷出发，按最近线路的两个地理方向各给一个按钮；界面明确说明数据不区分正线/侧线，最近线路不一定是正线。
- `src/data/stationDeparture.ts` 只读取 1,500 m 内最多 240 条原始区段并截取 ±900 m 显示几何；不调用 `nextBoundary`/`drivableExits`，避免重蹈“弹窗触发全网络拓扑构建”的卡顿问题。测试中显式 mock 这两个方法并断言未被调用。
- `StationDepartureMap.vue` 支持卫星与普通底图、滚轮以光标为锚点缩放、＋/－/复位按钮、拖动平移；点击选线按 14 px 命中，拖动超过 3 px 不选线。普通底图改用 OpenStreetMap 标准瓦片（Esri 街道在站区高缩放实测无数据）。
- `GameSession.startOnTrack` 重新加入，只按所选线路/偏移/方向初始化，不改变存档 V1。`StationDepartureDialog` 放在 `DrivingHud` 之后，保持开始页 `v-if`/`v-else` 链完整。
- `npm test`：15 个文件、77 项通过；新增车站线路快照、方向换算、指定线路始发 5 项，以及缩放锚点/比例限制/平移 1 项。`npm run build` 通过。
- 浏览器实测：南京南选站后约 2.4 秒打开线路图；点线后方向按钮启用，确认进入驾驶；拖拽不会误选线；滚轮与＋/－缩放、卫星/普通切换、390×844 布局均正常；开始页/弹窗 HUD 数量为 0，确认后为 1，控制台无应用错误。

### 2026-11-04 — 主界面背景轮播与地球隐藏

- 将用户提供的四张铁路示意图加入 `media/index/`：`01-urban-travel-time.png`、`02-mainline-schematic.webp`、`03-network-1988.jpg`、`04-trunk-lines.png`；保持原始分辨率和格式，不修改图片内容。
- 新增 `HomeCarousel.vue`：开始页全屏背景每 5 秒交叉淡入下一张，右下角显示序号、标题和可点击指示点；鼠标悬停在指示条上暂停、页面隐藏时暂停、`prefers-reduced-motion` 下不自动切换。开始页不再显示 Cesium 地球；`MapView` 仍挂载在轮播下方继续后台加载 ion 卫星影像和地形，进入新游戏/驾驶时直接复用。
- `MapView` 增加 `hideLoadingStatus`；开始页用页脚“系统就绪 · 卫星影像与地形后台加载中”代替加载横幅，失败提示仍保留。`StartMenu` 移除原经纬度装饰并接收后台加载提示。
- `assets.ts` 增加 `mediaUrl()`，按 `document.baseURI + BASE_URL` 解析媒体路径；`vite.config.ts` 的 `railwayData.closeBundle` 将 `media/` 复制到 `dist/media`，支持 GitHub Pages 子路径。
- 修正轮播控件被开始页拦截的问题：固定定位背景层与控件拆成两个根节点，避免背景层形成层叠上下文后控件无法超过 `.start-screen`。
- 验证：`npm test` 15 个文件、77 项通过；`npm run build` 通过。开发服务器和 `dist` 子路径静态托管均用 headless Chromium 验证：四张图均 200 加载、5.2 秒自动切换、点击指示点切换、开始新游戏后轮播消失且地图画布可见、关闭后轮播恢复、开始页无加载横幅；页面加载期间实测 Cesium ion 地形与影像请求，控制台无应用错误。截图位于 `output/playwright/home-carousel-*.png`（不进入版本控制）。
- 桌面 1440×1000 与手机 390×844 布局均已检查；开始页按钮、页脚状态和轮播指示不重叠。四张图是静态装饰，不代表当前路网；轮播在固定 5 秒节奏下交叉淡入，边缘会按视口裁切。

### 2026-11-04 — 主界面改为单图右侧背景

- 按用户要求删除 `media/index/` 中除 `04-trunk-lines.png` 外的三张轮播图，仅保留“我国铁路干线的分布”作为开始页背景。
- `HomeCarousel.vue` 替换为静态 `HomeBackdrop.vue`，移除 5 秒切换、指示点、悬停暂停和定时器逻辑；`StartMenu` 移除与右侧图片重叠的装饰性 `.hero-aside`（路线号和轨道线框）。
- 横屏下图片卡片右对齐、垂直居中，宽度为视口宽度的 37.5%（右半边宽度的 75%），按 1518:1154 原比例显示，右侧贴视口边缘；用 `min(37.5vw, 102vh)` 限制极端宽高比。左侧保留深色渐变；竖屏下图片改为全屏 `cover` 背景并加深遮罩。
- **2026-11-04 追加修正**：按用户澄清，横屏背景改为铺满屏幕高度（100vh），不再是居中卡片；宽度仍为 37.5vw（右半边宽度的 75%），图片使用 `object-fit: cover` 居中裁切左右边缘。开始页页眉、页脚增加暗色渐变，保证浅色地图上的 “DEMO 0.2” 与页脚文字可读。上述旧卡片描述已作废。
- Cesium 仍挂载在背景下方后台加载 ion 卫星影像与地形，开始页不显示地球；`MapView` 的加载横幅和 `StartMenu` 页脚提示保持上一轮行为。
- 验证：`npm test` 15 个文件、77 项通过；`npm run build` 通过，`dist/media/index/` 仅保留 1 张图。headless Chromium 实测 1440×1000 与 1920×1080 横屏：图片宽 540/720 px，均等于视口宽度的 37.5%，右边缘贴齐视口，垂直居中；390×844 竖屏为全屏背景；开始新游戏后背景隐藏、三维地图可见，返回开始页后恢复；控制台无应用错误。截图位于 `output/playwright/home-backdrop-*.png`（不进入版本控制）。

### 2026-11-04 — 背景图铺满屏幕高度

- 按用户澄清，横屏背景不再是居中卡片：`media/index/04-trunk-lines.png` 作为右侧背景条，固定 `width: 37.5vw`（右半边宽度的 75%）、`top: 0; right: 0; bottom: 0`，即高度 100vh；`object-fit: cover; object-position: center` 以中心裁切左右边缘，铺满屏幕高度。
- 移除卡片的垂直居中、原比例高度、外框和阴影，改为左边缘 1px 荧光绿内阴影；开始页页眉、页脚增加暗色渐变，保证右侧浅色地图上的 “DEMO 0.2” 和页脚文字可读。竖屏仍为全屏 `cover` 背景。
- Cesium 后台加载和开始页隐藏地球的行为不变；本轮未修改正式数据。
- 验证：`npm test` 15 个文件、77 项通过；`npm run build` 通过。headless Chromium 实测 1440×1000：背景条 `540×1000`（宽 37.5vw、高 100vh）；1920×1080：`720×1080`；右边缘均贴齐视口。390×844 竖屏为 `390×844` 全屏背景。开始新游戏后背景隐藏，控制台无应用错误。截图位于 `output/playwright/home-backdrop-fullheight-*.png`（不进入版本控制）。

### 2026-11-04 — 背景图改为全屏并恢复左侧渐变

- 按用户要求，`04-trunk-lines.png` 恢复为全屏 `object-fit: cover` 背景（`inset: 0`），铺满整个视口；移除右侧 37.5vw 背景条和开始页页眉/页脚的额外暗色渐变。
- 恢复原先四图轮播的左侧渐变遮罩：横向从左侧约 99.5% 深色渐隐到右侧约 22%，并保留顶部/底部暗色渐变；移动端使用更强的暗色遮罩。
- 验证：`npm test` 15 个文件、77 项通过；`npm run build` 通过。headless Chromium 实测 1440×1000、1920×1080、390×844：背景图均覆盖整个视口，`object-fit: cover`；开始新游戏后背景隐藏、三维地图可见；控制台无应用错误。截图位于 `output/playwright/home-backdrop-cover-*.png`（不进入版本控制）。

### 2026-11-04 — 道岔配线图缩放/平移与高德 GCJ-02 底图

- `JunctionMap.vue` 增加地图交互：鼠标滚轮/触控板以光标为锚点缩放，＋/－按钮以画布中心缩放，⤢ 复位到完整候选预览；键盘 `+`/`-`/`0` 亦可缩放/复位。缩放范围限制为初始适配的 0.4–40 倍。
- 增加指针拖动平移：左键或单指拖动按像素/比例换算，移动超过 3 px 不触发选线；静止点击仍按 14 px 阈值选择候选线。`touch-action: none` 避免地图拖动被页面滚动截获。
- 道岔配线图底图切换为高德卫星（Web 卫星瓦片）和高德街道（含中文标注的矢量瓦片），显示 `© 高德地图` 归属。高德瓦片不提供 WGS84 版本，因此新增 `src/utils/gcj02.ts`，仅对绘制显示副本执行 WGS84 → GCJ-02；线路、视图中心、节点和点击命中统一使用转换后的显示坐标。原始 `JunctionRequest.context`、区段、车站、拓扑、动力学和存档保持 WGS84，不写回转换值。
- 底图源在 `src/map/basemap.ts` 中增加 `coordinateSystem` 元数据；Esri/OpenStreetMap 继续使用 WGS84，检查页和车站线路图行为不变。高德卫星/街道瓦片均返回 `Access-Control-Allow-Origin: *`，继续使用 `crossOrigin=anonymous` 和 480 张瓦片缓存。
- `gcj02.test.ts` 使用 `data/stations.json` 中广州南的 WGS84/GCJ-02 双字段校验正向转换，并检查反算误差和中国境外不偏移；`mercator.test.ts` 增加高德瓦片 URL 与坐标系断言。
- `npm test`：16 个测试文件、80 项全部通过；`npm run build` 通过。headless Chromium + 真实广东线路拓扑验证：高德卫星和街道底图加载，线路与瓦片对齐；点击候选线 02 后右侧同步选中；滚轮缩放和＋/－按钮改变视图；拖动平移后已选线路保持不变；390×844 下地图、缩放控件和滚动布局可用，控制台无应用错误。
- 正式 `data/` 未修改；`output/` 下验证脚本与截图不进入版本控制。高德瓦片依赖在线服务，未实现离线缓存或双指捏合缩放；GCJ-02 转换只用于显示配准，不能替代真实测绘或信号定位。

### 2026-11-04 — 车站线路图改用高德底图并配准 GCJ-02

- 模仿道岔选择界面，`StationDepartureMap.vue` 的底图由 Esri 卫星/OpenStreetMap 普通改为高德卫星/高德街道，默认高德卫星；工具栏标签改为“高德底图”，归属显示“© 高德地图 · GCJ-02 已配准”。
- 高德瓦片为 GCJ-02，线路、车站标记、视图中心、点击命中都只在显示层通过 `src/utils/gcj02.ts` 转换，原始 WGS84 区段/车站/拓扑/存档不变。切换两种高德底图时用逆变换保留真实地理中心。
- 保留既有滚轮以光标为锚点缩放、＋/－/复位按钮和拖动平移；补充键盘 `+`/`-`/`0` 缩放/复位。底图失败时线路仍可显示和选线。
- 浏览器实测南京南：高德卫星/街道瓦片加载正常，车站标记与南京南站、线路与站区股道对齐；归属显示 GCJ-02 配准；缩放/拖动/选线正常，控制台无应用错误（仅有 Cesium 地形网络警告）。
- `npm test` 与 `npm run build` 通过。正式数据未修改。

### 2026-11-05 — 驾驶界面按示意图改为窗口式布局

- 按用户提供的界面示意图重排驾驶 HUD：顶部新增 macOS 风格菜单栏（设置、视角、操作说明、暂停与保存）；左侧控制栏按“速度板块 + 运行状态”并排、牵引、制动、换向、鸣笛/撒砂的顺序纵向排列；中间为驾驶显示区，右上角放模拟速度按钮；底部行程栏显示距离、运行时间、省份、线路、最近车站。
- 视角菜单提供第一人称/第三人称显式选择，暂停与保存菜单提供暂停/继续、保存进度、存档管理和返回主菜单；菜单支持点击展开、悬停切换、外部点击或 Esc 关闭。模拟速度改为显示区右上角弹出列表；练习进度移到菜单栏右侧。未改变这些动作原有的会话与存档逻辑。
- ≤820 px 时左侧控制栏改为菜单栏“控制”按钮打开的抽屉，遮罩、× 和 Esc 可关闭；≤640 px 收紧菜单栏与行程栏。驾驶显示区继续接收地图拖动；地图服务提示在驾驶时上移到行程栏上方，避免遮挡底部数据。
- 验证：`npm test` 16 个文件、80 项通过；`npm run build` 通过。headless Chromium 实测 1440×1000、1366×768、1024×768、900×700、430×932、390×844：顶部菜单、视角切换、暂停弹窗、模拟速度列表、设置/帮助/存档面板、外部视角提示、手机控制抽屉均可操作；牵引键盘输入、制动、换向、驻车和撒砂提示正常；页面无应用错误。截图位于 `output/playwright/hud-*.png`（不进入版本控制）。
- 正式 `data/` 未修改；本次只改 `DrivingHud.vue`、`App.vue`、`style.css` 和文档。headless SwiftShader 下 Cesium 可能报渲染/地形服务错误并使 `session.paused` 为真，这是原有地图服务行为，未作为界面验收依据。

### 2026-11-05 — 三维地图瓦片选择与高德 GCJ-02 配准

- 新增设置项“三维地图瓦片”，默认 **高德卫星**，可选 **高德卫星（带路网）**、**高德街道**、**Bing 卫星**；设置保存在 localStorage 的 `crts-settings.mapTiles`，旧设置没有该字段时自动默认高德卫星。设置面板显示默认标记，并在“数据来源与许可”中说明高德瓦片为 GCJ-02。
- 移除启动时无条件请求 Cesium ion 卫星影像的逻辑：ion 只负责地形，默认直接加载高德瓦片，解决 Bing 瓦片慢导致的地图等待。`CesiumMap.setMapTiles` 动态替换影像层，不重建 Viewer、轨道、列车或存档；Bing 失败时临时回退高德卫星并显示提示，切回高德时清除旧失败提示。
- 新增 `src/map/gcj02ImageryProvider.ts` 和 `src/map/gcj02Warp.ts`：Cesium 仍使用标准 WGS84 Web Mercator tiling scheme，避免自定义 tiling scheme 的索引/纹理坐标一致性风险；对每个请求的 WGS84 瓦片，按投影中心计算其 GCJ-02 源区域，低缩放（<10 级）直接使用同索引高德源瓦片，高缩放（≥10 级）拼接 1–4 张同缩放 GCJ-02 源瓦片并用 Canvas 平移重采样为 WGS84 瓦片。源图 CORS、缓存上限 192 张；原始车站、铁路、地形、拓扑、动力学和存档始终为 WGS84。
- 高德带路网使用 style=6 卫星底图加 style=8 透明道路/标注叠加层；高德街道使用 `webrd` style=8。`basemap.ts` 增加 `MapTileId`、`MAP_TILE_OPTIONS`、默认值和 Cesium URL 模板；Bing 仍使用 `createWorldImageryAsync`。
- 验证：`npm test` 17 个文件、87 项通过；`npm run build` 通过。Playwright + 真实 Chromium 实测：开始页默认高德卫星且地图瓦片选项正确；切换带路网/街道/高德卫星的图层数和 URL 正确，Bing 超时回退提示正常，切回高德后提示清除；在南京南站上空 4.2 km 叠加 WGS84 红点，卫星、带路网和街道底图中红点均落在南京南站建筑/标注处；全球视角下高德卫星完整显示。截图位于 `output/playwright/cesium-canvas-warp-*.png`，不进入版本控制。
- 未修改正式 `data/`、存档 V1、动力学、拓扑或 2D 车站/道岔高德底图；2D 地图继续使用各自的卫星/街道本地切换。低缩放快路径和整瓦片平移是显示近似，边界见第 9 节。

### 2026-11-09 — 检查页高德底图与车站站名

- 用户要求检查页改用高德普通和高德卫星瓦片，并在放大后显示有坐标车站与站名。检查页从 Esri WGS84 瓦片切换为共享 `BasemapTiles` 的高德普通（`style=8`）和高德卫星（`style=6`）；删除“无底图”按钮，瓦片失败仍自动回退深色网格。
- 高德瓦片是 GCJ-02，检查页只在绘制显示副本时把铁路、断点、候选连接、最近线路和车站从 WGS84 转 GCJ-02；地图网格/底图为 GCJ-02 显示坐标并标注 `GCJ`，断点详情、导出 JSON 和鼠标读数显示 WGS84。原始数据、拓扑、距离和存档不受影响。
- `StationRepository` 构造器增加可注入 `StationJsonFetcher`，检查页读取 `../../data/stations.json` 的 2,879 个有坐标车站。新增 `dev/railway-check/stationLabels.ts`，负责 GCJ-02 显示坐标、站名截断和 12 级显示阈值；`RailwayMap` 在瓦片级别 ≥12 时绘制白色车站标记、深色站名标签，并做简单标签防重叠。“车站标注”可关闭；车站数据失败不影响线路/断点检查。
- `dev/railway-check/README.md`、`README.md`、`docs/RAILWAY-TOPOLOGY.md`、`docs/DEVELOPMENT-STATE.md` 和本文件同步更新。
- 验证：`npm test` 18 个文件、90 项通过（新增 `station-labels.test.ts` 3 项）；`npm run build` 通过。开发服务器和 `dist` 生产页面实测高德普通/卫星、9,839 区段、1,728 断点组、2,879 车站；省域视图不显示车站，选中南京断点放大到 13 级后可见“南京”“南京南”“中华门”等站名，控制台无应用错误。截图位于 `output/playwright/railway-check-amap-*.png`，不进入版本控制。
- 正式 `data/`、存档 V1、动力学和拓扑未修改。底图/车站依赖高德在线瓦片，离线时只保留深色网格和线路；标签防重叠会跳过密集位置的站名。


### 2026-11-10 — 检查页高对比度配色

- 按用户反馈调整线路检查页地图配色：普通线路 #d8ff3f、桥梁 #00e5ff、隧道 #d37bff，并增加 4.2 px 深色描边；断点改为高饱和红 #ff1e1e、橙 #ff9f00、灰 #78837d，选中 #f2ff00，并用白色内圈/黑色外圈和深色阴影提高在街道/卫星底图上的可读性。
- 高德底图遮罩由普通 .34/卫星 .24 提高到普通 .44/卫星 .30；网格文字提亮；被过滤连接、最近线路、车站标记和站名标签同步使用更亮的颜色与描边。侧栏的 `--danger/--warning/--bridge/--tunnel` 和图例颜色同步更新。
- 验证：`npm run build` 通过；headless Chromium 实测高德普通和高德卫星，线路、断点、图例和车站标签明显更清晰，控制台无错误。只改显示色值，未修改正式数据、拓扑、坐标或存档。


### 2026-11-10 — 检查页交互卡顿修复

- 用户反馈最近两次检查页更新后进入地图明显卡顿。复现基线：江苏 1,728 个断点、1,050×1,000 画布时，每次完整 `draw()` 约 39–42 ms；指针移动测试约 63 帧/11.5 s（约 5.5 fps）。
- 原因一：高对比度更新为每个断点绘制三层圆环、`shadowBlur` 和 `!/?` 文本，省域视图每帧约 1,728 组；原因二：`pointermove` 无论悬停是否变化都调用完整 `requestRender()`，鼠标移动持续重绘整图；原因三：断点/车站循环逐点读取 Vue ref 并重复查精灵缓存。
- 修复：断点改为按 kind/selected/DPR 缓存 Canvas 精灵，移除逐标记阴影，将 `!/?` 符号烘焙进精灵；悬停高亮迁移到独立透明 overlay canvas；`pointermove` 仅在 hover 目标改变时更新 overlay，不再重绘主图；断点、车站、命中检测使用缓存的 view scale/offset；过滤连接和车站标记也移除逐对象阴影。保留深色描边、白/黑圈和高对比色。
- 验证：`npm test` 18 个文件、90 项全部通过；`npm run build` 通过。同一江苏省域视图 `draw()` 约 4.4–4.6 ms，指针移动测试约 75 帧/1.23 s（约 60 fps）；放大到南京（瓦片约 12.7 级）约 2.1–2.7 ms/次。headless Chromium 实测悬停提示/高亮、点击选中、断点详情、车站站名和高德普通/卫星底图正常，控制台无应用错误。
- 只改检查页显示/事件路径，未修改正式数据、拓扑、坐标或存档。

### 2026-11-12 — 起步瞬间卡顿修复（拓扑惰性化）

- 用户反馈：关闭驻车、推动牵引手柄后，速度从 0 变为正的第一瞬间画面卡顿一次，之后正常。复现确认卡顿不是动力学或渲染帧率问题，而是 `GameSession.tick → advance → checkJunction → nextBoundary` 第一次访问拓扑。旧 `RailNetwork.ensureAttachments()` 在该调用中同步遍历全部已加载省份，重建所有区段边界和节点出口；南京南场景预载江苏、上海、山东、安徽、浙江后，45,380 个区段实测约 **1,020 ms**（Node）/**1,207 ms**（headless Chromium），正好落在首个非零速度帧。
- 修复：删除全网络 `ensureAttachments` 重建。`boundariesFor(segment)` 只按当前区段顶点计算边界；`exitsFor(nodeId)` 先用 `node.segmentIds` 和区段空间网格取节点附近候选，再按需计算候选区段边界，并用每区段加载序号保持原出口顺序。新增持续维护的 5.5 m 精细节点网格供内部顶点匹配。加载新省份只清空 `boundaries`/`nodeExits` 惰性缓存，不立即重建；首次移动、跨省加载后的下一 tick 仅回填当前区段和下一节点附近的少量数据。
- 等价性核对：对江苏、广东、新疆、山东逐区段对比旧全量算法的边界与节点出口集合/顺序，差异为 0；跨省增量加载和内部顶点双向接续的既有测试继续通过。新增 2 项测试：多省加载后首次查询只计算当前区段；主线内部顶点尚未查询时，先查询支线也能发现双向出口。
- 验证：`npm test` 18 个文件、92 项全部通过；`npm run build` 通过，`dist/index.html` 仍含 Cesium，检查页产物不含 Cesium 标签。headless Chromium 在南京南预载 5 省后以 20× 起步：首次移动前后 `boundariesFor` 合计约 16.0 ms、`exitsFor` 约 1.8 ms，单次无 >20 ms 调用；修复前同一路径存在单次 1.2 s 同步阻塞。正式 `data/`、存档 V1、动力学、相机和 UI 均未修改。


### 2026-11-14 — 增加 30× / 50× 模拟倍速

- `APP_CONFIG.simulation.speedOptions` 从 `[1, 5, 10, 20]` 扩展为 `[1, 5, 10, 20, 30, 50]`；HUD 模拟速度菜单自动渲染六档，仍由 `GameSession.setSimulationSpeed` 校验并清空物理累加器。
- 固定 1/60 s 物理步长、每帧最多 300 步、最大帧差 100 ms 均不改变；50× 在 10 fps 以上可达到满速，低于 10 fps 时会丢弃积压以避免瞬移。坡度/邻省/自动保存/按键重复仍按真实时间节流。
- `App.vue` 帮助文案、`README.md`、开发状态和测试同步更新。新增 30×/50× 接受断言和 50× 十帧 100 ms 推进约 50 s 的回归用例。
- 验证：`npm test` 18 个文件、93 项全部通过（`tests/session.test.ts` 12 项）；`npm run build` 通过。HUD 菜单实际显示 1×/5×/10×/20×/30×/50×；选择 50× 后运行时间明显加速，headless 帧率不足时不代表满速，50× 满速由单元测试覆盖。

### 2026-11-15 — 失焦/切后台不再自动暂停驾驶

- 用户反馈网页被打断（启动其他软件、切换标签页）时无需自动暂停驾驶。`App.vue` 的 `blur`/`visibilitychange` 处理由 `loseFocus` 改为 `releaseFocusInputs`：仍调用 `session.clearControls()` 与 `horn.stop()` 释放可能卡住的牵引增减、空格制动和鸣笛，但不再设置 `userPaused`，因此不显示暂停条、运行状态保持“运行中”，返回后无需点击“继续驾驶”。
- 保留切后台自动存档；`P`/`Esc`、设置/操作说明/存档弹窗、分岔、线路中断与 Cesium 渲染错误仍会暂停。未改存档 V1、动力学、拓扑、相机或正式数据。
- 验证：`npm test` 18 个文件、93 项全部通过；`npm run build` 通过（`vue-tsc` 与 Vite 构建）。headless Chromium 从南京南进入驾驶后派发 `window.blur` 和伪造 `document.hidden` 的 `visibilitychange`，均无暂停条、运行状态保持“运行中”、运行时间继续从 0 推进到 2 秒；`P` 仍可暂停并再次继续；按住 Shift 后 blur，牵引停在 12% 且不再重复增加。
- 已知边界：标签页被隐藏或被浏览器判定为完全遮挡时，浏览器暂停 `requestAnimationFrame`，列车实际停在原处，返回后按最大 100 ms 帧差继续，不补算后台时间；窗口仍可见（并排显示或仅失去焦点）时列车按当前牵引级位继续运行。浏览器后台节流策略不可控，本应用没有后台定时补算。

### 2026-11-15 — 道岔弹窗文案精简与配线图纵向扩展

- 删除道岔弹窗中的“附近配线图”标题及其说明、“点击线路选择”蓝色提示、地图下方 GCJ-02/底图说明、右侧“选择后仍可在地图和选项中改选…”说明，以及“列车已暂停推进”。
- 头部改为紧凑布局：`JUNCTION AHEAD · 前方道岔` 小标题缩小，`选择走行线路` 与 `当前线路：…` 同排显示，右侧可行线路计数保留；头部内边距、标题字号和当前线路行距同步收紧。
- 左侧配线图直接填满剩余纵向空间；1440×900 下地图画布高度由约 538 px 增至约 667 px，390×844 下由 310 px 增至 340 px。右侧选项列表和底部确认区不变。
- `npm test`：18 个文件、93 项全部通过；`npm run build` 通过。headless Chromium + 广东真实线路预览确认弹窗/地图渲染正常，手机弹窗内容高度约 796 px、可视高度约 792 px，仅剩轻微滚动，控制台无应用错误。正式数据、拓扑、地图交互和存档结构未改。

### 2026-11-15 — 模拟速度移入顶部菜单栏

- 按用户要求，模拟速度从驾驶显示区右上角移到顶部菜单栏“视角”之后；菜单项显示当前倍速，点击展开六档列表，原显示区浮动按钮及其 CSS 已移除。
- 验证：`npm run build` 通过；headless Chromium 确认菜单顺序为 设置 / 视角 / 模拟速度 / 操作说明 / 暂停与保存，390 px 宽度不溢出，选择 5× 后按钮立即显示 5×，无页面错误。

### 2026-11-15 — 新增第三人称固定视角

- 新增“第三人称固定”相机：相机位于车头正后方、与车头连线仰角 30°、高于车头 200 m，水平后移 200 / tan(30°) ≈ 346.4 m；朝向与车头一致，俯角固定 -10°，并关闭地图旋转/缩放输入。新增纯几何模块 `src/map/cameraPose.ts` 与 `tests/camera-pose.test.ts`。
- 固定视角采用 50° 竖直视场（`fixedCameraFov` 按画布宽高比换算 Cesium 横向 fov），使位于视轴下方 20° 的车头保持在画面下部；切回驾驶室或自由视角时恢复默认 60° 横向 fov。`CameraMode` 内部值由 `external` 改为 `free`，新增 `fixed`；相机模式不写入存档或设置。
- 原“第三人称（外部视角）”显示名改为“第三人称自由”，仍支持左键旋转、滚轮缩放、35–900 m 距离限制和地形最低高度修正；“视角”菜单现为 第一人称 / 第三人称自由 / 第三人称固定。
- 验证：`npm test` 19 个文件、98 项全部通过；`npm run build` 通过。headless Chromium 从南京南进入驾驶并切换到固定视角：相机高于车头 200.0 m、水平后移 346.6 m、仰角 29.99°、俯角 -10.00°，车头投影在 1440×900 画布的 y ≈ 792（位于底部行程栏之上）；固定视角地图输入关闭，切回自由视角恢复 60° fov、输入和旋转提示；菜单显示“第三人称自由/第三人称固定”且勾选正确，无页面错误。headless SwiftShader 仍黑屏，未作为画面视觉验收。

### 2026-11-15 — 第三人称固定视角支持旋转和高度缩放

- 固定视角默认相对车头高度由 200 m 改为 150 m；默认方位、后上方 30°仰角、-10°俯角、50°竖直视场以及其余相机参数保持不变。重新从其他视角进入固定视角时恢复默认状态。
- 鼠标左键或单指拖动按 0.2°/px 调整绕车方位和俯仰，方位跨 360° 循环，俯仰限制在 -65°至 10°；滚轮按场景缩放高度，范围 20–1500 m。高度变化会同步重算水平跟随距离，方位和俯仰在列车转弯后保留。
- 固定视角继续使用独立于 Cesium 自由相机控制器的输入状态；左键短按仍保留地图选点判定，驾驶中拖动只旋转镜头；拖动越过山体或隧道时仍不做地形遮挡避让。
- 验证：`npm test` 24 个文件、146 项全部通过；新增断言覆盖 150 m 默认值、30°构图、俯仰/方位边界、滚轮方向和 20–1500 m 限幅；`npm run build` 通过。可见 Chromium 从南京南进入驾驶，视角菜单显示“默认高 150 m”与操作提示；暂停后左键拖动和滚轮均产生不同画面帧，切回其他视角再进入会恢复默认状态，控制台错误与警告均为 0。桌面截图保存在 `output/playwright/fixed-camera-{before,rotated,zoomed}.png`，不进入版本控制。真实触屏设备和移动端性能仍未实测。

### 2026-11-15 — 三维地图车站站名标注

- 按需求为三维地图车站增加悬浮站名。新增 `src/map/StationLabelRenderer.ts`，统一管理车站圆点、站名 Entity、驾驶周边刷新和标签防重叠；新增 `src/map/stationLabels.ts` 保存近邻筛选、站名截断和屏幕矩形防重叠纯函数，并新增 `tests/station-display.test.ts` 4 项。
- 选省概览/地图选点显示该省有坐标车站和站名；进入驾驶后自动切换到列车周边标注，不再只显示无文字圆点。驾驶时仅在列车 20 km 内创建车站实体，站名与圆点在 14 km 内显示，11.2–14 km 淡出；最多 120 个周边实体、60 个不重叠站名；列车每移动 2 km 才重筛实体，标签投影最多每 200 ms 重算一次。站名标签为深色半透明底、浅色文字，悬空在圆点上方 12 px。
- 标签防重叠会主动隐藏密集站场或省域视图中的部分站名；相机后方和屏幕外站点不参与。`StationDepartureMap` 的二维悬浮标签同步改为显示具体站名，不再显示通用“车站”。
- 验证：`npm test` 20 个文件、102 项全部通过（含新增 4 项）；`npm run build` 通过。headless Chromium 实测江苏省域概览显示“南京”“南京南”“中华门”“连云港”等站名；北京南进入驾驶后，前方 5.9 km 的“北京”和 10.0 km 的“北京东”站名可见，第三人称自由视角可看到当前“北京南”标签；车站线路图弹出层中南京南站点标签显示为“南京南”。页面无应用错误。正式 `data/`、存档 V1、动力学、拓扑和相机未修改；截图保留在 `output/playwright/station-labels-*.png`，不进入版本控制。
- 已知边界：标签使用固定 30 m 椭球显示高度，不贴地形起伏；防重叠基于估算字宽；20 km/14 km/120 实体/60 标签为兼顾显示与性能的上限，不代表站点全貌。

### 2026-11-03 — 本机 CLI 可用性检查

- 检测到 Antigravity CLI `agy`，路径为 `~/.local/bin/agy`，版本 `1.4.12`；`agy --version` 与 `agy --help` 均正常。Antigravity 桌面应用也已安装。此次未启动交互 TUI，未验证钥匙串鉴权或模型请求。
- 检测到 OpenCode CLI，路径为 `~/.opencode/bin/opencode`，版本 `v2.2.5`；服务状态命令、帮助和模型列表可用。
- OpenCode 当前没有已认证的集成。实际调用 `opencode/deepseek-v4.1-flash-free` 与 `opencode/glm-5.3-flash-free` 均返回 `Free usage limit reached`，要求连接 provider 或订阅 OpenCode Go；因此 CLI 可启动，但本次免费模型调用未成功。Ollama 模型请求曾等待无输出并被中断，尚未确认本机 Ollama 调用能力。
- 此检查仅记录本机开发环境状态，不属于应用运行依赖或部署能力；不包含任何凭据。


### 2026-11-15 — drive 合并 main、轨旁近景分块与驾驶室平视

- 仓库 https://github.com/HurricaneDD/China-Railway-Train-Sim：原 drive `95c0947` 已合入 main 并推送，合并提交 `f3a5324`。本轮新增驾驶更新继续留在 drive，不再次合入 main；既有未提交协作文档和提示词文件保留。
- 借鉴 Japan Rail Sim 的沿里程程序化设施和批量几何、openBVE 的里程布景思路，新增 `sceneryPlan.ts`、`sceneryGeometry.ts`、`SceneryManager.ts`。近景按原区段每 250 m 分块，半径 1,100 m，最多 48 块，每移动 120 m 或区段/网络/地形版本变化重新规划；本线优先、保留重叠块，新块 ready 后卸载远块，失败保留旧图并限频重试，离开场景使进行中的请求失效。远景仍独立使用低亮度细钢轨和简化道床，2.5 km 更新不再承担近处轨枕刷新。
- 近景增加有厚度钢轨、0.72 m 间距实体轨枕、道床肩、护栏/反光立柱和设备箱；相邻映射轨道会抑制侵入其附近的设备，所有设施仅为程序化演示，不是现场设施清单。南京南区域（118.74–118.84°E、31.92–32.00°N）且 OSM 名为“京沪高铁”的非隧道区段增加演示接触网；不从桥隧/layer 推断全国电气化，不编造限速/公里标。
- 新增 `core/trackProfile.ts`：轨面以原始折线顶点的已采样地形高程按原区段里程插值，列车、近景和坡度共用；未知高程不冒充零，坡度失败保留上次值，不因 bridge 标签虚构桥面高度。未改正式数据、拓扑、V1 存档结构或牵引制动公式。
- 按用户追加反馈优化驾驶室视角：平路 pitch 从 -0.12 改为 -0.025 rad（约 -1.43°），眼点为轨面上 2.2 m、机车中心前方 7 m，随车体前向坡度调整眼点与视线。去掉以地形最高表面强制抬升驾驶室相机的做法。新行程默认驾驶室，现有三种视角保留。
- Cesium 画布只占实际驾驶窗口；驾驶室进一步扣除 24 px 顶框和 150 px 驾驶台（窄屏 110 px），修正原整页镜头被侧栏/驾驶台裁切造成的消失点偏移。横向 FOV 58°，竖屏竖直 FOV 上限 55°；驾驶菜单、仪表、窗框与控制布局未改版。
- 验证：`npm test` 21 文件 112 项通过；`npm run build` 通过。新增场景覆盖、重叠缓存复用/释放、采样失败/过期请求、源坐标不变、轨面/坡度一致和驾驶室眼点/FOV 测试。可见 Chrome（Apple M5 / Metal）在真实 Cesium 地形上观察到 48 个已就绪场景块、约 51 个 Primitive，南京周边驾驶累计超过 3.2 km，渲染保持开启；5 s 窗口前进约 200 m、433 次 rAF、p95 帧间隔约 18.8 ms，仅为本机短样本，非移动设备/长途性能承诺。
- 生产构建浏览器实测选站进入驾驶、牵引、三种相机切换与画布尺寸；1440×900 驾驶室 canvas 为 (336,72,1104,620)，外部视角为 (336,48,1104,794)；390×844 驾驶室 canvas 为 (0,68,390,616)，无横向溢出。可见浏览器截图 `output/playwright/cab-eye-headed-desktop.png`、`cab-eye-headed-mobile.png`，控制台无应用错误。headless 环境仍有黑天空/地形未完整显示情况，不作视觉验收。
- 边界：OSM2World/真实建筑/站台/桥隧纵断面尚未接入；不能把近景设施当成真实站场重建。高倍速或慢网可跑出已就绪近景；单段长折线多次回绕时只覆盖最近里程窗口；复杂站场未掌握真实设备位置。未完成完整 UI 金路径、全国连续驾驶、真实手机和远端 Pages 画面验收。详见 `docs/DRIVING-SCENERY-2026-11-15.md`。


### 2026-11-15 — 参照 Japan Rail Sim 重构三维驾驶舱

- 仓库 https://github.com/HurricaneDD/China-Railway-Train-Sim，基线 drive `5f4f6a2`。按用户要求替换上一版 CSS 窗框/空白驾驶台，保留顶部菜单、侧栏操纵、三种视角、动力学、拓扑、正式数据和 V1 存档。新增 `CabRenderer.ts` 与 `cabGeometry.ts`，座舱为 Cesium 场景中的程序化三维几何，不是精确车型复刻。
- 参照 Japan Rail Sim 的 `src/render/train/cab.ts`、`src/main.ts` 与最新 `docs/cab-view.jpg`：驾驶员眼点左偏 0.55 m、轨面上 2.15 m、距前玻璃 1 m；相对车体俯角约 3.81°，采用 55°竖直 FOV（不再误用窄横向 FOV）。近裁剪 0.15 m，使眼前约 0.55 m 的仪表不被裁掉；切回外部视角恢复 1 m 近裁剪。
- 新增实体左侧墙体、窗框/窗台、倾斜仪表台、两块显示器、圆形速度表、雨刷和跟随操纵的手柄；显示器每 100 ms 读取实际速度、牵引、实际制动、列车管压、换向与运行时间。三块屏幕共用双画布纹理图集；不生成虚构限速/信号。座舱只占 3 个 Primitive，切换视角隐藏，销毁时释放图元、纹理和画布。
- 摄像机眼点、视线、座舱和手柄共享同一个车体坐标系与平滑航向/坡度。在 Cesium `scene.preUpdate` 同步更新相机和座舱，避免独立 rAF 引发的快速行驶时包围球/相机帧错位与座舱被错误裁掉。Viewer 使用 `scene3DOnly:true`，避免米制局部几何在未使用的 2D/Columbus 模式下被当作 ECEF 切分/投影。移除旧 CSS 驾驶台及画布扣除 24/150 px 的裁切规则，三维驾驶舱完整占据实际驾驶显示区。
- 验证：`npm test` 22 文件 116 项全部通过；`npm run build` 类型检查及静态多页面构建通过。新增/更新眼点与玻璃距离、55°竖直 FOV、任意航向/坡道同坐标系、仪表值/10Hz节流、图元数量和退出/销毁回归。Chromium 实际起步检查：3 秒内前进约 37.2 m，181 个 postRender 帧中座舱绘制命令缺失 0 帧，图元总数约 54、座舱近裁剪 0.15 m。
- 使用生产构建在可见浏览器检查南京南车站出发、驾驶舱、三种相机切换和 390×844 布局；截图 `output/playwright/cab-japan-reference-desktop.png` 与 `cab-japan-reference-mobile.png`。参考对照与具体限制见 `docs/CAB-REBUILD-2026-11-15.md`。
- 边界：三维仪表和手柄目前随真实操纵状态显示，鼠标/触摸操纵继续使用侧栏；未加入头部自由转动、真实车型内饰、车体悬挂或雨刷操作。竖屏沿用真实光学视场，会裁掉部分侧向仪表；外部仍为长方体车辆。原有地形/铁路纵断面、桥隧穿地形、场景生成边界继续存在，未完成真实手机或全国长途视觉验收。


### 2026-11-15 — 默认启用陡坡牵引辅助

- 仓库 https://github.com/HurricaneDD/China-Railway-Train-Sim，当前 `drive` 基线 `0861a7c`；本轮为本地实现，未提交/推送/合并。保留开发前已有的 AGENTS.md 协作约定、CLI 记录及未跟踪提示词文件。
- 仅修改 `src/config.ts`、`src/core/dynamics.ts`、`src/core/session.ts`、`src/components/DrivingHud.vue`、`tests/session.test.ts`，新增 `tests/steep-grade-assist.test.ts`；同步本文。全国数据、地形采样、道岔拓扑、常规车辆/牵引/黏着/撒砂/制动参数及 V1 存档格式未改。
- 参数：默认开；60‰、80% 手柄、实际制动 ≤0.1%；8 km/h 启动门槛；0.15 m/s² 目标加速度，12–15 km/h 线性减去加速余量；750 kN 总牵引封顶；正常牵引连续足够 1 秒模拟时间退出锁定。物理每步从常规请求/含撒砂黏着上限算起，补正缺口并临时放宽两道上限，不直接写速度/里程。
- 合成验收（346 t，1/60 s，满柄、无砂、180‰）：已松闸静止起步总力 **658.198 kN**，10 秒 **5.4009 km/h**，300 秒 **15.0000 km/h**；稳态总力 **607.086 kN**。从沿指令方向 **−2 km/h** 倒滑到恢复正速度 **3.0833 秒**，换向器 −1 / 坡度 −180‰ 得到同样结果。全制动按原四秒行程释放后亦可恢复爬坡。
- 坡顶验收：陡坡逐步变缓时补力逐步下降，平道第一物理步补力归零，速度增加 **0.04590 km/h**，与原满柄平道动力学完全一致；连续 60 步（1 秒）清除锁定。收柄、制动输入、中立、实际换向和驻车均覆盖下一步撤销；正常牵引足够、平道/普通坡/下坡/低牵引/制动逐步与无辅助结果一致，手动撒砂计时和补力缺口独立验证。
- 验证：`npm test` **23 文件 139 项通过**（新增陡坡合成测试 21 项、会话回归 2 项）；`npm run build` 类型检查及 Vite 构建通过；`git diff --check` 通过。可见 Chromium 从南京南出发后，用合成坡度单步更新动力学并刷新真实 HUD：658.198 kN 总牵引时显示“陡坡牵引辅助”，与“黏着不足”/“撒砂未启用”分行显示，状态卡无横向溢出；制动输入下一步补力归零、辅助提示消失，浏览器错误 0。截图 `output/playwright/steep-assist-desktop.png`。该 UI 检查使用注入的合成坡度，不表示已验证真实线路180‰纵断面或完整UI金路径。


### 2026-11-15 — 最近车站分为上一最近站与下一最近站

- 仓库 https://github.com/HurricaneDD/China-Railway-Train-Sim，分支 `drive`；本轮为本地修改，未提交、推送或合并。保留开发前已有的陡坡牵引辅助、协作文档和未跟踪提示词等工作。
- 新增 `src/core/nearbyStations.ts`，按运动方向区分接近/远离并各取最近站，保留现有直线距离口径，公里数精确到 0.1 km。会话每真实秒缓存一次，物理 tick 只记录实际运动符号；停止后沿用方向，停车换向立即更新，新行程/读档清除旧缓存。无候选显示“—”；不把重合或正侧向站点强行归类。
- 底部行程栏由五项改为六项：距离、运行时间、省份、线路、上一最近站、下一最近站。长站名省略时公里数仍独立保留；≤640 px 为三列两行、84 px 高，地图与控制抽屉同步沿用该行程栏高度变量。操作说明和悬浮提示明确直线距离及每秒更新。
- 验证：`npm test` 24 文件、144 项全部通过（新增纯函数 3 项、会话 2 项）；覆盖两方向最近距离、经过站点、倒车/倒滑、停车、正侧向/重合/无效坐标、缺少候选、真实时间缓存、50×、换向、新行程与读档。`npm run build` 通过；主页面仍含 Cesium 标签、检查页不含。生产构建在可见 Chromium 从南京南实际进入驾驶，显示上一最近站“南京南 · 0.0 km”、下一最近站“中华门 · 4.8 km”；1440×900 与 390×844 无横向溢出、公里数完整，控制台错误/警告均为 0。截图 `output/playwright/nearby-stations-desktop.png` 与 `nearby-stations-mobile.png`（不进入版本控制）。
- 已知边界：这是接近/远离的地理近邻提示，不是时刻表停站顺序或沿选定路线的里程；可能选到邻线站。高倍速每真实秒可行进较远距离，站点及距离允许滞后一个刷新周期。正式数据、拓扑及 V1 存档格式未改。

### 2026-11-17 — 高海拔地区车站文字标记贴地修复

- 用户反馈高海拔地区车站文字标记看似显示在地下。原因：`StationLabelRenderer` 把车站圆点和站名固定在 WGS84 椭球高 30 m，青藏高原等高海拔车站的实测地形远高于该高度，标记因此埋入山体。
- 修复仅涉及 `src/map/StationLabelRenderer.ts` 与 `src/config.ts` 注释：圆点和站名 Entity 改用 `HeightReference.RELATIVE_TO_GROUND`，随地形瓦片加载自动保持在地形表面上方 `markerHeight`（30 m）；地形未加载时按椭球面显示，不阻塞标注。
- 标签屏幕防重叠和相机距离判断不再使用固定椭球位置，改为在每次重算时通过 `scene.globe.getHeight` 读取当前已加载地形高度后再投影，与 RELATIVE_TO_GROUND 的实际渲染位置一致；地形未加载区域回退椭球面。
- 验证：`npx vue-tsc --noEmit` 通过；`npm test` 24 个文件、146 项全部通过；`npm run build` 通过。未在真实浏览器中目视验收高海拔地区效果；正式数据、拓扑、动力学、存档 V1 与相机未修改。
- 已知边界：地形瓦片尚未加载完成时，标签屏幕投影短暂按椭球面计算，可能与实际渲染位置有数像素偏差；标记仍不代表真实站台、股道或站房标高。

### 2026-11-17 — 开始游戏改为“先选省份 → 省份地图预览”

- 仓库 https://github.com/HurricaneDD/China-Railway-Train-Sim，分支 `drive`；本轮为本地修改，未提交、推送或合并。保留开发前已有的高海拔车站标注修复、协作文档等未提交工作。
- 用户要求：开始游戏、选择站点前先点选一个具体省份，再进入该省地图预览，在预览中可搜索该省车站或地图选点开始驾驶。改动 `src/components/NewGamePanel.vue`（两步面板）、`src/App.vue`（流程编排、预览点选、省份复位）、`src/style.css`（省份步骤与省份条样式）。
- 行为变化：`newGame` 不再默认加载江苏；省份加载成功后才进入预览；车站检索固定限定当前省份并移除“全国搜站/全部省份”入口；省份预览地图可直接点选铁路位置出发，也可点车站圆点打开车站线路图；关闭线路图后恢复地图点选；“更换省份”回到第一步并清理上一省预览。
- 验证：`npm test` 24 文件、146 项全部通过；`npm run build`（vue-tsc + Vite）通过，主页面仍含 Cesium 标签、检查页不含。以 headless Chromium（SwiftShader）在开发服务器 8062 实测：开始菜单 → 第一步显示 33 个省份且无默认选中 → 点江苏进入预览（当前省份条、88 个有坐标车站、检索限定江苏）→ 搜“南京”返回 8 条均为江苏省 → 切换“地图选点”标签页 → “更换省份”回到第一步 → 再选安徽进入预览（98 站）；点车站圆点打开“南京南 NKH”车站线路图，关闭后回到预览；点徐盐客专线位置成功进入驾驶，HUD 显示江苏省、徐盐客专线、0.0 km/h。控制台应用错误 0。另以 390×844 移动端仿真检查：省份网格 33 项可滚动、面板无横向溢出，省份条与“全屏地图选点”按钮均未溢出。临时调试代码与验收脚本已移除，正式数据、拓扑、动力学、存档 V1 未修改。

### 2026-11-18 — 车站始发弹窗文案精简与线路图加大

- 仓库 https://github.com/HurricaneDD/China-Railway-Train-Sim，分支 `drive`；本轮为本地修改，未提交、推送或合并。保留开发前已有的省份两步流程、高海拔车站标注修复、陡坡辅助等工作。
- 用户要求：删除车站始发弹窗中的“车站周边线路图”标题及“直接点击线路选择始发位置；可滚轮缩放、拖动平移。”“点击线路选择”“高德底图使用 GCJ-02…”和“方向仅决定初始朝向…”等说明文字；把车站名、电报码、省份、市区与“选择始发线路与方向”同行放置；加高周边线路图；缩窄“选择始发线路与方向”右侧栏目。
- 改动 `src/components/StationDepartureDialog.vue`：头部改为“标题 + 车站信息”同一标题行（窄屏自然换行），删除地图面板标题/说明/徽标、底图与 GCJ-02 说明、右侧底部说明；对话框高度改为 `min(92vh, 960px)`、最大 `min(97vh, 1040px)`，地图最小高度 420 px；两栏比例由 `1.65fr / minmax(330px, .85fr)` 调整为 `2.35fr / minmax(292px, .65fr)`，桌面右侧实测 292 px、地图 850×715 px（1440×900）。`src/components/StationDepartureMap.vue` 同时移除地图底部操作提示及其样式。
- 验证：`npx vue-tsc --noEmit` 通过；`npm test` 24 文件、146 项全部通过；开发服务器 8062 + headless Chromium 打开南京南车站始发弹窗，1440×900、1100×800、900×800、390×844 四档均无横向溢出，标题与车站信息同行（390 px 下换行），右侧栏 292 px、地图高度 715/623/460/380 px；控制台无应用错误。临时截图脚本位于忽略的 `output/`，未进入版本控制。正式数据、拓扑、动力学和存档 V1 未修改。
- 已知边界：本次只调整文案与布局，选线、方向、最近线路和地图缩放/平移/点击命中逻辑未变；删除地图内提示后，操作说明仅保留在画布的 `aria-label` 和题目已有的按钮/图例中。

### 2026-11-19 — 车站始发头部车站/城市字号加大

- 仓库 https://github.com/HurricaneDD/China-Railway-Train-Sim，分支 `drive`；本轮为本地修改，未提交、推送或合并。保留上一轮车站始发弹窗文案精简与布局调整。
- 用户要求放大车站和城市字体，并在站名后补“站”。修改 `src/components/StationDepartureDialog.vue` 的 `.departure-station`：车站名 18 px / 600 字重，省份/市区 17 px，电报码 16 px 并保留 Barlow Condensed 与字距；新增 `src/data/stationDeparture.ts` 的 `stationDisplayName()`，对缺少“站”后缀的原始站名补一次，已有“站”不重复。`StationDepartureMap.vue` 的车站悬浮标签也改用该显示名，保证标题与地图一致。标题行换行、右侧栏宽度和地图高度不变。
- 验证：`npx vue-tsc --noEmit` 通过；`npx vitest run tests/station-departure.test.ts` 6 项通过（新增“南京→南京站、南京南→南京南站、测试站不重复”）。开发服务器 8062 + headless Chromium 实测 1440×900：车站信息行 258×25 px、标题行仍同行，显示“南京南站 NKH · 江苏省 南京市”；390×844 下自然换行，标题行高 57 px、无横向溢出。正式数据、拓扑、动力学和存档 V1 未修改。

### 2026-11-19 — 第三人称固定视角改为“拖动转向、滚轮调位”

- 仓库 https://github.com/HurricaneDD/China-Railway-Train-Sim，分支 `drive`；本轮为本地修改，未提交、推送或合并。保留此前其他 Agent 的省份两步流程、车站标注、三维座舱和陡坡辅助等未提交工作。
- 用户要求：第三人称固定视角下，左键上下左右拖动只改变镜头朝向、不改变相机位置；同时把拖动方向逻辑反转。只有滚轮缩放才改变相机高度和位置。
- 修改 `src/map/cameraPose.ts`：`fixedCameraPose` 的位置只由车头与滚轮高度决定，始终位于车头正后方并保持 30° 仰角；`view.yaw`/`view.pitch` 只参与相机 heading/pitch，不再影响位置。`rotateFixedCamera` 的水平和垂直符号反转（向右拖看右、向下拖看下），俯仰仍限制 -65° 至 10°；`zoomFixedCamera` 继续调整 20–1500 m 相对高度，并因保持 30° 位置关系而同步改变水平后移距离。相机 heading 统一归一到 0–360°。
- `DrivingHud.vue` 固定视角操作提示改为“左键/单指拖动转动镜头 · 滚轮调整高度与距离”。`tests/camera-pose.test.ts` 更新拖动/滚轮断言：拖动前后相机经纬度与高度完全一致，滚轮前后朝向一致但位置改变。
- 验证：`npm test` 24 个文件、147 项全部通过；`npm run build`（vue-tsc + Vite）通过。开发服务器 8062 + headless Chromium（南京南、固定视角）：向右下拖动 100×50 px 后 heading +20.0°、pitch -10.0°，相机经纬度和高度变化 0；滚轮 120 单位后相对高度 150→125.29 m，相机位置随之改变（约 0.00044°），heading/pitch 不变，仰角保持 29.99°；继续反向滚轮高度与位置再次变化，控制台无应用错误。headless SwiftShader 仍黑屏，未作画面视觉验收。
- 已知边界：拖动只旋转镜头，视线偏离后列车可能离开画面；触摸端没有双指缩放手势；相机仍不做地形遮挡、隧道或陡坡避让。正式数据、拓扑、动力学和存档 V1 未修改。

### 2026-11-19 — 出发位置面板加宽、标题缩小与省份条紧凑化

- 仓库 https://github.com/HurricaneDD/China-Railway-Train-Sim，分支 `drive`；本轮为本地修改，未提交、推送或合并。保留同日车站始发弹窗的字号与站名后缀调整。
- 用户要求：选择省份后的“选择出发位置”大标题小一点；“当前省份 / 省份 / 有坐标车站数”显示区域窄一点；车站名录位置太窄小，建议加宽。后续澄清“加宽”指纵向高度，而非横向宽度。
- 改动 `src/components/NewGamePanel.vue`（第二步 `<h2>` 增加 `compact` 类）与 `src/style.css`：标题 26 px → 22 px；面板宽度保持 450 px（≤900 px 仍为 410 px、≤600 px 全宽），未横向加宽；省份条上下内边距 14/16 → 8/9 px（高 56 → 43 px）。同时压缩新游戏面板头部（28/20 → 18/12 px）、标签按钮（13 → 10 px）、内容区上下内边距（22 → 14 px）、搜索框（46 → 42 px）、结果标题上边距（22 → 14 px）和页脚（16 → 12 px），把纵向空间让给 `.station-results`。
- 验证：开发服务器 8062 + headless Chromium 实测 1440×900：车站名录可视高度 393 → 463 px（约 6 → 7 行），900×800 下 293 → 363 px，390×844 下 399 → 457 px；面板与列表宽度保持原值，无横向溢出，搜索、城市筛选和车站行点击逻辑未改。`npx vue-tsc --noEmit`、`npm run build` 通过。正式数据、拓扑、动力学和存档 V1 未修改。

### 2026-11-19 — 车站名录行紧凑化、地区标注右移与直辖市显示区县

- 仓库 https://github.com/HurricaneDD/China-Railway-Train-Sim，分支 `drive`；本轮为本地修改，未提交、推送或合并。保留同日“选择出发位置”面板的纵向高度调整。
- 用户要求：车站名录中每行显示框小一点；省份/市区小字移到车站名右侧；直辖市不重复显示“北京市 北京市”，改为“xx市 xx区”。同时询问现有车站资料能否完成直辖市区县显示。
- 数据可行性：`data/stations.json` 没有独立区县字段，`city_raw` 在直辖市也只是市名；但 123 个直辖市车站的 `address` 均以“市名 + 区/县”开头（如“北京市朝阳区…”“重庆市酉阳土家族苗族自治县…”），可稳定提取，因此可以完成。提取只用于显示，不写回数据、搜索或存档。
- 改动 `src/data/stations.ts`（新增 `stationRegionLabel`）、`src/components/NewGamePanel.vue`（小字移到站名右侧）、`src/style.css`（行内边距 13 → 9 px、行高 66 → 43 px、`.station-name` 横向排列）。新增 `tests/station-region.test.ts`。
- 验证：`npm test` 25 文件、150 项全部通过（新增 3 项直辖市/普通省份/回退用例）；`npm run build` 通过。开发服务器 + headless Chromium 打开北京市名录，行高 43 px、列表 463 px 高显示约 10–11 行，前几行为“安定 北京市 大兴区”“北京 北京市 东城区”等；1440×900 与 390×844 均无横向溢出，小字未截断。正式数据、拓扑、动力学和存档 V1 未修改。

### 2026-11-19 — 陡坡牵引辅助支持 300‰ 以上坡度

- 仓库 https://github.com/HurricaneDD/China-Railway-Train-Sim，分支 `drive`；本轮为本地修改，未提交、推送或合并。保留同日车站名录和第三人称固定视角等未提交工作。
- 用户反馈坡度大于 300‰ 时列车仍爬不上去。原因：辅助的目标力本身会随坡度增大，但 `train.steepGradeAssist.maxTotalForce` 仍为 750 kN；346 t 编组在 300‰ 时坡道力约 975 kN，目标总力约 1,032 kN，被 750 kN 截断后仍无法抵消重力（旧上限大约在 208‰ 以上就不足）。
- 将 `src/config.ts` 的 `maxTotalForce` 提高到 4,000,000 N，高于当前编组整列重力（约 3.39 MN），因此有限地形坡度下补力不会再先撞力上限；`src/core/dynamics.ts` 只补充注释，触发条件、目标加速度、12–15 km/h 收力、15 km/h 爬行、撤销与 1 秒退出规则、常规牵引/黏着/撒砂/制动及物理积分公式均未改。平地、普通坡、下坡、低手柄、制动等工况仍与无辅助逐帧一致。
- 合成验收（346 t、1/60 s、满手柄、无砂）：300‰ 起步总力约 1,032 kN，加速度约 0.165 m/s²（含静止滚动阻力），300 秒稳定 15 km/h；350‰ 总力约 1,178 kN，1000‰ 总力约 2,456 kN，均可起步并稳定 15 km/h。180‰ 原有数值保持 658.198 kN、10 秒 5.4009 km/h、300 秒 15 km/h。任意有限坡度的目标力上限为整列重力 + 目标加速度余量（约 3.45 MN），低于 4,000 kN 上限。
- 验证：`npm test` 25 文件、150 项全部通过（更新 `tests/steep-grade-assist.test.ts`，覆盖 300‰/350‰/1000‰ 并断言力上限高于整列重力）；`npm run build`（vue-tsc + Vite）通过。正式数据、拓扑、存档 V1 和其他动力学参数未修改。
- 已知边界：4,000 kN 是数值保护上限，不是真实机车能力；极端坡度下的牵引力和等效黏着系数不具备真实物理意义，也不代表真实铁路可爬。辅助仍不修正线路数据或真实纵断面，不提供坡中停车/驻坡补偿。

### 2026-11-20 — 第三人称固定视角触屏双指缩放

- 仓库 https://github.com/HurricaneDD/China-Railway-Train-Sim，分支 `drive`；本轮为本地修改，未提交、推送或合并。保留此前其他 Agent 的省份两步流程、车站标注、三维座舱、陡坡辅助等未提交工作。
- 用户要求：触屏端在第三人称固定视角下通过双指捏合调整镜头高度，功能与鼠标滚轮类似。
- 修改 `src/map/cameraPose.ts`：新增 `zoomFixedCameraByScale(view, scale)`，双指张开（scale > 1）降低高度/拉近，双指收拢（scale < 1）升高高度/拉远，限制 20–1500 m，只改变 `height` 以及由它决定的位置，不改变 yaw/pitch。`src/map/CesiumMap.ts` 在既有 Cesium `ScreenSpaceEventHandler` 上注册 `PINCH_START`/`PINCH_MOVE`/`PINCH_END`：第二指按下时停止单指旋转并进入捏合，`PINCH_MOVE` 用事件前后两指距离比缩放，`PINCH_END`、失焦和切换视角清理捏合状态；单指触屏拖动仍只改变朝向。`DrivingHud.vue` 固定视角提示改为“左键/单指拖动转动镜头 · 滚轮/双指捏合调整高度”。
- 验证：`npm test` 25 个文件、151 项全部通过（`tests/camera-pose.test.ts` 新增 1 项捏合比例/边界/朝向不变断言）；`npm run build`（vue-tsc + Vite）通过。开发服务器 8062 + 390×844 触屏仿真（`has_touch` + CDP 双指事件）：双指张开后相对高度 150→60.81 m，收拢后回到 150 m；相机位置随高度改变，heading/pitch 不变，仰角保持 29.99°；捏合结束后单指拖动仍可旋转（100×20 px 对应 +10°/-4°）且位置不变；`fixedPinching`/`fixedDragging` 均复位，控制台无应用错误。headless SwiftShader 仍黑屏，未作画面视觉验收。
- 已知边界：只支持双指捏合缩放，不支持双指旋转或平移；手势依赖 Cesium 的 `PINCH` 事件和浏览器触摸支持；相机仍不做地形遮挡、隧道或陡坡避让。正式数据、拓扑、动力学和存档 V1 未修改。

### 2026-11-20 — 车站站名字号增大、补“站”与圆点/文字同步淡入

- 仓库 https://github.com/HurricaneDD/China-Railway-Train-Sim，分支 `drive`；本轮为本地修改，未提交、推送或合并。保留此前其他 Agent 的省份两步流程、车站标注、三维座舱、陡坡辅助和触屏捏合等未提交工作。
- 用户指出当前悬空站名字体偏小，要求放大；站名后补“站”（如“北京南”显示“北京南站”）；绿点不应先瞬间出现、站名随后慢慢出现，二者应同步渐变。
- `src/config.ts`：`stationLabels.fontSize` 由 13 px 提高到 16 px，标签碰撞框高度由 20 提高到 26 px；`labelOffsetY` 保持 12 px。
- `src/map/stationLabels.ts`：`stationLabelText` 在原始站名后补一次“站”（已有“站”不重复）；超过 14 字时截断为“…站”，保证显示名仍以“站”结尾。
- `src/map/StationLabelRenderer.ts`：驾驶时绿点原来只有 `distanceDisplayCondition`，而站名另有一个 `translucencyByDistance`，因此接近 14 km 时绿点先出现、站名后淡入。现让绿点和站名共用同一个 `NearFarScalar(11200, 1, 14000, 0)` 透明度带，20 km 实体池中二者从约 11.2 km 起同步淡入、到 14 km 同步消失；没有新增逐帧透明动画，仍是距离驱动的显示渐隐。
- 更新 `tests/station-display.test.ts`：覆盖“南京南→南京南站”、已有“站”不重复、超长名称以“…站”结尾、字号不小于 16 px。二维车站线路图此前已使用 `stationDisplayName` 补“站”，本次未改。
- 验证：`npm test` 25 个文件、151 项全部通过；`npm run build`（vue-tsc + Vite）通过，主页面仍含 Cesium、检查页不含 Cesium 标签。开发服务器 8062 + headless Chromium：北京市域概览显示“北京站”“北京南站”“八达岭长城站”等 16 px 站名；北京南进入驾驶后前方“北京站”“北京东站”正常显示，读取实体属性确认每个车站的绿点与站名 `near/far/values` 完全一致（11200/1/14000/0），控制台无应用错误。正式数据、拓扑、动力学、相机和存档 V1 未修改。
- 已知边界：淡入/淡出仍按相机距离而非实体创建时间；相机已在 11.2 km 内时新建的实体与站名会同时以全不透明度出现，但不会再出现绿点先于站名的错位。站名增大后防重叠会隐藏更多密集站场的名称，圆点仍保留。

### 2026-11-20 — 始发省份选择隐藏澳门特别行政区

- 仓库 https://github.com/HurricaneDD/China-Railway-Train-Sim，分支 `drive`；本轮为本地修改，未提交、推送或合并。保留此前车站名录与面板调整。
- 用户要求：始发界面选择省份时删除“澳门特别行政区”。数据核对：`provinces_index.json` 仍有澳门 65 个线路 feature、925 个点、38.6 KB，但 `stations.json` 中澳门车站为 0；因此它不是完全没有线路，而是没有车站数据，无法进入车站出发流程。
- 改动仅限 `src/components/NewGamePanel.vue`：新增 `HIDDEN_START_PROVINCES = ['澳门特别行政区']` 与 `selectableProvinces`，省份网格和“点选省份（N 个省级线路数据）”计数改用该列表（33 → 32）。`provinces_index.json`、GeoJSON、车站数据、搜索和拓扑均未修改。
- 验证：开发服务器 8062 + headless Chromium 打开第一步，显示“01 / 点选省份（32 个省级线路数据）”，共 32 个按钮，无“澳门”项，最后一项为香港；无横向溢出。`npx vue-tsc --noEmit`、`npm run build` 通过。正式数据、拓扑、动力学和存档 V1 未修改。

### 2026-11-20 — 始发省份改为中国省级行政区划图选择

- 仓库 https://github.com/HurricaneDD/China-Railway-Train-Sim，分支 `drive`；本轮为本地修改，未提交、推送或合并。保留同日车站名录与面板调整。
- 用户要求：始发界面选择省份改为“给定一个中国省级行政区划图，可以点图上的省份块来选择进入驾驶的省份”。
- 数据：从 [Supeset/China-GeoData](https://github.com/Supeset/China-GeoData) 的 `china_province_full.geojson`（MIT，© 2025 圈集）生成 33 个省级 SVG 路径，使用 35° 参考纬度等距投影和 Douglas-Peucker 简化，保留省界内环以正确显示北京/天津等飞地；澳门未绘制，台湾保留但所有数据版本都无 rail 线路索引（cnrail 当前瓦片源不含台湾 rail 图层），显示为灰色。生成结果在 `src/data/chinaProvinces.ts`，生成源文件不进入运行包；新增 `THIRD_PARTY_NOTICES.md` 记录 MIT 许可。
- 新增 `src/components/ProvinceMap.vue`：33 个可点击 SVG 省块、站名标签与引线、悬停/键盘高亮、悬停读数、禁用态和无障碍标签；点击可选出省调用现有 `chooseProvince`。`NewGamePanel.vue` 第一步由 4 列省内按钮网格改为地图，地图步骤面板加宽到 900 px；≤700 px 额外显示 3 列快速列表。第二步布局、车站名录和澳门过滤逻辑不变。
- 验证：`npm test` 26 文件、153 项全部通过（新增 `china-provinces.test.ts` 2 项）；`npm run build` 通过。开发服务器 + headless Chromium 实测：1440×900 地图 842×630、33 个 SVG 省块，北京/天津/上海/香港省块中心命中各自 path（省界内环保留正确），点击北京/上海/江苏可进入对应省份预览，台湾悬停显示“暂无车站数据”且点击不进入；390×844 下地图 + 3 列快速列表无横向溢出。正式数据、拓扑、动力学和存档 V1 未修改。

### 2026-11-20 — 省级地图兰伯特投影、缩放控制与真实加载进度

- 仓库 https://github.com/HurricaneDD/China-Railway-Train-Sim，分支 `drive`；本轮为本地修改，未提交、推送或合并。保留同日省级行政地图选省。
- 用户要求：省级地图默认缩放稍大；支持滚轮和＋/－按钮缩放；地图形状改为兰伯特投影；点选省份后全屏显示“正在加载线路和车站数据…”并有实际意义的进度条。
- 地图：`output/mapgen` 临时生成脚本改为 Lambert conformal conic（标准纬线 25°N/47°N、中央经线 105°E、原点 35°N），重新生成 `src/data/chinaProvinces.ts`（33 个省级区域，Macau 未绘制）；`ProvinceMap.vue` 增加动态 viewBox、默认 1.05 倍缩放、滚轮光标锚点缩放、右侧＋/－/复位按钮、拖动平移和点击/拖动阈值；标签字号和引线圆点按缩放反向补偿。
- 加载：`fetchJson` 增加可选 `onProgress`，使用流式读取按 `Content-Length` 报告下载字节；`RailNetwork.loadProvince` 增加下载/解析/完成阶段回调，解析每 500 个 feature 上报并让出事件循环；`RailwayRepository.load` 透传回调。`App.vue` 增加全屏 `province-loading` 遮罩、真实百分比、MB/feature 明细和 99% 预览阶段；单页小 loading 指示器在该遮罩显示时隐藏。
- 验证：`npm test` 26 文件、153 项全部通过；`npm run build` 通过。开发服务器 + headless Chromium 实测：默认 viewBox `23.81 20.08 952.38 803.33`，＋按钮、滚轮、复位、拖动均改变/恢复视图且点击省份仍可进入预览，拖动不会误选省；新疆 3.2 MB 数据在 900 KB/s 限速下进度从 0% → 14%（533 KB/3.2 MB）→ 35% → 100%，详情包含“正在解析线路几何 · 3,001 / 8,519 条”；无横向溢出。正式数据、拓扑、动力学和存档 V1 未修改。

### 2026-11-20 — 省份选择页居中放大、默认 2 倍与文案精简

- 仓库 https://github.com/HurricaneDD/China-Railway-Train-Sim，分支 `drive`；本轮为本地修改，未提交、推送或合并。保留同日省级地图、兰伯特投影和加载进度。
- 用户要求：删除第一步“01 / 点选省份（32 个省级线路数据）”、“点击地图上的省份色块”、可始发/暂无车站数据图例及说明、“数据仅保存在你的浏览器中”；默认缩放改为 2.0；第一步窗口居中；地图显示区域加高加大。
- 改动 `NewGamePanel.vue`：删除第一步标题行、图例/说明行和页脚（仅第二步保留页脚）；第一步只保留地图、来源链接和移动端省份列表。`ProvinceMap.vue`：`DEFAULT_ZOOM = 2`，新增 `DEFAULT_CENTER = { x: 640, y: 480 }` 使 2 倍视图偏向东中部；复位回到该视图；只显示完整落在 viewBox 内的省名，避免边缘半截字；默认读数提示删除，仅悬停时显示省名/车站数。`style.css`：第一步面板 `top/bottom: 16px`、`left: 50%`、`translateX(-50%)` 水平居中，宽 `min(960px, calc(100vw - 32px))`；≤1000 px 全宽，≤600 px `left:0`、取消 transform；地图容器占满剩余高度，移动端仍按地图宽高比并保留快速列表。
- 验证：`npm test` 26 文件、153 项全部通过；`npm run build` 通过。开发服务器 + headless Chromium 实测 1440×900：面板 x=240、宽 960，地图 902×733（原 900 面板下约 842×630），默认 viewBox 为 `390 269.13 500 421.75`（2 倍、东中部）；目标文案和页脚均不再出现在 DOM 中。900×800 面板 x=16、宽 868、地图 810×633；390×844 面板全宽、地图 346×292、快速列表可用，均无横向溢出。正式数据、拓扑、动力学和存档 V1 未修改。

### 2026-11-21 — 车站始发线路图支持双指缩放

- 仓库 https://github.com/HurricaneDD/China-Railway-Train-Sim，分支 `drive`；本轮为本地修改，未提交、推送或合并。保留此前省级地图、加载进度和面板调整。
- 用户要求：选择始发线路与方向界面的地图支持移动端双指缩放。
- 改动 `StationDepartureMap.vue`：用 PointerEvents 的 `pointers` Map 跟踪多指；第二指按下时进入 pinch 状态，以起始两指中点为锚点按距离比缩放，再按中点位移平移；松开一指后剩余手指继续平移，捏合或拖动结束不触发选线；`pointercancel` 清理并保持剩余手指可平移。`src/map/junctionMap.ts` 新增纯函数 `pinchView`，复用 `zoomViewAt`/`panViewBy` 并受 0.4–35 倍初始适配比例限制。
- 验证：新增 `tests/junction-map.test.ts` 双指捏合用例（中心缩放、中点平移、最大比例限制），`npm test` 26 文件、154 项全部通过；`npm run build` 通过。390×844 触屏仿真从南京南打开线路图，双指张开后画布比例尺从 2 km 变为 1 km，地图内容明显放大，未选中任何线路；`canvas.toDataURL` 前后不同，控制台无应用错误。正式数据、拓扑、动力学和存档 V1 未修改。

### 2026-11-21 — 第二步车站选择界面文案精简

- 仓库 https://github.com/HurricaneDD/China-Railway-Train-Sim，分支 `drive`；本轮为本地修改，未提交、推送或合并。
- 用户要求：删除选好省份、选择车站界面的“数据仅保存在你的浏览器中”和“检索范围已限定为xx省；也可直接点击预览地图上的车站圆点出发”。
- 改动 `NewGamePanel.vue`：删除车站检索页底部的 `fine-print` 说明和整个 `panel-footer`（同时移除两处 idle/busy 页脚文案）；`style.css` 删除已无引用的 `.panel-footer` 与 `.new-game-panel .panel-footer` 规则。步骤二的省份条、标签页、搜索框、城市筛选、结果计数和车站列表逻辑不变。
- 验证：`npm test` 26 文件、154 项全部通过；`npm run build` 通过。1440×900 与 390×844 实测两段文案均不在 DOM 中，页脚不存在；1440 车站列表可视高度 533 px（原 463 px），390 为 527 px，无横向溢出。正式数据、拓扑、动力学和存档 V1 未修改。

### 2026-11-21 — 省份地图支持双指缩放并抑制长按读数

- 仓库 https://github.com/HurricaneDD/China-Railway-Train-Sim，分支 `drive`；本轮为本地修改，未提交、推送或合并。
- 用户要求：选择省份地图在移动端支持双指缩放；手指长按省份不应显示该省车站数。
- 改动 `ProvinceMap.vue`：用 `pointers` Map 跟踪多指；第二指按下进入 pinch，按两指距离比围绕起始中点缩放，并按两指中点增量平移，沿用 1–8 倍限制；松开一指后剩余手指继续平移，捏合结束通过 `suppressClick` 不误选省份。`enter`/`onFocus` 只对鼠标悬停和键盘 `:focus-visible` 设置读数；触摸 pointerdown 清空悬停，触摸 focus 不再显示车站数；`pointercancel` 清理多指状态。缩放按钮和滚轮行为不变。
- 验证：`npm test` 26 文件、154 项全部通过；`npm run build` 通过。390×844 触屏仿真：双指张开后 viewBox 宽度由 500.00 变为 230.77、地图明显放大；长按江苏 900 ms 期间和松开后均无 `.province-map-readout`；普通触摸轻点仍能进入省份预览。正式数据、拓扑、动力学和存档 V1 未修改。


### 2026-11-21 — 增加 2× 模拟倍速

- 用户要求增加 2 倍速。`APP_CONFIG.simulation.speedOptions` 从 `[1, 5, 10, 20, 30, 50]` 扩展为 `[1, 2, 5, 10, 20, 30, 50]`；HUD 顶部“模拟速度”菜单自动渲染七档，`GameSession.setSimulationSpeed` 的既有白名单校验同步接受 2×。
- 物理仍为 1/60 s 固定步长，倍速只放大累加器；每帧 300 步、最大 100 ms 帧差、切换清空累加器、新行程/读档回到 1× 均不变。
- `App.vue` 帮助文案、`README.md`、开发状态和测试同步更新；`tests/session.test.ts` 的倍速白名单用例增加 2× 断言。
- 正式 `data/`、拓扑、动力学、相机和存档 V1 未修改。验证：`npm test` 26 个文件、154 项全部通过；`npm run build` 通过；HUD 七档菜单由配置驱动。

### 2026-11-21 — 第三人称后方/前方视角

- 仓库 https://github.com/HurricaneDD/China-Railway-Train-Sim，分支 `drive`；本轮为本地修改，未提交、推送或合并。保留同日省份地图、站名、2× 倍速等未提交工作。
- 用户要求：现有“第三人称固定”名称改为“第三人称后方”；新增“第三人称前方”，相机位于机车头前方，默认位置与后方视角关于车头对称，镜头朝向与机车头朝向相反；拖动、滚轮和双指捏合等其余功能与后方一致。
- 修改 `src/types.ts`：`CameraMode` 增加 `fixed-front`（`fixed` 继续作为后方内部值）。修改 `src/map/cameraPose.ts`：新增 `FixedCameraSide = 'rear' | 'front'`；`defaultFixedCameraView(side)` 的前方默认 `yaw = 180°`，其余 150 m/−10° 与后方一致；`fixedCameraPose(head, heading, view, side)` 前方使用 `offsetPoint(head, trainHeading - 90, horizontal)` 放在车头前方，水平距离仍为 `height / tan(30°)`，高度、俯角、FOV 与后方相同；拖动/滚轮/捏合缩放函数由两侧共享。
- 修改 `src/map/CesiumMap.ts`：新增 `isFixedMode()`/`fixedSide()`，进入任一固定视角时按侧恢复默认 `fixedView`，离开固定视角才恢复默认 fov；拖动、滚轮、双指捏合和每帧 `followFixed` 同时覆盖 `fixed` 与 `fixed-front`。`src/components/DrivingHud.vue` 视角菜单改为 第一人称 / 第三人称自由 / 第三人称后方 / 第三人称前方，并让两种固定视角共用操作提示；`config.ts` 注释同步。
- `tests/camera-pose.test.ts` 原“第三人称固定”组更名“第三人称后方”，新增 3 项前方测试：默认位置与后方关于车头对称、默认朝向相差 180°；前方位于车头前方且默认朝后；前方拖动只转向不移动、捏合只调高度/位置不改朝向。
- 验证：`npm test` 26 个文件、157 项全部通过；`npm run build`（vue-tsc + Vite）通过。开发服务器 8062 + headless Chromium（南京南、1440×900）实测：后方相机方位 241.30°、前方 61.30°（相差 179.998°），两者高度均 150.0 m、距离均约 259.93 m，前方 heading 与后方相差 180.0°；菜单显示四个视角且勾选正确；前方拖动 100×50 px 后位置变化 0、heading +20°、pitch −10°；滚轮 120 单位后高度 150→125.29 m、位置改变、朝向不变；双指捏合后高度 125.29→56.95 m、位置改变、朝向不变；控制台无应用错误。headless SwiftShader 仍黑屏，未作画面视觉验收。
- 已知边界：前方只是后方关于车头的几何镜像，默认朝后看车；拖动后仍可把视线转离列车，属于“只旋转镜头、不移动位置”的预期结果。两种固定视角都不做地形遮挡、隧道或陡坡避让；相机高度取自当前区段采样高程。正式数据、拓扑、动力学和存档 V1 未修改。

### 2026-11-22 — 道岔弹窗再次精简

- 删除头部右侧“X 条可行线路”计数及状态圆点，头部只保留前方道岔小标题、走行线路标题和当前线路。
- 删除确认按钮下方的“确认后列车按所选线路继续；本提示不替代真实行车凭证与信号确认。”，并清理无引用的 `.junction-fine-print` 样式。
- 放大“当前线路”：桌面标签 14 px、线路名 15 px；≤620 px 标签 13 px、线路名 14 px。配线图因头部/底部内容减少略有增高（1440×900 下约 665 px）。
- `npm test`：26 个文件、157 项全部通过；`npm run build` 通过。8062 Vite 预览 + headless Chromium 检查 1440×900 与 390×844，删除项均不再渲染，布局无溢出，控制台无应用错误。正式数据、地图交互、拓扑和存档未改。

### 2026-11-22 — 道岔配线图支持移动端双指缩放

- 用户要求：道岔配线图在移动端支持双指捏合放大、缩小。
- 修改 `JunctionMap.vue`：用 PointerEvents 的 `pointers` Map 跟踪多指；第二指按下时进入 pinch，以起始两指中点为锚点按距离比缩放，并跟随两指中点平移；松开一指后剩余手指继续单指平移，捏合结束不误选线路。`pointercancel` 清理多指状态并保持剩余手指可平移。
- 复用 `src/map/junctionMap.ts` 的 `pinchView`，缩放沿用初始适配的 0.4–40 倍限制；鼠标滚轮、＋/－/复位按钮、单指拖动和 14 px 点击选线行为不变，画布继续使用 `touch-action: none`。
- 验证：`npm test` 26 个文件、157 项全部通过；`npm run build` 通过。390×844 触屏仿真下发双指 pointer 事件，画布 `toDataURL` 前后不同、比例尺由 200 m 变为 100 m，选中线路索引保持 -1，控制台无应用错误。正式数据、拓扑、动力学和存档 V1 未修改。

### 2026-11-24 — GitHub Pages 白屏修复

- 用户反馈：GitHub Pages 部署在 `drive` 分支后白屏，本地 8062 开发服务正常。
- 根因：仓库 Pages 仍为 `build_type=legacy`、来源 `drive:/`，线上首页实际是 Vite 源码 `index.html`，`<script src="/src/main.ts">` 请求 GitHub Pages 域名根路径的 `/src/main.ts`（404；即使命中仓库内文件，MIME 也是 `video/mp2t`），应用入口未执行，`#app` 为空。工作流本身 build/deploy 成功，但被同分支的 “pages build and deployment” 旧发布覆盖。
- 修复：通过 Pages API 将 `build_type` 从 `legacy` 切换为 `workflow`；在 `drive` 上重新运行 `Deploy to GitHub Pages`（run `45329716579`）后，线上 `index.html` 已引用 `./assets/main-*.js`，Cesium、数据与 `.nojekyll` 均返回 200。
- 修复提交 `406dfa6` 已推送 `drive`；对应 Actions run [`45330321649`](https://github.com/HurricaneDD/China-Railway-Train-Sim/actions/runs/45330321649) 的 build（含 `verify:dist`）与 deploy 均成功，线上开始页、江苏预览、南京南车站始发和驾驶 HUD 复验通过。
- 防回归：新增 `scripts/verify-dist.mjs` 和 `npm run verify:dist`，`npm run build` 构建后自动校验主入口不是 `/src/main.ts`、Cesium 资源、33 个分省 GeoJSON、背景图、检查页入口和 `.nojekyll`；README 与 AGENTS 第 5 节记录 Pages Source 必须为 GitHub Actions。
- 验证：`npm test` 26 文件 157 项通过；`npm run build` 通过（含 verify:dist）。headless Chromium 对线上地址完成开始页 → 新游戏 → 江苏 → 搜索南京南 → 车站始发 → 驾驶 HUD 全流程，控制台无应用错误；仅 headless SwiftShader 报 WebGL 警告，三维画面黑屏为环境限制，不作为视觉验收。正式数据、拓扑、动力学和存档 V1 未修改。

### 2026-11-27 — 移动端省份地图缩放按钮修复

- 用户反馈：移动端点击省份地图右侧＋/－按钮似乎失效。
- 根因：按钮在 `.province-map` 内，触摸按钮产生的 `pointerup` 冒泡到地图容器；`onPointerUp` 在没有 `drag` 时把 `suppressClick` 置为 true，随后按钮的 `click` 被容器的捕获阶段 `onClickCapture` 拦截并 `stopPropagation/preventDefault`，按钮处理器没有执行。
- 改动 `ProvinceMap.vue`：新增 `isZoomControl`；缩放控件的 pointerdown 重置抑制状态，pointermove/pointerup/pointercancel 直接返回；`onClickCapture` 对缩放控件不做抑制并清除 `suppressClick`。按钮仍使用 `@click.stop` 调用 `zoomBy`/`resetView`，地图选省、捏合和拖动逻辑不变。
- 验证：`npm test` 26 文件、157 项全部通过；`npm run build` 通过（含 `verify:dist`）。390×844 触屏实测：初始 viewBox 宽 500.00，点＋变 400.00，点−回 500.00；双指捏合到 289.47 后立刻点＋变为 231.58，按钮在捏合/拖动后仍有效；控制台无应用错误。正式数据、拓扑、动力学、存档 V1 和按钮布局未修改。

### 2026-11-28 — 省份地图放大后省名消失修复

- 用户反馈：电脑版选择省份界面放大后，有些省份的字样从地图上消失。
- 根因：`labelInView` 用固定的 20×12 viewBox 单位判断标签是否完整可见；标签字号却是 `20 / zoom`，屏幕字号不变。放大时固定边距折算到屏幕越来越大，2× 时约 40 px、8× 时约 160 px，导致锚点仍在可视范围内的省名（如河北、甘肃、广东、湖南等）被误隐藏。
- 改动 `ProvinceMap.vue`：`labelInView` 按当前缩放计算标签半宽/半高：半宽 `max(3, shortName.length × (20 / zoom) / 2 + 2 / zoom)`，半高 `max(3, (20 / zoom) × 0.65 + 2 / zoom)`；只隐藏文字框真正越界的标签，仍保留完整可见标签（含用于北京等飞地的引线）。
- 验证：`npm test` 26 文件、157 项全部通过；`npm run build` 通过（含 `verify:dist`）。1440×900 连续点击＋从 2× 放大到约 8×：修复前在 2× 隐藏广东/上海，4× 隐藏浙江，5× 隐藏江西/湖南/四川，8× 隐藏河北/甘肃；修复后 2× 广东恢复，8× 河北/甘肃可见，仅上海/浙江/湖南等文字框真正越界的标签被隐藏；控制台无应用错误。正式数据、拓扑、动力学和存档 V1 未修改。

### 2026-11-28 — 省份地图省名改为视口内收（进一步放宽）

- 用户反馈：上一版仍会在边缘裁掉过多省名，要求继续放宽。
- 改动 `ProvinceMap.vue`：不再用“整段文字必须完全在 viewBox 内”作为显示条件；`labelVisible` 只隐藏锚点确实落在视野外的标签，`labelPosition` 把可见标签的文字框按当前字号向视野内收，带引线的北京/上海等标签同步移动引线终点。缩放按钮移到地图右上角，避免遮住上海等东侧边缘省名。
- 验证：`npm test` 26 文件、157 项全部通过；`npm run build` 通过（含 `verify:dist`）。1440×900 从 2× 连续放大到约 8×：2× 上海恢复显示，4× 浙江、5× 湖南等边缘省名保留；8× 时锚点在视野内的河北/甘肃/河南/湖北等均显示，无文字被地图边框裁切，缩放按钮不再压住省名；控制台无应用错误。正式数据、拓扑、动力学和存档 V1 未修改。

### 2026-11-28 — 省份悬停高亮边界被相邻省份覆盖修复

- 用户反馈：电脑端鼠标接触部分省份时，边界高亮不完整、有缺失。
- 根因：省级路径按数组顺序绘制，悬停省的高亮描边只有 1 px，后绘制的相邻省份填充会盖住共享边界的一部分；北京/天津等嵌入河北的边界尤其明显。
- 改动 `ProvinceMap.vue`：在所有基础省级路径之后、省名标签之前增加一个仅用于悬停的顶层路径 `province-hover-outline`，直接复用当前悬停省的 `d` 与 `evenodd` 填充规则，绘制完整填充和 1.5 px 荧光描边；设置 `pointer-events: none`，命中仍由原路径负责。基础路径的 `.hovered` 样式限制为 `selectable`，禁用省份不再误高亮。
- 验证：`npm test` 26 文件、157 项全部通过；`npm run build` 通过（含 `verify:dist`）。1440×900 悬停河北、北京、甘肃、四川、广东等，顶层高亮路径均存在，河北与北京/天津的共享边界及四川东侧边界完整显示；点击/选省仍由原路径处理；控制台无应用错误。正式数据、拓扑、动力学和存档 V1 未修改。

### 2026-11-29 — 顶部“时间”菜单与世界时钟/昼夜更替

- 用户要求：在顶部“设置”和“视角”之间增加“时间”；下拉含“使用现实时间”“昼夜更替”（右侧打勾）和“时间设置菜单”；设置弹窗可选年月日时分秒并再次提供两个开关；现实时间开启时锁定手动时间；开启现实时间自动开启昼夜更替，关闭昼夜更替自动关闭现实时间。
- 新增 `src/core/time.ts`（`GameTime`、`normalizeTimeOptions`/`toggleTimeOption`、日期校验与格式化）和 `src/components/TimeSettingsDialog.vue`；`DrivingHud.vue` 增加时间菜单、HH:mm 时钟和 ✓ 状态；`App.vue` 每 250 ms 推进并持久化世界时钟；`CesiumMap.ts` 启用 globe lighting 并在 `setGameTime` 中写入 `viewer.clock.currentTime`；`config.ts` / `storage.ts` 增加 `timeUseRealTime`、`timeDayNight`、`timeValue` 及读取校正；`style.css` 增加菜单/弹窗样式和 390/360/320 px 菜单栏收紧规则。
- 联动：开启现实时间 ⇒ 昼夜更替；关闭昼夜更替 ⇒ 现实时间关闭；单独开启昼夜更替不强制现实时间。弹窗内现实时间开启时六个时间输入和“现在”按钮禁用；关闭后草稿刷新到当前时刻。昼夜更替默认 60×（24 真实分钟一整天），也可手动设置时间后静止查看任意时刻光照。
- 验证：`npm test` 27 文件、168 项全部通过（新增 `tests/time.test.ts` 11 项）；`npx vue-tsc --noEmit` 和 `npm run build`（含 `verify:dist`）通过。8062 开发服务器 + headless Chromium 实测：时间菜单位于“设置”和“视角”之间；两项开关的 ✓ 与 `aria-checked` 同步；开启现实时间自动勾选昼夜更替且六个字段全部 disabled；关闭现实时间解锁、关闭昼夜更替自动关闭现实时间；设置 2026-12-31 23:59:58 后 HUD 显示 23:59，持久化 `timeValue` 对应正确；开启昼夜更替 2.2 秒后时钟从 23:59 推进到 00:02（60×）；localStorage 写入矛盾值后重载，读取归一化为现实时间+昼夜更替。1440/1024/820/640/390/360/320 px 下菜单与弹窗均无横向溢出（320 px 菜单栏另设 340 px 断点）。正式数据、拓扑、动力学、相机和 V1 存档未修改。

### 2026-11-29 — 浅色模式 UI 与跟随系统主题

- 用户要求：加入浅色模式 UI，可在设置中选择 UI 模式，默认跟随系统决定深色/浅色。
- 新增 `src/theme.css`：`:root` 为深色默认令牌，`:root[data-theme='light']` 覆盖为浅色；令牌覆盖基础表面、文字、强调色、语义色、遮罩阴影、复合渐变面板（菜单栏/侧栏/行程栏/卡片/下拉/对话框/加载层/toast）、表单控件、制动控件、地图图例、省份示意图和整页背景。强调色拆为 `--accent`（文字/描边）、`--accent-bright`（实心填充）和 `--accent-ink`（填充上的文字）。
- 新增 `src/core/theme.ts`：`ThemeMode`、`resolveTheme`、`systemPrefersDark`、`applyTheme`、`applyThemeMode`、`SYSTEM_DARK_QUERY`；`applyTheme` 同步 `data-theme`、`color-scheme` 与 `<meta name="theme-color">`。
- `src/config.ts` 的 `GameSettings` / `DEFAULT_SETTINGS` 增加 `theme: 'system'`；`src/core/storage.ts` 对旧设置和未知值回落到 `system`；`SettingsPanel.vue` 增加“界面外观”下拉（跟随系统（默认）/浅色/深色）；`App.vue` 挂载时监听系统外观 `change`，只有“跟随系统”实时切换，固定浅/深色立即应用并写入 localStorage；`index.html` 增加样式加载前的内联主题脚本，避免浅色模式先闪深色。
- 全局 `src/style.css` 以及 `ProvinceMap.vue`、`JunctionMap.vue`、`StationDepartureMap.vue`、`StationDepartureDialog.vue`、`MapView.vue`、`SettingsPanel.vue` 的界面颜色全部改为引用主题令牌；`JunctionMap` / `StationDepartureMap` 的 Canvas 底图与线路配色属于地图数据可视化，保持原样。首页背景遮罩、省份示意图、驾驶 HUD、设置/存档/时间弹窗、道岔与车站始发弹窗、加载层和 toast 均随主题切换。
- 验证：`npm test` 28 文件、176 项全部通过（新增 `tests/theme.test.ts` 5 项，`tests/storage.test.ts` 增加 3 项主题迁移/保存断言）；`npm run build`（vue-tsc + Vite + verify:dist）通过。8062 开发服务器 + Firefox 136 headless WebDriver BiDi 实测：无保存偏好时按系统外观渲染；通过 `script.addPreloadScript` 注入可控 `matchMedia` 后，系统外观在 light/dark 间变化时 `data-theme` 实时切换；设置下拉三项为“跟随系统（默认）/浅色/深色”，选深色后界面立即变深并写入 localStorage，之后系统外观变化不再影响固定深色；改回跟随系统后恢复系统外观，重载后偏好保持。BiDi 截取开始页、设置弹窗、省份选择、省份预览、车站始发弹窗、驾驶 HUD 的深/浅两套画面并做像素统计与计算样式审计：浅色主题下菜单栏/控制栏/行程栏/面板均为浅色，排除三维地图、二维地图 Canvas、首页背景图与加载遮罩后，浅色页面无 >2000 px² 的深色残留；深色页面无 >2000 px² 的浅色残留。浅色令牌 `--text` #17200f、`--bg` #eef1e9，深色 `--text` #f5f6f2、`--bg` #101210；正文、次要文字、强调色在浅色表面 WCAG 对比度 ≥4.5（`--muted` 最终取 #626c59，约 4.8:1），`--accent-ink`/`--accent-bright` 约 12.7:1。正式数据、拓扑、动力学、相机和 V1 存档未修改。

### 2026-11-29 — 浅色主题对比度增强与纯白中性底色

- 用户反馈：浅色模式下许多文字偏灰、对比度不足，阅读困难；背景带绿色调，也影响阅读，要求背景尽量改为纯白。
- 调整 `src/theme.css` 的浅色令牌：页面/面板/对话框/卡片/下拉/加载层改为纯白或中性灰（`--bg`、`--panel`、`--panel-solid`、`--dialog-bg` 等为 `#ffffff`，`--surface-1..5` 为 `#e9e9e9`–`#f7f7f7`），移除原有米绿/浅绿底色；首页渐变遮罩、地图遮罩和省份示意图背景同步改为中性白/灰。
- 加深浅色文字：`--text #0b0b0b`、`--text-soft #181818`、`--text-dim #272727`、`--muted #4a4a4a`、`--muted-strong #303030`；`--accent #35530a`、`--accent-ink #0d1500`、`--accent-bright #d8f56e`；语义色 `--danger #9f170f`、`--warning #6b4300`。正文在白色表面约 19.7:1，`--muted` 约 8.9:1，强调色约 8.8:1，均远高于 WCAG AA 4.5:1。
- `<meta name="theme-color">` 的浅色值由 `#eef1e9` 改为 `#ffffff`（`src/core/theme.ts`、`index.html` 内联脚本），`tests/theme.test.ts` 同步断言；深色主题配色不变。
- 验证：`npm test` 28 文件、176 项全部通过；`npm run build`（vue-tsc + Vite + verify:dist）通过。8062 + Firefox 136 headless WebDriver BiDi 复测浅色开始页、设置弹窗与省份预览，计算样式审计显示浅色面板背景为 `rgb(255, 255, 255)`，排除三维地图/首页背景图/加载遮罩后无 >2000 px² 的深色残留；对可见文字元素按最近不透明祖先背景计算实际对比度，全部 ≥8:1（仅禁用态/装饰性文字除外）。正式数据、拓扑、动力学、相机和 V1 存档未修改。

### 2026-11-29 — 默认同步现实时间并自动开启昼夜更替

- 用户要求：直接进入游戏时默认自动开启时间更替，并与现实北京时间（设备时间）同步，而不是冻结时间。
- 修改 `src/config.ts`：新增 `SETTINGS_VERSION = 2`；`DEFAULT_SETTINGS.timeUseRealTime` 与 `timeDayNight` 改为 `true`，`timeValue` 仍取当前时间；`GameSettings` 增加 `settingsVersion`。
- 修改 `src/core/storage.ts`：读取旧设置（无 `settingsVersion` 或 `< 2`）时迁移为 `timeUseRealTime=true`、`timeDayNight=true`，保证已有浏览器缓存也立即同步现实时间；已写入 v2 的设置尊重用户显式关闭，但仍校正两项联动；返回值统一带 `settingsVersion: 2`，后续保存会记住用户的关闭选择。
- 验证：新增 `tests/storage.test.ts` 3 项世界时钟设置迁移用例；`npm test` 28 文件、179 项全部通过；`npx vue-tsc --noEmit` 与 `npm run build`（含 `verify:dist`）通过。8062 + headless Chromium 清空 localStorage 后直接进入驾驶，时间菜单两项均显示 ✓，Cesium `clock.currentTime` 与设备时间一致并随现实时间推进；旧设置（无 `settingsVersion`）重载后同样迁移为现实时间+昼夜更替。正式数据、拓扑、动力学、相机和 V1 存档未修改。

### 2026-11-29 — 修复夜间地表仍按白天亮度渲染

- 用户反馈：夜间进入驾驶后地表仍然很亮，怀疑没有开启 Cesium globe lighting。
- 运行时核对：`viewer.scene.globe.enableLighting` 为 `true`，`sunDirectionWC` 与列车所在位置的地表法线点积约 `-0.70`（南京附近、设备时间 20:32，太阳高度约 -44°），确实是夜间；`scene.light` 为 `SunLight`、`clock.currentTime` 也正确。
- 根因：Cesium `Globe.lightingFadeOutDistance` 默认 `π/2 × 地球半径`（约 9,985 km）、`lightingFadeInDistance` 默认 `π × 地球半径`。片元着色器在相机距地小于 fadeOut 时把 `diffuseIntensity` 从实际昼夜值 `mix` 到 `1.0`；驾驶室离地几十米，`fade=0`，因此夜间也被强制按全亮渲染。这是 `enableLighting=true` 仍亮的真正原因。
- 修改 `src/map/CesiumMap.ts`：初始化时把 `globe.lightingFadeOutDistance` 设为 `0`、`lightingFadeInDistance` 设为 `1`，使近地/驾驶室视角继续使用太阳方向的昼夜明暗；保留 `enableLighting=true` 和 `dynamicAtmosphereLighting=true`，未改用 CSS 遮罩。
- 验证：`npm test` 28 文件、179 项全部通过；`npx vue-tsc --noEmit` 与 `npm run build`（含 `verify:dist`）通过。8062 + headless Chromium 运行时确认 `enableLighting=true`、`lightingFadeOutDistance=0`、`lightingFadeInDistance=1`，夜间时钟和太阳方向正确。headless SwiftShader 无法输出可信三维画面，实际夜间明暗需在可见浏览器复核。正式数据、拓扑、动力学、相机和 V1 存档未修改。

### 2026-11-29 — 省份文字不再随缩放自动隐藏

- 用户要求：始发界面中国地图的省份文字不要依据放大倍数自动隐藏。
- 改动 `ProvinceMap.vue`：删除 `labelVisible` 和标签组的 `v-show`，33 个省份标签始终渲染；`labelPosition` 只在文字框与当前视野相交时把文字收进视野，完全在视野外的标签交给 SVG viewBox 自然裁切，不再用 JS 按缩放倍数隐藏。横向内收边距增加 `6 / zoom`，避免“山东”等贴边标签只露出一个字。
- 验证：`npm test` 28 文件、179 项全部通过；`npm run build` 通过（含 `verify:dist`）。1440×900 在 2×、4×、约 8× 下标签总数均为 33、显示数均为 33；2× 的青海/广东/上海、8× 的山东均完整显示，未出现半截省名；控制台无应用错误。正式数据、拓扑、动力学和存档 V1 未修改。

### 2026-12-02 — 接入 neo 新版线路数据并提供“旧版/新版”设置

- 用户要求：把 neo 分支的增强线路数据加入 drive，并在设置里选择新版或旧版铁路数据，默认旧版。
- 数据：从 `neo` 提取 `data/enriched/`（33 省增强 GeoJSON、33 个 FlatGeobuf、覆盖率索引）与 `enrich_osm_tags.py` / `convert_fgb.mjs` / `merge_enriched_index.py`；正式 `data/geojson/` 未改动。新增依赖 `flatgeobuf ^4.6.1` 与 `@types/geojson`，锁文件同步。
- 设置：`GameSettings.railwayData: 'formal' | 'enriched'`（默认 `formal`），`loadSettings` 对缺失/未知值回落旧版；`SettingsPanel.vue` 新增“铁路数据版本”选择项，切换立即保存。
- 运行时：`RailwayRepository` 增加 `source`，旧版只读正式 GeoJSON；新版先合并 `enriched/provinces_index.json`，再按“增强 FGB → 增强/正式 GeoJSON → 正式回退”加载，`fetchBinary` 支持流式下载进度，FGB 解码复用 `flatgeobufLoader.ts`。`GameSession.setRailwayDataSource` 在非驾驶状态重建仓库并清空已加载省份与限速/电气化缓存；驾驶中切换延后到返回主菜单；`newGame`/读档前等待排队中的切换。HUD 增加限速/超速警示与电气化后缀，旧版因无标签自然显示“未配置”。
- 构建：`vite.config.ts` 复制 `enriched/geojson`、`enriched/fgb`、`enriched/provinces_index.json`；`verify-dist.mjs` 校验 33+33 个文件和索引；`data/README.md` 增加第八节说明来源、许可与限制；`.gitignore` 排除抓取缓存/日志/索引分片。
- 验证：`npm test` 29 文件、188 项全部通过（新增 6 项数据版本加载链/切换保护、3 项设置迁移）；`npx vue-tsc -b` 通过；`npm run build`（含 `verify:dist`）通过，`dist/data` 约 373 MB；FGB 解码抽检北京 11,986 要素与增强 GeoJSON 完全一致。headless Chromium 实测：默认旧版选省只请求正式 GeoJSON、HUD 限速“未配置”；切新版后请求增强索引与 FGB，从南京南始发后 HUD 显示“限速 80”、线路“未识别轨道 · 电气化 25kV AC 50Hz”。未提交、未推送，工作区仍有其他会话的未提交改动。

### 2026-12-03 — 浅色“选择出发位置”取消地图白色遮罩

- 用户反馈：浅色模式下选择出发位置对话框周边的白色光晕严重影响查看地图，要求取消该界面内的白色阴影光晕。
- 根因：`App.vue` 在 `screen === 'new'` 时渲染全屏 `.map-shade`，浅色主题的 `--map-shade` 是从左侧 97% 白、37% 处 90% 白过渡到右侧 30%/42% 白的全屏渐变；面板只盖住其中一部分，白色仍从面板边缘向外扩散，卫星影像整体被洗白。
- 改动 `src/theme.css`：`:root[data-theme='light']` 的 `--map-shade` 改为 `none`；深色主题的暗色渐变、面板边框与黑色投影及其余主题令牌不变。该遮罩只用于新游戏界面，不影响开始菜单、省份选择第一步、驾驶 HUD 或道岔/车站始发弹窗。
- 验证：`npm test` 29 文件、188 项全部通过；`npm run build`（vue-tsc + Vite + verify:dist）通过。8062 开发服务器 + headless Chromium 实测：浅色面板下 `.map-shade` 计算样式为 `none`；用彩色渐变模拟地图时面板周围和右侧无白色罩层，地图原色可见；临时恢复旧渐变可重现用户截图中的整体洗白与面板四周白色光晕；深色主题仍为原 `linear-gradient(...)` 压暗遮罩。正式数据、拓扑、动力学、相机与 V1 存档未修改。

### 2026-12-03 — 省份预览改为左 40% 面板 + 右 60% 地图

- 用户要求：电脑版选择出发位置页面左 40% 全面显示对话框，右侧 60% 显示地图；对话框不再浮在地图背景上。
- 改动：`NewGamePanel.vue` 第二步增加 `split-map-mode` 类；`src/style.css` 在 ≥960 px 时让面板占满左 40% 屏高、独立面板（`--panel-solid` + 右侧分隔线、去掉浮层投影），右侧 60% 完整留给 Cesium；`App.vue` 只在省份选择第一步渲染 `.map-shade`。≤960 px 回退为原浮层面板，移动端不受影响。车站搜索、地图选点与地图点选交互不变。
- 验证：8062 + headless Chromium 1848×914 实测面板矩形 `0,0,739×914`（40% 宽、全高），`.map-shade` 不存在；右侧 60% 与最右边缘像素均为地图原色（彩色渐变模拟下 `rgb(240,160,96)`/`rgb(96,75,62)`），左面板为纯白/深色主题底色。900×700 回退为 `left:24, width:410` 的浮层面板。正式数据、拓扑、动力学、相机与 V1 存档未修改。

### 2026-12-03 — “选择出发位置”改用高德矢量街道瓦片

- 用户要求：选择出发位置页面地图瓦片改为高德普通矢量地图，而非当前的高德卫星。
- 改动：`App.vue` 增加 `mapTilesForScreen`，`screen === 'new'` 时固定传给 `MapView` 的瓦片为 `amap-street`，其余页面继续使用 `settings.mapTiles`；设置中切换瓦片时按当前屏幕重算，不重建 Viewer 或存档。全局默认瓦片（`amap-satellite`）与设置选项不变。
- 验证：8062 + headless Chromium 注入 `mapTiles: 'amap-satellite'` 后进入省份选择，`MapView` 内部瓦片值为 `amap-street`；关闭面板返回主菜单后恢复为 `amap-satellite`。正式数据、拓扑、动力学、相机与 V1 存档未修改。

### 2026-12-03 — 主菜单按钮改三行并移除介绍文字

- 用户要求：电脑版主界面删除“驶上真实中国铁路网络。全国选站出发，沿原始铁路自由探索。”介绍文字；按钮由两行改为三行——第二行一行两个按钮（左边“存档管理”、右边“继续游戏”），第三行为“游戏设置”按钮，并删掉按钮下方原有的“存档管理/游戏设置”文字链接。
- 改动：`StartMenu.vue` 移除 `.hero-description` 段落，新增 `.menu-row` 容器（存档管理 + 继续游戏等宽并排，继续游戏保留“恢复最近进度/暂无有效存档”小字），“游戏设置”独立成第三行按钮；`src/style.css` 将 `.menu-actions` 改为 `flex` 纵向容器（gap 10px）、新增 `.menu-row` 等分布局，移除 `.hero-description`/`.secondary-actions` 规则及 600 px 移动端描述文字规则；`src/theme.css` 删除已无引用的 `--start-description` 令牌（深/浅色各一处）。事件绑定不变（`@saves`/`@settings`/`@continue`），App.vue 无需改动。
- 验证：`npx vue-tsc -b` 类型检查通过；`npm run build`（vue-tsc + Vite + verify:dist）通过。正式数据、拓扑、动力学、相机与 V1 存档未修改。

### 2026-12-03 — 主菜单删除眉标行并整体上移大标题

- 用户要求：删掉“真实地理 · 自由驾驶”眉标行，把大标题“国铁列车驾驶模拟器”整体上移。
- 改动：`StartMenu.vue` 移除 `.eyebrow` 段落（`<p class="eyebrow"><span /> 真实地理 · 自由驾驶</p>`）；`src/style.css` 将 `.hero-copy` 由 `padding: 40px 0` 改为 `0 0 40px`（≤600 px 为 `0 0 20px`），删除 `.hero .eyebrow`/`.hero .eyebrow span` 两条规则；`src/theme.css` 删除已无引用的 `--start-eyebrow` 令牌（深/浅色各一处）。`.eyebrow` 基础类仍被设置/存档/始发/道岔等面板使用，保留。
- 验证：`npx vue-tsc -b` 与 `npm run build`（含 verify:dist）通过。正式数据、拓扑、动力学、相机与 V1 存档未修改。

### 2026-12-03 — 按钮组上移、标题间距收紧并去掉垂直居中

- 用户要求：四个按键位置太下方，标题与按键间距稍微小一点，标题位置再高一点。
- 根因：`.hero` 的 `margin: auto` 把整个内容块在剩余高度里垂直居中，导致按钮组整体偏下。
- 改动：`src/style.css` 的 `.hero` 由 `margin: auto` 改为 `margin: 0 auto`（仅水平居中，内容块贴顶排列），`padding-top` 由 `9vh` 依次收紧到 `28px` 再改为 `24px`；`h1` 的 `margin-bottom` 由 `48px` 收紧到 `20px`（约 1 行空行）。
- 验证：`npx vue-tsc -b` 与 `npm run build`（含 verify:dist）通过。正式数据、拓扑、动力学、相机与 V1 存档未修改。

### 2026-12-03 — 大标题上移并与按钮组保持 1–2 行空行

- 用户要求：大标题继续上移，且与下面按钮组保持 1–2 行空行距离。
- 改动：`src/style.css` 的 `.hero` 由 `align-items: center` 改为 `flex-start` 并加 `padding-top: 9vh`，内容块顶部上移约视口高 9%；`h1` 增加 `margin-bottom: 48px`（约 1–2 行空行），按钮组不再紧贴标题。`.hero-copy` 保持 `padding: 0 0 40px`（≤600 px 为 `0 0 20px`）。
- 验证：`npx vue-tsc -b` 与 `npm run build`（含 verify:dist）通过。正式数据、拓扑、动力学、相机与 V1 存档未修改。

### 2026-12-03 — 修复移动端主菜单按钮文字换行

- 用户反馈：移动版主页面按钮显示存在问题。
- 根因：≤600 px 时第二行仍把“存档管理”和“继续游戏”左右并排，每个按钮仅约 133–168 px；按钮内“继续游戏”和右侧“暂无有效存档/恢复最近进度”无法单行容纳，在 375 px 下即被压成两行，320 px 下每行只剩两三个字。横屏矮窗口（如 844×390）下按钮组还会超出 `.hero` 并被底部版权栏遮住。
- 改动 `src/style.css`：≤600 px 时 `.menu-row` 改为纵向排列，“存档管理”“继续游戏”各占一整行（共四行全宽按钮），按钮高度 54 px、内边距 18 px，`.menu-actions` 间距 8 px；≤560 px 高度时收紧头部、标题和按钮（高度 44 px），允许 `.start-screen` 纵向滚动并给 `.hero` 使用 `flex: 1 0 auto`，防止横屏/矮窗口下按钮被底部栏遮挡。桌面三行布局与事件绑定不变。
- 验证：8062 + headless Chromium 在 390×844、375×667、360×640、320×568 下实测四个按钮均单行、无横向溢出、按钮组底部 461.5 px 未触及页脚；844×390 横屏下四个按钮单行显示且按钮组底部 319.6 px、页脚从 346 px 开始，不再重叠；320×480 下页面可纵向滚动 31 px，按钮全部可达。`npm test` 29 文件、188 项通过，`npm run build`（含 verify:dist）通过。正式数据、拓扑、动力学、相机与 V1 存档未修改。

### 2026-12-03 — 设置新增“开发者选项”并迁入地图瓦片

- 用户要求：在设置中加入“开发者选项”，把地图瓦片的选择相关内容全部放入开发者选项。
- 改动 `SettingsPanel.vue`：新增 `<details class="developer-options" open>`，标题为“开发者选项”，默认展开、可收起；原“三维地图瓦片”下拉及其 GCJ-02/页面覆盖说明整体移入该组，位置调整到“轨道显示范围”之后、“键盘操作”之前。移入时补充“选择出发位置页面固定使用高德矢量街道地图”的当前行为说明。`src/style.css` 增加 `.developer-options` 分组标题、分隔线和行间距样式；桌面与 ≤600 px 移动端均沿用原瓦片选择控件样式。
- 验证：8062 + headless Chromium 实测设置面板存在“开发者选项”折叠组且默认 `open`，组内包含唯一的 `select[aria-label="三维地图瓦片"]`（四项选项），组外无 `.map-tile-setting`；切到“高德街道”后选择值与 localStorage `mapTiles` 同步更新；375×667 移动端组内控件纵向堆叠、无横向溢出。`npm test` 29 文件、188 项通过，`npm run build`（含 verify:dist）通过。正式数据、拓扑、动力学、相机与 V1 存档未修改。

### 2026-12-03 — 车站选择界面底图加入开发者选项

- 用户要求：车站选择界面的地图底图瓦片设置也加入开发者选项，支持高德卫星或高德矢量。
- 改动：`src/config.ts` 新增 `GameSettings.departureMapTiles`（默认 `amap-street`）及 `DEFAULT_SETTINGS` 默认值；`src/map/basemap.ts` 新增 `DepartureMapTileId`、`DEPARTURE_MAP_TILE_OPTIONS`（高德矢量街道 / 高德卫星）、`DEFAULT_DEPARTURE_MAP_TILES` 与 `isDepartureMapTileId`；`src/core/storage.ts` 读取旧设置时缺省或未知值回落到矢量街道；`App.mapTilesForScreen` 在 `screen === 'new'` 时改用 `departureMapTiles`，离开后恢复全局 `mapTiles`，设置变更时按当前屏幕立即切换；`SettingsPanel.vue` 开发者选项内新增“车站选择界面底图”下拉，仅两项（矢量街道 / 卫星），与“三维地图瓦片”并列。
- 验证：`tests/storage.test.ts` 新增旧设置缺省与非法值回落用例；`npm test` 29 文件、190 项通过；`npm run build`（含 verify:dist）通过。8062 + headless Chromium 实测“车站选择界面底图”默认 `amap-street`，切到 `amap-satellite` 后 localStorage 同步，进入新游戏 `MapView` 瓦片为 `amap-satellite`；返回主菜单恢复全局 `mapTiles`（实测全局 `amap-street` 时主菜单仍为街道，新游戏为卫星）。正式数据、拓扑、动力学、相机与 V1 存档未修改。

### 2026-12-04 — 省份预览在右侧 60% 地图区域居中

- 用户要求：选择一个省份进入地图选择界面后，省份应居中放置在屏幕右 60% 的中央。
- 根因：`CesiumMap.showProvinceRailway` 直接 `flyTo(Rectangle)`，Cesium 按整个画布取景，省份中心默认落在 50%；左 40% 面板启用后看起来偏向面板一侧，未对准右侧地图区域。
- 改动：新增纯函数模块 `src/map/provinceView.ts` 的 `provinceOverviewRectangle`：把线路包围盒向左扩展、保持宽高比与画布一致，并补偿 Cesium Rectangle 取景约 5% 的四周留白，使省份中心落在画布 70%（右 60% 区域中央）且省份完整位于右 60% 内。`CesiumMap.showProvinceRailway` 新增 `rightPaneFraction` 参数并据此生成取景矩形；`App.selectProvince` 在 `matchMedia('(min-width: 960px)')` 时传 `0.6`，窄屏传 `1` 保持原整屏居中行为。新增 `tests/province-view.test.ts` 3 项几何测试。
- 验证：8062 + headless Chromium 1848×914 实测青海省线路包围盒中心 x=1291.3/1848=0.6988（目标 0.70）、y=447/914≈0.489；陕西省（窄高省份）中心 x=1295/1848=0.7008；两省线路包围盒均完整落在 x≥739 的右 60% 区域内。`npm test` 30 文件、193 项通过，`npm run build`（含 verify:dist）通过。正式数据、拓扑、动力学、相机模式与 V1 存档未修改。

### 2026-12-04 — 省份预览铁路线路即时显示

- 用户反馈：选择省份进入地图选择界面后，浅绿色铁路线路总是要等车站加载出来后再等十几秒甚至几分钟才出现。
- 根因：车站圆点/站名是同步创建的 Entity，立即显示；线路使用 `GroundPolylinePrimitive`，Cesium 需要异步构建贴地几何、初始化近似地形高度并等待地形分类完成。区段数量越多延迟越明显（四川约 12,700 条区段，实测在车站出现后约 7 秒才 ready；大省或慢机器可达更久）。
- 改动 `CesiumMap.ts`：`showProvinceRailway` 在创建贴地几何的同时，同步构建一层 `PolylineCollection` 椭球面折线作为即时预览（每条区段独立 Material，避免共享 Material 被重复销毁），临时关闭 `globe.depthTestAgainstTerrain` 以免折线被山体遮挡；`animate` 检测 `provinceRailway.ready` 后移除即时折线并恢复地形深度测试。`clearProvinceRailway`、切换省份、进入驾驶与销毁 Viewer 都会清理并恢复；若贴地几何迟迟未就绪，即时折线持续保留。
- 验证：8062 + headless Chromium 实测青海省 3,432 条即时折线同步构建完成，截图中浅绿色像素 5,100（贴地完成后为 1,032），线路在车站已显示时即可见；贴地几何约 5 秒后 ready，即时折线数量归零且 `depthTestAgainstTerrain` 恢复为 true，控制台无错误。四川省 12,708 条即时折线构建约 444 ms。`npm test` 30 文件、193 项通过，`npm run build`（含 verify:dist）通过。正式数据、拓扑、动力学、相机模式与 V1 存档未修改。


### 2026-12-04 — 新增百度与 ArcGIS 瓦片底图（BD-09MC 配准到 WGS84）

- 用户需求：地图选择页面瓦片加入百度街道、ArcGIS 街道；游戏内地景瓦片加入百度卫星、ArcGIS 卫星；所有地景必须换算成 WGS84。
- 新增 `src/utils/bd09.ts`：WGS84↔GCJ-02↔BD-09 链路（bd_encrypt/bd_decrypt）、克拉索夫斯基椭球（a=6378206）的椭球墨卡托投影正反解（`bd09YFromLatitude`/`bd09LatitudeFromY`，牛顿迭代）、BD-09MC 米制↔经纬度（`bd09Project`/`bd09Unproject`）与百度 TMS 瓦片索引（`bd09TileIndices`/`bd09TileYTopDown`/`bd09TileFraction`）。
- 通用化纠偏：`src/map/gcj02Warp.ts` 的计划逻辑抽出到 `src/map/tileWarp.ts`（`planTileWarp(x, y, zoom, sourceFractionOf)`），`gcj02Warp.ts` 变为薄封装；新增 `src/map/tileWarpImageryProvider.ts`（通用 `createTileWarpImageryProvider`，按 `coordinateSystem` 分发 provider），`gcj02ImageryProvider.ts` 变为薄封装；新增 `src/map/bd09Warp.ts`（`planBd09Warp`，`BD09_WARP_MIN_ZOOM=4`，因百度墨卡托与标准 Web Mercator 差 13–34 km，快路径阈值远低于高德的 10 级）与 `src/map/bd09ImageryProvider.ts`。
- `src/map/basemap.ts`：新增 `baidu-street`（`maponline{s}.bdimg.com/onlinelabel`，BD-09MC + TMS）、`baidu-satellite`（`maponline{s}.bdimg.com/it/u=…;type=sate`）、`arcgis-street`/`arcgis-satellite`（`server.arcgisonline.com` World_Street_Map/World_Imagery，WGS84）四个 provider；`BasemapCoordinateSystem` 增加 `'bd09'`；百度 provider 提供 `tileIndices`（标准 Web Mercator 分数→BD-09MC top-down 索引）与 `fractionShift`（亚像素修正量）；`MapTileId`/`MapTileOptions` 增加百度卫星与 ArcGIS 卫星，`DepartureMapTileId`/`DepartureMapTileOptions` 增加百度街道与 ArcGIS 街道；未知值回落逻辑不变。
- `CesiumMap.ts`：`addAmapTileLayers` 改为按 `coordinateSystem` 分发的 `addRasterTileLayers`/`createRasterProvider`（GCJ-02→高德配准 provider、BD-09MC→百度配准 provider、WGS84→原生 UrlTemplateImageryProvider）；Bing 回退路径同步更新。设置面板与许可文案同步更新。
- `canvasLayer.ts`：`BasemapTiles.draw` 支持 `provider.tileIndices`（百度按 BD-09MC 网格取可见瓦片）与 `provider.fractionShift`（把百度瓦片按亚像素修正绘制到标准 Web Mercator 位置）；高德等无自定义网格的 provider 行为不变。
- `StationDepartureMap.vue`：底图工具条从两个按钮（高德卫星/街道）扩为四个（高德卫星/高德街道/百度街道/ArcGIS 街道），`converters()` 按 `coordinateSystem` 选择显示坐标转换（GCJ-02/BD-09/WGS84 不变），切换底图时用逆变换保留真实地理中心；工具条允许换行。
- 验证：`npm test` 34 文件、204 项通过（新增 `tests/bd09.test.ts` 4 项、`tests/bd09-warp.test.ts` 4 项，`mercator.test.ts` 补充百度瓦片 URL/TMS 翻转/索引与修正量断言）；`npm run build`（含 verify:dist）通过；8062 + headless Chromium 主界面冒烟无控制台错误。已知限制：开发机网络对 `*.map.bdimg.com` 只返回空白占位瓦片（疑似数据中心 IP 风控），百度瓦片公式由公开转换实现与火星科技 Leaflet 插件生产用法推导、数学经单测覆盖，但未能在此环境用真实瓦片像素比对，需在可访问百度服务的网络复核；ArcGIS 与高德瓦片为 WGS84/GCJ-02，无需额外配准。铁路、车站、拓扑、动力学、存档仍为 WGS84，未修改 V1 存档结构。

### 2026-12-04 — 地图选择界面的地图真正缩到右侧 60%

- 用户反馈：电脑端地图选择界面本应只占右侧 60%，但实际整个屏幕背景都是地图，左侧 40% 只是被车站选择框挡住。
- 根因：此前分栏只把面板设为左 40% 宽，Cesium 的 `.map-canvas` 仍是 `position: fixed; inset: 0` 全屏；面板不透明，看起来像地图被挡住，实际地图仍覆盖整个视口。
- 改动：`App` 在 `screen === 'new' && selectedProvince && !selectingMap` 时给 `.app-shell` 加 `is-split-map`；`src/style.css` 在 ≥960 px 下把 `.app-shell.is-split-map .map-canvas` 设为 `left: 40%`（右侧 60%），并把地图服务提示居中到 70%；`CesiumMap` 新增 `resize()` 封装 `viewer.resize()`；`MapView` 用 `ResizeObserver` 监听容器尺寸变化；`App.selectProvince` 在切换 `selectedProvince` 后等待 `nextTick` 并显式 resize，再调用 `showProvinceRailway`（整张 60% 画布取景）。全屏“地图选点”时不加该 class，地图恢复整屏；返回省份预览时恢复右侧 60%。
- 验证：8062 + headless Chromium 1848×914 实测预览态 `.map-canvas` 矩形 `x=739.2, w=1108.8`，Cesium canvas `1109×914`，面板 `x=0, w=739.2`；青海省线路中心在 60% 画布内 `x=554.5/1108.8=0.5001`（居中）。切换“全屏地图选点”后 map `x=0,w=1848`、canvas `1848×914`；返回后恢复 `x=739.2,w=1108.8`；窗口缩到 959×800 时恢复整屏 map `w=959`。全程无控制台错误。`npx vitest run tests` 32 文件、202 项通过；`npm run build`（含 verify:dist）通过。正式数据、拓扑、动力学、相机模式与 V1 存档未修改。

### 2026-12-04 — 三维地图延迟到首次进入游戏时创建

- 用户反馈：进入主页面后有明显卡顿，怀疑一进主页面就开始加载地球；要求把加载逻辑改为“首次进入新游戏/继续游戏才创建 Viewer”。
- 根因：`App.vue` 无条件挂载 `MapView`，其 `onMounted` 立即同步执行 `new Viewer`（WebGL 上下文与着色器编译），并启动永不停止的渲染循环、影像瓦片与 ion 地形请求；主菜单首帧与这些主线程/GPU 工作重叠。时钟只是每 250 ms 写一次 `clock.currentTime`，不是卡顿来源。
- 改动：`App.vue` 新增 `mapMounted`/`mapFatal` 与 `ensureMap()`，`<MapView v-if="mapMounted">` 只在首次进入省份地图预览、继续游戏或读档时挂载；省份选择第一步是纯 SVG 行政区划图，`newGame` 不提前创建 Viewer，`selectProvince`/`startMapLocation`/`departFromStation`/`loadSave` 在使用地图前统一等待；新增 `onMapError` 结束等待并保留重试入口，新增“正在初始化三维地图…”提示（只在真正需要地图的页面出现，选省界面不显示）。`MapView.vue` 挂载后先 `nextTick` + 双 `requestAnimationFrame` 再 `initialize`，让新界面先绘制一帧。`StartMenu.vue` 就绪条件改为只依赖基础数据，页脚未就绪文案改为“正在加载基础数据”。返回主菜单不销毁 Viewer，后续进入无冷启动。
- 验证：`npm run build`（含 `verify:dist`）通过；`npm test` 32 文件、202 项通过。8062 + headless Chromium（1440×900）实测主菜单 `.map-canvas`/`.cesium-widget` 均为 0、`getContext` 调用为 0、无高德/ion 网络请求；点击“开始新游戏”后出现 `.map-canvas`/WebGL2 上下文和省份选择页；选择江苏后预览面板与右侧 60% 地图（`x=576, w=864`）、88 个车站名录正常；从宝华山站快捷出发进入驾驶，`screen='driving'`、`session.running=true`、Viewer 存在，全程无控制台错误。该 headless Chromium 99 的 SwiftShader 在此环境把 Cesium 地球渲染为黑色（先恢复“始终挂载”对照得到相同的 `readPixels=[0,0,0,255]`），属于环境限制，与本次延迟加载无关。
- 已知边界：首次进入仍有一次 Viewer 冷启动（可能数百毫秒到数秒），期间停留在“正在初始化三维地图…”；生产构建的 `Cesium.js` 仍由 `vite-plugin-cesium` 在页面加载时注入，主菜单节省的是 Viewer/场景、渲染循环与影像/地形请求，不是 Cesium 运行时脚本下载。正式数据、拓扑、动力学、相机模式与 V1 存档未修改。

### 2026-12-04 — 车站选择界面底图加入高德卫星带路网并设为默认

- 用户要求：车站选择界面底图加入“高德地图（带路网）”瓦片，并将其设置为默认瓦片。
- 改动：`src/map/basemap.ts` 的 `DepartureMapTileId` 增加 `amap-hybrid`（置于选项首位），`DEPARTURE_MAP_TILE_OPTIONS` 顺序调整为 高德卫星带路网 / 高德矢量街道 / 高德卫星 / 百度街道 / ArcGIS 街道，`DEFAULT_DEPARTURE_MAP_TILES` 改为 `amap-hybrid`；`amap-hybrid` provider 补充 `overlayTileUrl`（style=8 透明路网/地名层，按瓦片索引取 URL）。`src/map/canvasLayer.ts`：`drawWebMercator` 改为接收 URL 工厂与缓存键前缀，基础瓦片与 overlay 瓦片同网格同位置绘制、各自独立缓存键（`amap-hybrid/base|overlay/…`），百度网格不叠加 overlay；ready/failed 计数合并两层。`StationDepartureMap.vue`：新增 `tiles` prop（缺省 `DEFAULT_DEPARTURE_MAP_TILES`），watch 到设置变化时用 `setBasemap` 保留地理中心切换；工具栏新增“高德卫星(带路网)”按钮，卫星类底图遮罩统一用浅色（`.30`）。`StationDepartureDialog.vue`/`App.vue` 透传 `settings.departureMapTiles`。设置说明、许可文案与 `storage.ts` 回落注释同步；旧设置缺省或未知值回落到 `amap-hybrid`。
- 验证：`tests/storage.test.ts` 更新默认/回落用例（旧设置默认 `amap-hybrid`，`amap-hybrid` 合法保留，`amap-satellite` 保留，未知回落），`tests/mercator.test.ts` 新增车站选择底图选项序与 `overlayTileUrl` URL 断言；`npm test` 32 文件、202 项通过，`npm run build`（含 verify:dist）通过。正式数据、拓扑、动力学、相机与 V1 存档未修改。

### 2026-12-04 — 修复百度瓦片网格错误与地图选择页夜间全黑

- 用户反馈：地图选择页选择百度街道后，瓦片只加载一部分、像是外国区域，中国区域不显示。
- 根因一：百度瓦片不是标准 2^z Web Mercator 金字塔。之前的实现按 `(x_mc+πa)/(2πa)·2^z` 计算索引（北京 z12 得到 3372/2541），但百度自有网格是 `zoom z 分辨率 2^(18-z) m/px、256 px 瓦片覆盖 2^(26-z) 米`，x 自本初子午线、y 自赤道（北京 z12 应为 790/294）。越界索引被百度返回空白占位瓦片，少量有效索引恰好落在别的区域，于是出现“只加载一部分、像外国区域”。另外 `maponline4`–`9` 不存在，多子域请求会 DNS 失败。
- 根因二：瓦片正常后，开发机时间为 19:54，现实时间下中国处于夜面，`enableLighting` 让整块地球变黑，用户误以为瓦片未加载。
- 改动 `src/utils/bd09.ts`：`bd09TileFraction`/`bd09TileIndices` 改为百度自有网格（`bd09TileMeters(z)=2^(26-z)`，x/y 直接除以瓦片米数，无 TMS 翻转）；新增 `bd09ZoomForLevel(level) = clamp(level+1, 3, 18)`、`bd09TileWorldFraction`、`bd09RowAtViewFraction`、`bd09RowTopViewFraction`、`bd09RowBottomViewFraction`；移除旧的 `bd09TileYTopDown`；赤道/本初子午线加 1e-9 epsilon，避免行号落到 -1。
- 改动 `src/map/tileWarp.ts`：`planTileWarp` 接受 `TileWarpSource { zoom, fractionOf, maxTileIndex?, flipY? }`，源瓦片缩放可与目标 Cesium 级不同；`flipY` 让百度自北向南的行在拼接画布上翻转到自上而下；源索引钳制在 ≥0，完全落在百度覆盖范围外的瓦片返回空计划；`TileWarpPlan` 增加 `sourceZoom`/`flipY`。`tileWarpImageryProvider.ts` 用 `plan.sourceZoom` 请求源瓦片，`Promise.allSettled` 容忍单张源瓦片失败（绘制其余部分），只有全部失败才抛错；子域索引取正模避免负数。
- 改动 `src/map/bd09Warp.ts`：`planBd09Warp` 使用 `bd09ZoomForLevel` 与 `flipY: true`，移除 4 级“同索引直取”快路径（该快路径在百度网格下会请求错误瓦片）。`bd09ImageryProvider.ts` 同步移除 `directSourceBelowZoom`。
- 改动 `src/map/basemap.ts`：百度街道/卫星 `tileUrl` 不再翻转 y；`BAIDU_SUBDOMAINS = ['0','1','2','3']`；移除 `tileIndices`/`fractionShift` 接口与实现。
- 改动 `src/map/canvasLayer.ts`：`BasemapTiles.draw` 按 `coordinateSystem` 分为 `drawWebMercator` 与 `drawBaidu`；百度分支取 `bd09ZoomForLevel`，x 索引按 `0.5 + x·tileWorld` 对齐本初子午线，行号由视图纬度反算、上下边按各行纬度定位，跳过赤道以南无覆盖的行。
- 改动 `src/map/CesiumMap.ts` + `src/App.vue`：新增 `setDayNightLighting(enabled)`；地图选择页关闭昼夜光照，进入驾驶恢复，夜间也能看清瓦片。`setGameTime` 不再强制开启光照。
- 验证：`npm test` 32 文件、202 项通过（重写 `tests/bd09.test.ts`/`tests/bd09-warp.test.ts`、更新 `tests/mercator.test.ts`，覆盖北京 z12=(790,294)、z6=(12,4)、百度缩放映射、flipY 偏移与低缩放纠偏）；`npm run build`（含 verify:dist）通过；8062 + headless Chromium 实测：青海省预览页百度街道瓦片与铁路叠加正常（海北/海南藏族自治州等百度街道地名可见），2D 车站线路图切换百度街道后按 z16 (11052–11055, 4304–4306) 请求大通西周边瓦片且无控制台错误。夜间光照关闭后地图不再整体变黑。
- 已知限制：百度对高频/非浏览器请求可能返回空白占位瓦片（表现为地图发白或出现深色条带），属服务端行为；应用仅容忍单块输出瓦片内的部分源瓦片失败。百度瓦片域只有 maponline0–3 可用。未修改铁路数据、拓扑、动力学或 V1 存档结构。

### 2026-12-04 — 省份预览缩放卡顿：批量折线 + 相机移动态切换

- 用户反馈：选择一个省份进入地图选择界面后，缩放地图非常卡顿、帧率低。
- 根因：省域预览用 `GroundPolylinePrimitive` + 每条区段一个 `GroundPolylineGeometry` 绘制全部线路（四川约 12,700 条）。相机缩放/拖动时贴地几何需要随地形 LOD 更新，逐实例的贴地分类和阴影体明显拖慢帧率。此前为“线路延迟显示”新增的 `PolylineCollection` 即时预览又给每条区段单独创建 `Material`，会形成约 12,700 个材质桶/绘制批次，在贴地几何 ready 前缩放更严重。站名标签在移动时反复做屏幕布局，也叠加了一部分开销。
- 改动 `CesiumMap.ts`：即时预览从逐条带 `Material` 的 `PolylineCollection` 改为一次性批量 `Primitive`（每条区段一个 `PolylineGeometry`，整层只有一个绘制命令、无逐条 Material）；贴地几何保持 `show:true` 完成几何/分类命令和着色器初始化，仅在 `ready` 且分类着色器可用后、相机移动时隐藏（过早隐藏会导致 Cesium 不创建可渲染实例）。监听 `camera.moveStart`/`moveEnd`：移动时显示批量折线、隐藏贴地几何并临时关闭 `globe.depthTestAgainstTerrain`；移动结束且贴地几何 ready 时换回贴地几何、恢复深度测试；若贴地几何未 ready 则继续用批量折线。`animate` 在 ready 且静止时补做切换；清理、换省、进入驾驶、销毁 Viewer 时移除相机监听和两层线路并恢复深度测试。
- 改动 `StationLabelRenderer.ts`：选省概览的相机移动期间隐藏站名、保留站点圆点，`moveEnd` 后重新布局并恢复；驾驶模式不受影响。
- 验证（8062 + headless Chromium 1848×914，SwiftShader 软件渲染，绝对帧率不代表真实 GPU，仅作同环境相对对比）：四川预览贴地线路单独显示时缩放约 1.7 FPS；隐藏贴地线路后约 3.9 FPS；批量折线单独显示时约 4.3 FPS；实际“移动用批量、静止用贴地”切换后约 3.0–3.7 FPS，且站名标签在移动时隐藏。状态实测：预览初期 `fallback=true, ground=true, depth=false`（贴地尚未 ready，仅允许初始化）；静止且 ready 后 `ground=true, fallback=false, depth=true`；滚轮缩放期间自动切回 `fallback=true, ground=false, depth=false`，停止后恢复贴地。换省后相机监听数 0/0，再选另一省为 1/1，控制台无错误。
- `npx vitest run tests` 32 文件、202 项通过；`npm run build`（含 verify:dist）通过。正式数据、拓扑、动力学、相机模式与 V1 存档未修改。已知边界：相机移动和贴地几何未 ready 期间线路是椭球面叠加，极端倾斜/近距离可能与地形有偏差；静止且 ready 后恢复贴地。

### 2026-12-05 — 省份选择页不再初始化三维地图

- 用户反馈：进入“选择省份”界面不需要显示“正在加载地图”。
- 根因：上一轮 `newGame()` 在进入省份选择前就调用 `ensureMap()`，导致选省第一步创建 Cesium Viewer 并显示“正在初始化三维地图…”；而第一步省份选择是纯 SVG 行政区划图，完全不需要三维地图。
- 改动：`App.newGame()` 只切换到省份选择并清理上一省预览，不再提前创建 Viewer；`selectProvince` 保持“先开始下载该省线路数据、随后 await ensureMap() 再绘制预览”的顺序，因此“正在加载线路和车站数据…”仍正常显示，“正在初始化三维地图…”只在真正进入省份地图预览前出现。
- 验证：`npm run build`（含 `verify:dist`）通过；8062 + headless Chromium（1440×900）实测点击“开始新游戏”后省份选择页 `.map-canvas`/`.cesium-widget` 均为 0、无 `.loading-indicator`，SVG 省份图正常；点击江苏后加载遮罩正常，随后预览面板出现、`.map-canvas`/`.cesium-widget` 为 1、60 个车站名录正常，全程无控制台错误。
- 文档同步：4.12、README 与更新日志已改为“省份选择第一步不创建 Viewer，首次进入省份地图预览/继续游戏/读档才初始化”。

### 2026-12-05 — 选站与道岔弹窗共用同一套底图瓦片，设置中统一配置

- 用户要求：“选择始发线路与方向”与“过道岔选择方向”两个界面采用同一套地图瓦片，并可在设置中设置（默认高德地图带路网），删除地图界面的瓦片设置。
- 改动 `src/map/basemap.ts`：`DepartureMapTileId`/`DEPARTURE_MAP_TILE_OPTIONS`/`DEFAULT_DEPARTURE_MAP_TILES`/`isDepartureMapTileId` 重命名为 `DialogMapTileId`/`DIALOG_MAP_TILE_OPTIONS`/`DEFAULT_DIALOG_MAP_TILES`/`isDialogMapTileId`，注释改为“两个弹窗共用二维底图，由 `departureMapTiles` 统一配置，弹窗内不再切换”。
- 改动 `src/components/StationDepartureMap.vue`：删除界面内“底图”切换工具栏（含样式与移动端适配），底图完全由 `tiles` prop 驱动（缺省 `DEFAULT_DIALOG_MAP_TILES`），watch 到设置变化时用 `setBasemap` 保留地理中心切换。
- 改动 `src/components/JunctionMap.vue`：删除界面内“高德底图”切换工具栏，接入 `tiles` prop；显示坐标转换从仅 GCJ-02 扩展为 GCJ-02/BD-09MC/WGS84 三套（与车站始发图一致），遮罩区分卫星类（`.30`）与其它（`.48`）。
- 改动 `src/components/JunctionDialog.vue`/`src/components/StationDepartureDialog.vue`：新增 `tiles?: DialogMapTileId` prop 并透传给两个地图组件；`App.vue` 的 `JunctionDialog` 传入 `settings.departureMapTiles`（车站始发弹窗原本已透传）。
- 改动 `src/components/SettingsPanel.vue`：设置项更名“选站与道岔界面底图”，说明改为两个弹窗共用、默认高德卫星带路网、弹窗内不再切换；许可文案同步。
- 改动 `src/config.ts`/`src/core/storage.ts`：字段与注释更名，旧设置缺省或未知值仍回落到 `amap-hybrid`。
- 改动 `tests/mercator.test.ts`：导入与用例名同步更名。
- 验证：`npm run build`（含 verify:dist）通过；`npm test` 32 文件、202 项通过。正式数据、拓扑、动力学、相机与 V1 存档未修改。

### 2026-12-06 — 电脑端选省地图默认视野西移

- 用户反馈：电脑端“第一步·选择省份”的中国地图默认太偏东，希望稍向西、尽量接近参考图同时保留新疆/西藏与台湾。
- 根因：`ProvinceMap.vue` 原先所有视口统一使用 `DEFAULT_ZOOM=2`、`DEFAULT_CENTER=(640,480)`，在桌面宽面板下只显示东部，新疆/西藏被裁掉。
- 改动：默认视野改为按视口宽度取值。≥960 px 使用 1.4 倍、中心 `(530,505)`，视野约 x=172.9–887.1、y=203.8–806.3，可同时看到新疆/西藏、东部沿海与台湾；<960 px 保留原 2.0 倍、`(640,480)`，避免手机上整图过密。`复位` 也按当前视口重新计算默认缩放与中心。
- 验证：8062 + headless Chromium 2021×1195 实测桌面 `viewBox="172.86 203.75 714.29 602.50"`，新疆/西藏/青海/甘肃与台湾均可见；959×800 紧凑视口仍为 `390.00 269.13 500.00 421.75`，未改变手机默认视野。`npx vitest run tests` 32 文件、202 项通过；`npm run build`（含 verify:dist）通过。正式数据、拓扑、动力学与 V1 存档未修改。

### 2026-12-18 — 选省进度页等待右侧瓦片地图加载

- 用户要求：选择省份并下载完车站数据后，应等右侧瓦片地图加载完毕再进入选择车站界面；进度条此时应显示“正在加载地图数据”。
- 根因：`selectProvince` 在 `showProvinceRailway` 启动相机飞行后仅等待 170 ms 就关闭 `province-loading`，此时右侧影像/地形瓦片尚未请求或尚未落定，用户先看到空白地图。
- 改动：`CesiumMap` 统一包裹每个影像 provider 的 `requestImage`，维护 `pendingImageryRequests`/`imageryRequestSerial`；新增 `waitForProvinceMap({timeoutMs=12000, quietMs=600})`，先等相机飞行结束（最多 4 秒），再留 800 ms 让最终视野瓦片入队，随后等待影像请求计数归零并稳定 600 ms。只等影像瓦片，不因地形服务超时阻塞。`App.selectProvince` 在绘制车站与线路后把进度页保持在 99%、文案设为“正在加载地图数据”，等 `waitForProvinceMap()` 成功后才切到 100% 并关闭；12 秒超时时显示“地图加载较慢，先进入省份地图预览”。
- 验证：8062 + headless Chromium 选择青海省，进度页从约 0.7 s 起稳定显示“正在加载地图数据”/99%，影像请求计数先升到 64、随后归零；约 4.4 s 切到“加载完成，正在进入省份地图预览”/100%，4.9 s 关闭遮罩，控制台无错误。`npx vitest run tests` 32 文件、202 项通过；`npm run build`（含 verify:dist）通过。正式数据、拓扑、动力学与 V1 存档未修改。

### 2026-12-21 — 选省加载进度平滑与地图加载圆点动画

- 用户要求：线路数据下载/解析时进度条要平滑、不要突变；进入地图瓦片加载阶段时进度条不要卡在 99%，改为 5 个点从左到右循环渐亮渐暗，表示正在加载。
- 改动 `App.vue`：新增 `provinceDisplayPercent` 和 `requestAnimationFrame` 逼近逻辑，目标值只增不减，进度条宽度按平滑值渲染，去掉固定 99% 的停顿；`ProvinceLoadingState` 增加 `indeterminate`。地图加载阶段模板改为渲染 5 个圆点（CSS `animation-delay` 0/0.16/0.32/0.48/0.64 s），隐藏百分比数字，详情文案保持“正在加载地图数据”；完成后再切回 100% 并关闭。
- 改动 `src/style.css`：新增 `.province-loading-dots` 与 `province-loading-dot` 关键帧（5 个 9 px 圆点均匀铺开、逐个亮起再渐暗，1.4 s 循环）；进度填充去掉 CSS width transition，避免与逐帧平滑叠加产生拖尾。
- 验证：8062 + headless Chromium 选择青海省，线路阶段进度条显示值 0.1 s 约 10%、0.4 s 约 28%（单调平滑）；进入地图阶段后显示 5 个点、延迟 0/0.16/0.32/0.48/0.64 s、无百分比数字，文案“正在加载地图数据”；约 7.5 s 显示“加载完成，正在进入省份地图预览”/100%，7.9 s 关闭遮罩，控制台无错误。`npx vitest run tests` 32 文件、202 项通过；`npm run build`（含 verify:dist）通过。正式数据、拓扑、动力学与 V1 存档未修改。

### 2026-12-21 — 选省加载圆点收窄与完成时进度条闪烁修复

- 用户反馈：5 个点之间的间距需要缩窄；地图加载结束后进度条会在一瞬间重新跳起显示，然后又瞬间消失。
- 根因：圆点此前使用 `space-between` 铺满整条进度区域，间距过大；完成态把 `indeterminate` 改回 false 并以 100% 渲染 120 ms，模板从圆点切回满宽进度条再卸载，形成“闪一下”的假进度。
- 改动：`src/style.css` 的 `.province-loading-dots` 改为居中、`gap: 8px`；`App.vue` 新增 `provinceClosing`，地图就绪后的完成态保持 `indeterminate: true`（继续显示圆点、隐藏百分比），给遮罩加 `is-closing` 并在 180 ms 淡出后卸载，不再渲染 100% 条形进度。线路阶段仍保持 rAF 平滑进度。
- 验证：8062 + headless Chromium 2021×1195/1848×914 选择青海省，圆点间距实测 17 px（9 px 圆点 + 8 px gap），无百分比数字；进入地图阶段后直到关闭前未再出现进度条/百分比状态（flash=false）；完成态显示“加载完成，正在进入省份地图预览”并淡出；控制台无错误。`npx vitest run tests` 32 文件、202 项通过；`npm run build`（含 verify:dist）通过。正式数据、拓扑、动力学与 V1 存档未修改。

### 2026-12-21 — 选省加载卡片放大与标题/省份横排

- 用户要求：电脑端“正在加载线路和车站数据”小窗口整体更大、各类文字更大；删除“PROVINCE DATA · 省份数据”小字；省份名称显示在标题右侧且比标题更大。
- 改动 `App.vue`：移除加载卡片的 `.eyebrow`，用 `.province-loading-heading` 横排 `h2` 与 `.province-loading-province`。
- 改动 `src/style.css`：基础卡片宽度 600 px、标题 24 px、省份 30 px；≥960 px 卡片宽 `min(860px, calc(100vw - 48px))`、内边距 38/40/34 px、标题 32 px、省份 40 px、详情 14 px、百分比 22 px、轨道/圆点 12 px；≤620 px 保持紧凑并缩小标题/省份。省份名使用 `margin-left:auto`，窄屏放不下时换行仍靠右。
- 验证：8062 + headless Chromium 1848×914 选择新疆维吾尔自治区，加载中卡片 860×209 px，标题 32 px（372 px 宽）、省份 40 px（316 px 宽）、详情 14 px，标题与省份同一行且无 PROVINCE DATA 眉标；此前的地图阶段 5 点动画、结束淡出、无进度条回跳仍生效。`npx vitest run tests` 32 文件、202 项通过；`npm run build`（含 verify:dist）通过。正式数据、拓扑、动力学与 V1 存档未修改。

### 2026-12-22 — 选省加载状态居中与进度条文件标签

- 用户要求：把“正在准备线路数据 / 正在下载线路数据 / 正在加载车站几何”这一行灰色小字放在对话框的中上方居中；进度条中心显示当前加载的内容或文件，模仿参考加载条的居中文字风格；不改主题色。
- 改动 `App.vue`：`ProvinceLoadingState` 增加 `barLabel`；`selectProvince` 从省份索引取当前文件名（如 `630000-青海省.geojson`）作为线路阶段标签，地图阶段为“地图瓦片”。详情行移到标题下方、进度条上方，百分比仍在该行右侧；确定进度条的填充层中央叠加文件/内容标签。
- 改动 `src/style.css`：新增 `.province-loading-status`（灰色、居中，两侧留出百分比空间）与 `.province-loading-bar-label`（卡片底色标签）；进度条改为 26 px（≤959）/34 px（≥960）以容纳文字，填充改为 `linear-gradient(var(--accent), var(--accent-bright))`，避免旧 Chromium 不支持 `color-mix` 导致填充透明；圆点区高度与进度条一致。主题令牌未改。
- 验证：8062 + headless Chromium 1848×914 选择青海省，线路阶段状态行 `x=535,w=778,y=461` 居中，百分比在右，进度条 `535,496,778×34`，中心标签 `630000-青海省.geojson`（175×22），填充宽度随进度平滑变化；进入地图阶段状态行居中显示“正在加载地图数据”，5 点动画保留，结束后正常淡出。`npx vitest run tests` 32 文件、202 项通过；`npm run build`（含 verify:dist）通过。正式数据、拓扑、动力学与 V1 存档未修改。

### 2026-12-24 — drive/main 同步与 cnrail 2.0 线路、车站数据版本

- 分支操作：先把原工作区未提交的选省加载进度页修复提交为 `004ff4a`；将 `drive` 并入 `main` 得到合并提交 `1dcc51b`，随后把 `drive` 快进到同一提交，`main` 与 `drive` 内容一致。再从 `drive` 创建并切到 `cnrail-newline`。8062 的 Docker 容器 `crts-dev-8062` 绑定挂载本工作区，重启后即服务新分支。main/drive 已推送到 origin（均为 `1dcc51b`），`cnrail-newline` 作为本项目的新分支在完成后推送。
- 用户要求：检查并爬取 [cnrail 2.0](https://cnrail.geogv.org/zhcn/) 的全国线路/车站数据，统一结构化后作为新的线路数据版本加入；设置中友好名称为 **“2.0（来自cnrail）”**；线路按高速/快速/城际/普通客/普通货/其他分类并用不同颜色；车站按重要枢纽/客货等级/编组站/货运站/线路所/设施/货场/动车整备场分类，保留运营路局、电报码、省市县以及正线前后站/终点方向；“正线通达”关系先结构化留存，不要求本轮在界面使用。
- 抓取：用 cnrail `/api/poi/{kid}` 沿车站 `connection` 做多源闭包（初始北京站 + z8/z9/z10 瓦片 `railpoi` + z15 站点瓦片），并抓取 `/api/feature/{eid}` 线路元数据（826 条线路）。站点共 9,206 条全国铁路 POI；z10 用于线路 `rail` 瓦片分类（3,648 个瓦片），z8/z9 提供额外线路名/类型；z15 逐站瓦片补充 `railpoi` 分类并采集 `imptpoi` 中的铁路设施。`railway_facility/railway_depot/railway_coach_yard` 共 35 个设施（16/13/6），站点未分类 69 条（0.75%）。爬取缓存位于 `data/cnrail/cache/`（已忽略）。
- 数据：`data/cnrail/geojson/` 33 省、324,634 个要素，几何/顺序/`osm_id` 与正式数据一致，追加 `cnrail_class/cnrail_tracks/cnrail_id/cnrail_name/cnrail_source/cnrail_tile_type/cnrail_color`；分类来自瓦片 HSR/RR/R/F/NONE + 线路 API + 名称含“城际”单独归 `intercity` + LINK/铁路渡轮归 `other`。双层/单轨优先取线路 API `lines`，多区段混合退回瓦片类型后缀。类计数：高速 50,776、快速 25,579、城际 9,436、普客 171,879、普货 30,346、其他 36,618；253,473 个要素匹配到线路 API id；classification source 为 name+spatial 98,951、api 124,062、spatial 30,601、name 43,745、fallback 27,275。`data/cnrail/stations.json` 9,241 条（含 35 设施）、`lines.json` 826 条、`station_connections.json` 8,834 个有连接车站（7.3 MB，运行时不加载）；cnrail 展示坐标用 2,728 个电报码匹配的正式车站拟合仿射转换到 WGS84（中位残差 114.9 m、P90 236.5 m），线路几何不做二次偏移。
- 代码：`RailwayDataSource` 增加 `cnrail`，`RAILWAY_DATA_SOURCE_OPTIONS` 统一提供设置标签；`GameSession.setRailwayDataSource` 在 cnrail 与旧版/增强之间切换时重建 `StationRepository` 为 `cnrail/stations.json` 或正式 `stations.json`，清空 `stationCache`；`StationRepository` 支持数据集路径和 `stationKey`（cnrail kid，否则电报码），设施 `full_name` 不强行补“站”；`StationLabelRenderer` 实体/标签集合改用 `stationKey`。`cnrailLines.ts` 集中六类分类/颜色/双线宽度；省域预览 `CesiumMap.showProvinceRailway`、车站始发 2D 图按分类着色（驾驶钢轨 `RailRenderer` 的分类着色已在 2026-12-25 按用户要求移除）；省域“地图选点”页签和车站始发弹窗增加分类图例；车站列表行显示 cnrail 类别标签，车站始发头部显示类别和运营路局。`vite.config.ts` 复制 `cnrail` 成品文件（不含 cache），`verify-dist.mjs` 校验 33 个 cnrail GeoJSON、站点/线路/连接/索引/README。数据/抓取脚本为 `data/scripts/cnrail_common.py`、`crawl_cnrail.py`、`build_cnrail_dataset.py`；`data/README.md`、`THIRD_PARTY_NOTICES.md` 与 README 已同步来源、许可和限制。
- 验证：`npm test` 33 文件、209 项通过；`npx vue-tsc --noEmit` 通过；`npm run build`（含 `verify:dist`）通过。8062 + headless Chromium 实测：设置下拉显示“2.0（来自cnrail）”；切换后 `session.railway.source`/`session.stations.dataset` 均为 `cnrail`，车站数 9,241（35 设施）；安徽省预览站名列表显示“小型车站（无旅客服务）/中等车站（客/货）”等类别，网络区段按 passenger/hsr/freight/other/fast 分类；地图选点页签显示六类图例；搜索“机务段”显示“北京机务段…其他铁路设施”；打开北京南始发弹窗显示“重要枢纽（客/货）·中国铁路北京局”和高速/城际/普客/其他线路类别；全程控制台无错误。
- 已知边界：cnrail 只通过矢量瓦片提供线路几何，2.0 复用正式 OSM 几何以保留拓扑和 V1 区段编号；线路分类按线路名/最近瓦片区段匹配，密集枢纽或未命名站场可能取到相邻类别（`cnrail_source`/`cnrail_tile_type` 可审计）；设施仅从车站附近 z15 瓦片采集，非全国全量；69 个站点未在任何已抓取瓦片命中分类；`prev`/`next` 是 cnrail 线路站点序列的前/后一站，不代表上下行或联锁；`station_connections.json` 当前不随启动加载。


### 2026-12-25 — 省域预览 cnrail 分类线可见性修复

- 现象：8062 的 headless Chromium 验证发现，初始提交后 cnrail 省域预览在 `GroundPolylinePrimitive` ready 后不再显示彩色线路；旧版（formal）在相同无地形渲染路径下也同样只剩车站圆点，说明这与分类数据无关，是贴地批量几何在无地形/批量异色路径下不可见的预存渲染边界。
- 原因：`CesiumMap.syncProvinceRailVisibility` 在贴地几何 ready 后隐藏同步构建的椭球面批量折线（fallback）；无地形或 headless/SwiftShader 路径下贴地几何虽 `ready` 且 `_sp` 存在，却不产生可见线条，于是省域预览只剩站点。强制显示 fallback 后六类颜色正常可见。
- 修复：在 `CesiumMap` 增加 `provinceColoredLines`（`showProvinceRailway` 检测到任意区段带 `cnrailClass` 即置位，清理时复位）。2.0 的省域预览固定使用椭球面批量折线：`syncProvinceRailVisibility` 对彩色线不使用地面线，`animate` 在贴地几何 ready 后隐藏地面线并恢复 fallback、关闭地形深度测试；旧版/增强版原有贴地/批量切换逻辑不变。分类颜色仍由 `cnrailLines.ts` 统一提供，双线线宽不变。
- 验证：修复后 8062 headless Chromium 打开 cnrail 安徽省预览等待 10 秒，`ground.show=false / ground.ready=true / fallback.show=true / depthTestAgainstTerrain=false`，截图可见高速红、快速橙、普客绿等等级颜色线路；控制台无错误。旧版/增强版的既有贴地路径未改动。
- 该修复提交位于 `cnrail-newline` 分支，接在数据版本提交 `90582db` 之后；main/drive 的 `1dcc51b` 同步不受影响。

### 2026-12-25 — 驾驶轨道取消分类着色，颜色仅保留在地图

- 用户要求：不同等级线路的颜色只在各个地图中体现；实际游戏渲染的轨道不需要着色，保留原版轨道。
- 修改：`src/map/RailRenderer.ts` 移除 `cnrailLineColor` 引用和按 `cnrailClass` 取色逻辑，双钢轨恢复原来的 `#828d86`；该文件现在与 `1dcc51b` 的原版逐字一致。`SceneryManager`/`sceneryGeometry.ts` 的近景钢轨、道床、轨枕配色原本就独立于 cnrail，未作修改。
- 保留：`CesiumMap.showProvinceRailway` 的省域预览、`StationDepartureMap` 的始发 2D 图、`NewGamePanel` 地图图例和 `StationDepartureDialog` 线路类别图例仍按 cnrail 类别着色；`cnrail_tracks` 的双线/单线宽度只用于地图。
- 验证：`tests/rail-renderer.test.ts` 新增“传入 `cnrailClass: 'hsr'` 区段，双钢轨仍为 `#828d86`”用例；`npm test` 33 文件 210 项通过；`npm run build` 含 `verify:dist` 通过；8062 省域预览等待 10 秒后仍显示六类彩色线，控制台无错误。
- 提交位于 `cnrail-newline` 分支；README 与 data/README 已同步“地图按类别着色、驾驶轨道保持原版灰色”的说明。

### 2026-12-25 — 检查页支持选择线路数据类型

- 用户要求：`/dev/railway-check` 线路检查工具应能选择检查的线路数据类型，可检查多种不同类型的数据资料，默认检查 2.0 版。
- 新增 `dev/railway-check/dataSources.ts`：集中提供三种检查数据类型（默认 `cnrail` 2.0、`enriched` 新版 OSM 增强、`formal` 旧版正式分省）及车站数据集映射。检查页默认值独立于主应用设置，主应用仍默认旧版；检查页不读写主应用的 `railwayData` 或 `localStorage`。
- `Inspector.vue` 顶部新增“线路数据类型”下拉和说明；切换时重建 `RailwayRepository`/`RailNetwork`/`StationRepository`，清空已加载省份、断点、选中项和站点，再重新加载当前省份，不继承上一类型已加载的邻省。2.0 使用 `data/cnrail/stations.json`（9,241 条含设施），旧版/增强使用 `data/stations.json`（2,879 条）；注入 `BinaryFetcher` 后增强类型优先读取 `enriched/fgb/`，失败由仓库回退 GeoJSON。导出 JSON 增加数据源字段，文件名带类型后缀。
- 验证：`npm test` 33 文件、212 项通过（`railway-check.test.ts` 新增 2 项）；`npm run build`（含 `verify:dist`）通过。8062 开发页与 `dist` 生产页均实测默认 2.0；切换增强请求 `enriched/fgb/320000-江苏省.fgb`，切换旧版请求正式 GeoJSON；站点数 9,241 ↔ 2,879 正确更新，导出 `railway-check-320000-cnrail.json` 含 `dataSource/dataSourceName/stationDataset`，控制台无错误。
- 文档同步：`dev/railway-check/README.md`、根 `README.md`、`docs/RAILWAY-TOPOLOGY.md` 与本文件。本轮只改检查页、测试和文档，未修改正式线路/车站数据、主应用设置默认值、拓扑、动力学或 V1 存档；分支 `cnrail-newline`，改动尚未提交。

### 2026-12-25 — 瓦片设置更名与选站/道岔独立

- 用户要求：“三维地图瓦片”改为“游戏内地景瓦片”；原“选站与道岔界面底图”拆成两个独立设置——“选站界面瓦片”和“道岔界面瓦片”。
- 改动 `src/config.ts`/`src/map/basemap.ts`：保留 `mapTiles`（游戏内地景）、`departureMapTiles`（选站界面：三维选站页 + 车站始发二维弹窗），新增 `GameSettings.junctionMapTiles`（道岔界面）；新增 `DEFAULT_JUNCTION_MAP_TILES`（默认 `amap-hybrid`，与选站候选列表共用）。
- 改动 `src/core/storage.ts`：读取 `junctionMapTiles`，合法值保留；旧设置缺少该字段时继承旧 `departureMapTiles`（再否则默认），升级后两字段独立保存。
- 改动 `src/components/SettingsPanel.vue`：开发者选项内三个独立下拉——“游戏内地景瓦片”“选站界面瓦片”“道岔界面瓦片”，各自说明适用范围；许可文案同步。
- 改动 `src/App.vue`/`JunctionMap.vue`/`StationDepartureMap.vue`：`StationDepartureDialog` 继续使用 `departureMapTiles`，`JunctionDialog` 改用 `junctionMapTiles`，道岔地图缺省回落到 `DEFAULT_JUNCTION_MAP_TILES`；设置变更只对当前三维视图使用 `mapTiles`/`departureMapTiles`，道岔设置不影响三维地图。
- 验证：8062 + headless Chromium 设置面板列出 `界面外观 / 铁路数据版本 / 游戏内地景瓦片 / 选站界面瓦片 / 道岔界面瓦片` 五个 `aria-label`；把选站改为 `baidu-street`、道岔改为 `arcgis-street` 后 localStorage 分别保存 `departureMapTiles:'baidu-street'`、`junctionMapTiles:'arcgis-street'`，`mapTiles` 保持 `amap-satellite`；旧共享字段迁移由 `tests/storage.test.ts` 覆盖。`npx vitest run tests` 33 文件、213 项通过；`npm run build`（含 verify:dist）通过。正式数据、拓扑、动力学与 V1 存档未修改。

### 2026-12-26 — 选站地图车站图标与站名改为 cnrail 图例风格

- 用户要求：选择出发位置右侧三维地图的车站点和站名参照“中国铁路地图”cnrail 的图例/图标和粗体、颜色样式；允许直接爬取素材。
- 新增 `src/map/stationStyles.ts`：按 cnrail 地图样式 `wtrans2-general-default-zhcn` 的 `station-pax-01-LT`/`station-pax-245-LT` 规则映射类别到图标、文字颜色、粗体、图标尺寸和标签优先级；旧版/增强数据无分类时回落到 `station4` 小型客运站样式。
- 新增 `media/station-icons/`：从 cnrail 地图 sprite（`@2x`）裁出的 14 个站点/设施 32 px PNG（station0/1/2/4/5、stationf1/2/5、marshaling_yard1/2、signal_station、railway_facility/depot/coach_yard），随 media 一起进入构建产物；`THIRD_PARTY_NOTICES.md` 与设置-数据来源说明补充来源/许可。
- 改动 `StationLabelRenderer.ts`：Cesium `point` 7 px 圆点改为类别 `billboard`（14–20 px）；标签由深色底板/浅色字改为类别颜色、主要车站/枢纽/编组站/重要货运站粗体、白色半透明描边、无底板；概览标签优先级先按类别（枢纽/主要站优先）再按屏幕中心距离，驾驶仍按近处距离。
- 改动 `tests/station-styles.test.ts`：覆盖主要类别颜色/粗体、设施图标、旧数据回落、优先级和图标文件存在；`tests` 34 文件 217 项通过。`npm run build` 通过（含 verify:dist，`dist/media/station-icons` 14 个图标）。
- 验证：8062 + headless Chromium 1848×914，设置 `railwayData=cnrail` 选择北京市，右图 120 个有坐标车站显示 cnrail 图标/彩色粗体站名；蓝色客运站、灰色无旅客服务/线路所、棕色编组站、橙色枢纽图标和粗体深色/蓝色标签按图例区分；控制台无错误。旧版默认数据仍按小型客运站图标/蓝色标签回落，不改变车站数据、分类、拓扑、动力学或 V1 存档。

### 2026-12-27 — 低缩放隐藏灰色小型车站

- 用户要求：地图上大量灰色小型车站遮挡视线，在一定缩放等级之外不显示。
- 改动 `src/config.ts`：新增 `stationLabels.detailMaxCameraHeight: 35_000`（相机高度阈值，约市级缩放）。
- 改动 `src/map/stationStyles.ts`：`station5`（小型车站无旅客服务）、`stationf5`（小型货运站）与未知类别标记 `detailOnly: true`；其他类别、旧版回落 `station4` 不隐藏。
- 改动 `StationLabelRenderer.ts`：`updateDetailVisibility()` 每帧比较相机高度，仅在跨越阈值时批量切换 `detailOnly` 站点的 `billboard.show`；低缩放时清掉其标签可见性，标签防重叠候选也跳过它们；`showOverview` 立即应用；升至市级阈值以下时强制下一次标签布局。驾驶视角高度远低于阈值，行为保持不变。
- 验证：8062 + headless Chromium，`railwayData=cnrail` 选择北京市，省级概览相机高度 196,885 m、120 个站点中 53 个灰色小型站隐藏（`detailVisible=false`）；将相机拉近到 16,885 m 后 120 个站点全部显示（`detailVisible=true`），控制台无错误。`npx vitest run tests` 和 `npm run build` 通过。正式数据、类别、拓扑、动力学与 V1 存档未修改。

### 2026-12-27 — 拖动地图时保持车站文字可见

- 用户反馈：拖动鼠标平移地图时车站文字消失，移开鼠标后又出现。
- 根因：`StationLabelRenderer.setCameraMoving(true)` 在 `camera.moveStart` 直接 `hideAll()`，`refreshVisibleLabels` 在移动期间也持续隐藏标签，直到 `moveEnd` 才恢复；这是为省域预览缩放性能加入的旧行为。
- 修复：相机移动期间不再隐藏标签。标签挂在站点实体上，Cesium 会随地图自然移动；`setCameraMoving` 只记录状态，`refreshVisibleLabels` 在移动中直接暂停屏幕空间防重叠重排，`moveEnd` 后立即重新布局并补充进入视野的站名。避免拖动时每 200 ms 做整省投影，同时文字不再闪没。
- 验证：8062 + headless Chromium，`railwayData=cnrail` 北京市预览；鼠标拖动前后相机高度 196,885→196,907 m，显示标签数保持 27→27（`cameraMoving=true` 时未隐藏），松手后重排为 28；控制台无错误。`npx vitest run tests` 34 文件 217 项通过，`npm run build` 通过。正式数据、拓扑、动力学与 V1 存档未修改。

### 2026-12-28 — 游戏设置窗口固定标题栏与左上角关闭按钮

- 用户要求：游戏设置窗口的关闭“X”号始终显示在左上角，类似桌面窗口；滚动设置内容时关闭入口不能滚出视野。
- 改动 `src/components/SettingsPanel.vue`：关闭按钮移到标题栏左侧并补充 `type="button"`、`aria-label="关闭游戏设置"`、`title="关闭设置"`；顶层增加 `role="dialog"`、`aria-modal="true"`、`aria-labelledby="settings-title"`，标题包在 `.settings-heading` 中。
- 改动 `src/style.css`：`.settings-panel` 改为纵向 flex 且整窗不再滚动；`.settings-header` 固定不收缩，关闭按钮与标题左对齐；`.settings-body` 在设置窗内独立纵向滚动（`flex:1; min-height:0; overflow-y:auto; overscroll-behavior:contain`）。`SavePanel` 及其他弹窗的滚动和标题栏样式未改。
- 验证：8062 + headless Chromium（Chromium 99，1440×900 与 375×667），桌面设置窗 720×810 px，正文 `clientHeight=701`、`scrollHeight=972`；滚动到底前后关闭按钮视口位置保持 `x=389, y=74`（34×34 px），标题栏不随内容移动；375 px 下关闭按钮位于 `x=33, y=56`，控制台无错误。`npm test` 34 文件 217 项通过；`npm run build`（含 `verify:dist`）通过。
- 范围：仅改动设置窗组件与样式、文档；未改正式数据、设置结构、拓扑、动力学、Cesium 相机或 V1 存档。分支 `cnrail-newline`，本轮改动尚未提交，工作区保留此前 cnrail 相关未提交修改。

### 2026-12-28 — 分支合并、2.0 数据拆分与 2.0 (cnrail) 增量线路

- 用户要求：把当前正在修改的新地图分支并入 `drive` 和 `main`；把现有 2.0 线路改名为“2.0 仅车站设施”，新增线路数据类型“2.0 (cnrail)”；新线路数据全盘按 cnrail、采用增量方案并在当前新分支修改。
- 合并/分支：`cnrail-newline` 的 `c577811`（包含车站图标/地图数据选择器等当时工作）已合入 `drive` 与 `main`。本轮 2.0 拆分和完整线路数据继续只在 `cnrail-newline`，提交 `0fdf070`，未并入 `drive`/`main`。上一时段的未提交工作已随 `c577811` 提交。
- 代码：`RailwayDataSource` 增加 `cnrailFull`；设置/检查页选项改为四项：旧版、新版、`2.0 仅车站设施`（原 `cnrail`）、`2.0 (cnrail)`（`cnrailFull`）。`isCnrailDataSource()` 让两种 2.0 都切换 `data/cnrail/stations.json`；`cnrailFull` 读取 `data/cnrail-full/provinces_index.json`，索引合并支持更新计数并保留追加新省级条目的能力（当前数据未使用）。检查页默认改为 `cnrailFull`，主应用默认仍 `formal`。省选地图禁用省文案由“暂无车站数据”改为“暂无线路数据”。
- 数据：新增 `data/cnrail-full/`（33 省、186 MB），以 `data/cnrail/geojson` 为基础按原顺序复制，在各省末尾追加 61 个增量要素（15,624 个线段，覆盖 55 条基础线路），既有要素的顺序/`osm_id`/区段 ID 保持不变；索引、README、`incremental_manifest.json`、复制自 `data/cnrail/` 的 `lines.json`/`station_connections.json` 一并加入。生成脚本 `data/scripts/build_cnrail_full_dataset.py`，裁剪参考边界 `data/scripts/china_province_full.geojson`（China-GeoData MIT）。
- 增量方法：cnrail z10 名称对比正式 OSM 名称得到 297 个名称缺口，剔除 8 个基础线路名已存在的桥隧/结构分段后为 226 个目标基础线路；沿目标 z10 几何抓取 z14 `rail` 瓦片（当前缓存阶段扫描 4,444 个非空 z14 rail 瓦片），按已有 OSM 采样点 250 m 邻域计算覆盖率；基础覆盖率 ≥ 0.80 不重复添加（168 条），< 0.30 整条加入，0.30–0.80 仅加入自身覆盖率 < 0.50 的 z14 分段。新几何按省合并为 `MultiLineString`，分类/轨道数优先取 `lines.json` API；新要素带 `cnrail_source=incremental`、`cnrail_class`、`cnrail_name` 等。新增线名包括兰张、包西、西延、西渝、贵南、盘兴、渝厦、沪渝蓉、杭温、杭衢、池黄、宜兴、淮蚌、淮阜、荆荆、襄荆、广湛、广惠城际、怀兴城际等。
- 已知边界：cnrail 车站/线路 API 有 253 个台湾车站和 14 条含台湾车站的 API 线路，但其当前 z14/z15 瓦片在台湾只有 `water` 图层、没有 `rail` 图层，无法提取线路几何；`cnrail-full` 实际仍为 33 省，台湾保持无线路索引、不可选。168 条高覆盖率基础线路（大量为既有线路的通名/别名）不重复添加、不重命名；未导入未命名站线/场线；新线路拓扑仅依赖几何端点，未额外生成与既有线路的联络接入。
- 验证：`npm test` 34 文件、218 项通过；`npm run build`（含 `verify:dist`）通过，检查 33 省 `/cnrail-full` 数据。8062 + headless Chromium：设置显示四项、默认仍 `formal`；切到 `2.0 (cnrail)` 后 `railway.source=cnrailFull`、车站数据集 `cnrail`（9,241 条）；选择甘肃省后加载 `cnrail-full/geojson/620000-甘肃省.geojson`，9,997 个区段中 532 个 `cnrail_source=incremental`，其中 433 个名为“兰张高速线”，控制台无错误；切回刷新后无残留 HMR 报错。

### 2026-12-28 — 3.0：全量 OSM 分省几何整体替换

- 用户要求：在当前已修补 2.0 基础上按“整体替换方案”改用更新版本的 OSM 全量分省几何，覆盖更完整；接受区段 ID 变化和旧存档/拓扑影响；新数据称为 **3.0**，并自行检查拓扑、找出最优修复方法。
- 数据：新增 `data/osm3/`（33 省、221 MB），使用本机全量 OSM 中国 PBF（`/root/HDD/maps/osm/china-latest.osm.pbf`，`2025-08-12T20:21:30Z` 快照，403,572 个在用 railway way）重新生成；按 China-GeoData 省界裁剪后 402,633 个基础要素，追加 16 个仍缺失的 2.0 cnrail 增量要素，共 402,649 个要素、2,885,630 点；相对旧正式 324,634 个要素增加 78,015 个。索引、manifest、README、拓扑报告、复制的 `lines.json`/`station_connections.json` 一并加入；生成脚本 `data/scripts/build_osm3_dataset.py`。
- 分类继承：优先按 `osm_id`+`layer` 复制 2.0 的 `cnrail_*`，新 way 按名称继承，再按唯一 cnrail API、z10 名称类型、保守规则补齐；分类来源 api 126,397、name+spatial 95,847、fallback 76,580、name 42,621、inherited 32,060、spatial 29,128、incremental 16。16 个残留增量线名为包西、哈伊、宜兴、巢马、广湛、曹坊、杨闵、杭衢、淮蚌、淮阜、盘兴、衢州西、西延、西渝、郑州国际陆港专用铁路、金建。
- 代码：`RailwayDataSource` 增加 `osm3`（显示“3.0”）；`isCnrailDataSource()` 纳入 `osm3`，3.0 同样使用 `data/cnrail/stations.json`；`RailwayRepository.loadIndex` 合并 `osm3/provinces_index.json`。设置/检查页选项变为五项，主应用默认仍 `formal`，检查页默认改为 `osm3`；`vite.config.ts`/`verify-dist.mjs` 复制并校验 3.0 的 33 省数据、README、manifest、拓扑报告和连接资料。
- 存档：V1 存档新增可选 `railwayData` 来源字段；`formal/enriched/cnrail/cnrailFull` 旧存档仍共用原几何/区段 ID，可互换读取；`osm3` 与旧版 ID 不兼容。`GameSession.restore` 加载前拒绝版本不匹配，避免同序号区段被静默误读；3.0 存档不能旧版读取，旧存档在 3.0 下也拒绝。旧存档对应 2.0/旧版仍可正常读取。
- 拓扑：同代码加载 33 省，3.0 为 376,263 个 code=6101 区段/466,721 节点；旧正式 299,121/372,102。3.0 的 `isolated` 端点组率 1.45% vs 旧版 1.79%，弱连通分量率 0.73% vs 0.88%，被过滤连接率 2.77% vs 2.72%，属性冲突连接 108 vs 122；绝对断点随区段数增加 25.8% 而增加，主要来自新增站场、专用线、支线和城市轨道。未发现需额外伪造联络线的系统性提取缺陷；3.0 的断点列表/区段 ID 不能沿用 2.0，完整逐省报告在 `data/osm3/topology_report.json`。
- 验证：`npm test` 35 文件、224 项通过；`npm run build`（含 `verify:dist`）通过，校验正式/增强/cnrail/cnrail-full/osm3 各 33 省。8062 + headless Chromium：设置下拉五项、默认 `formal`；切 3.0 后 `railway.source=osm3`、车站数据集 `cnrail`（9,241 条）；甘肃省预览加载 `osm3/geojson/620000-甘肃省.geojson`，11,006 个区段，控制台无错误；检查页默认 3.0，江苏省加载 11,411 个区段，9,241 个站点/设施，控制台无错误。
- 边界：3.0 基础 OSM 快照为 2025-08，而 cnrail 分类/残留目标来自 2026-11，属于“较新全量 OSM + 仍缺失 cnrail 增量”的组合；若需要 2026-12/更新全量 PBF，可运行 `build_osm3_dataset.py --pbf <file>` 重新生成。当前全量中国提取仍不含台湾 rail 图层，3.0 仍为 33 省。未合并到 `drive`/`main`，保留在 `cnrail-newline`。


### 2026-12-28 — 3.0 设为默认线路数据，旧版/新版更名

- 用户要求：把 3.0 线路数据改为默认采用的数据；把原“旧版”改名为“0.1 demo”，原“新版”改名为“1.0 OSM增强”。
- 默认：`DEFAULT_SETTINGS.railwayData` 从 `formal` 改为 `osm3`；`GameSession` 构造器缺省值同步为 `osm3`，`loadSettings` 对缺失/未知 `railwayData` 回落 `osm3`。设置面板、主界面和检查页默认均选 3.0。已有明确保存为 `formal`/`enriched`/`cnrail`/`cnrailFull` 的用户选择保留，不强制改写。
- 名称：内部 ID 不变（`formal` / `enriched` / `cnrail` / `cnrailFull` / `osm3`）；`formal` 显示名改为 **“0.1 demo”**，`enriched` 改为 **“1.0 OSM增强”**，`cnrail`/`cnrailFull`/`osm3` 仍为“2.0 仅车站设施”/“2.0 (cnrail)”/“3.0”。设置说明、数据来源、检查页、`README.md`、`data/README.md`、`data/osm3/README.md`、`dev/railway-check/README.md`、`docs/RAILWAY-TOPOLOGY.md` 同步。
- 存档：旧设置没有 `railwayData` 字段时现在默认 3.0。旧存档（无 `railwayData` 或旧数据版本）在 3.0 下仍按既有规则拒绝，需要切到 0.1 demo 或 2.0 读取；3.0 存档也不能在旧版读取。没有新增自动迁移或同序号映射，避免把旧区段 ID 静默读成新几何。
- 验证：`npm test` 35 文件、225 项通过（新增默认 3.0/车站数据集断言，更新标签与设置迁移断言）；`npm run build`（含 `verify:dist`）通过；8062（重启开发容器后）fresh headless Chromium：主界面默认 `railway.source=osm3`、车站数据集 `cnrail`（9,241 条），设置五项名称为“0.1 demo / 1.0 OSM增强 / 2.0 仅车站设施 / 2.0 (cnrail) / 3.0”，甘肃省加载 `osm3/geojson/620000-甘肃省.geojson`（11,006 区段），检查页默认 3.0 且选项名称同步，控制台无错误。
- 范围：只改默认设置、标签和文档；正式数据、3.0 数据文件、拓扑、动力学、V1 存档结构与来源校验逻辑未改。提交位于 `cnrail-newline` 分支。


### 2026-12-29 — 修复 3.0（cnrail 车站）点击站名无法打开车站始发界面

- 用户反馈：采用 3.0 线路数据时，在始发界面点击地图上的车站名，无法进入原先的车站始发（选择始发线路与方向）界面。
- 根因：三维车站实体 id 使用 `stationKey`：2.0/3.0 的 cnrail 车站主键是 `kid`（另有一批设施没有电报码），而 `App.armProvincePicking()` 收到点选结果后调用的是 `StationRepository.byCode()`，只按 `telecode` 回查。`kid` 与电报码不同，导致 2.0/3.0 下所有地图车站点选都查不到车站并静默返回，弹窗不出现；0.1 demo/1.0 OSM增强的 `stationKey` 恰好是电报码，所以旧数据仍正常。车站搜索列表直接传 `Station` 对象，不受影响。
- 修复：`src/data/stations.ts` 新增 `StationRepository.byKey(key)`，按 `stationKey` 回查（cnrail 用 kid、旧版用电报码）；`App.vue` 的地图点选回调改用 `byKey`，`CesiumMap.setPicking` 的参数名同步为 `stationKey`。未改线路数据、地图绘制、拓扑、动力学、存档或车站数据集。
- 验证：`tests/cnrail-data.test.ts` 新增“地图点选按车站主键回查”用例，覆盖 kid 回查、正式电报码回查与缺失键；`npm test` 35 文件、226 项通过；`npm run build`（含 `verify:dist`）通过。另用真实 3.0 数据对全国 8,916 个有坐标车站运行 `buildStationDeparture`：78 个站点在 1,500 m 内没有 code=6101 线路（多为尚未录入 OSM 的新站或城市轨道/设施站），其余均可生成线路快照；地图点选是本次修复的直接路径。

### 2026-12-29 — 新增驾驶性能监测显示（开发者选项，默认关闭）

- 用户要求：增加性能监测显示功能；在开发者选项中开启、默认关闭；开启后游戏内渲染界面右上角以灰白色小字显示标签页运行内存、游戏运行帧率、网络延迟、网络流量速度。
- 设置：`GameSettings.performanceMonitor` 默认 `false`，开发者选项新增开关；`loadSettings` 对缺失或非布尔值回落关闭；`settingsVersion` 保持 2，V1 存档不变；该开关仅存 `localStorage`。
- 实现：新增 `src/core/performance.ts`（内存读取、资源传输字节汇总和显示格式化）与 `PerformanceMonitor.vue`（rAF 帧率、每秒内存、5 秒同源 HEAD 延迟探测、Resource Timing 流量速度）；`APP_CONFIG.performanceMonitor` 集中采样/探测超时与查询参数。仅在驾驶页且开启时挂载于 `.drive-display` 右上角，关闭或离开驾驶即卸载并清理定时器、观察器、rAF 和探测请求。
- 样式：灰白色 10 px/9 px 小字叠加三维画面，使用 `--performance-label` / `--performance-value` / `--performance-shadow` 主题令牌（深、浅主题同色）；无障碍标签“性能监测”；开启时状态横幅下移避免重叠。
- 边界：内存为 Chromium `performance.memory.usedJSHeapSize`（JS 堆，并非整个标签页/进程的物理内存）；延迟为对当前页面服务器的同源 HEAD 往返；流量为下载方向 Resource Timing `transferSize`，不含上传/WebSocket，跨域无 `Timing-Allow-Origin` 时可能计为 0；不支持时显示“不可用”。
- 验证：`npm test` 36 文件、236 项通过；`npm run build`（含 `verify:dist`）通过；8062 + headless Chromium 99 验证默认关闭、开关保存、驾驶右上角四行显示、延迟 422 ms → 15 ms、瓦片缩放后流量 0 → 998.5 KB/s、驾驶中关闭后立即移除，脚本监听的运行时/控制台错误为 0。headless SwiftShader 画面为黑屏、帧率低，仅验证行为，不代表真实 GPU 表现；真实移动端未验收。
- 工作区：分支 `cnrail-newline`；本次改动未提交，保留此前未提交的 3.0 车站点选修复（AGENTS、App、stations、CesiumMap、cnrail 测试）及其他来源不明的工作区文件。

### 2026-12-29 — 地图错误提示、地形超时与一键复制诊断日志

- 用户反馈：地形数据似乎又无法正常加载；每次失败都跳出居中于页面的淡红色警告窗口，需要点击关闭；同时要求提供一键复制的日志用于排查。
- 根因：地图错误此前有两条会打断页面的提示路径：Cesium Viewer 自带的居中淡红色渲染错误面板（`CesiumWidget.showErrorPanel`，由默认开启的 `showRenderLoopErrors` 控制，`scene.renderError` 触发）和 `App.onMapError` 触发的顶部居中错误 toast。普通地形 provider 加载超时只走底部状态栏，因此能弹出这两类提示说明还存在地图初始化/渲染层异常。开发机复测时 `api.cesium.com` endpoint 返回 200，Token 仍有效，ion 地形和瓦片可正常加载，未复现服务端永久故障；具体渲染异常需日志确认。
- 改动：`Viewer` 增加 `showRenderLoopErrors: false`；`CesiumMap` 监听 `scene.renderError` 时记录错误堆栈，地形 provider 初始化超时改为 30 秒，记录 provider 成功/失败与耗时，并监听 terrain `errorEvent`。`MapView` 地图服务状态栏新增“复制日志”“诊断日志”按钮与内存日志面板；地图错误使用独立状态，不被后续地形加载状态覆盖。新增 `core/diagnostics.ts`：内存环形缓冲、脱敏、页面/浏览器环境、全局 error/unhandledrejection、Cesium 相关 XHR/fetch 失败 URL/状态/耗时、异常格式化与 Clipboard/execCommand 复制回退；`main.ts` 安装采集。`App.onMapError` 不再重复弹顶部 toast。
- 验证：`npm test` 37 文件、240 项通过；`npm run build`（含 `verify:dist`）通过；8062 + headless Chromium 99：正常进入北京预览时地形成功日志存在且状态栏自动消失；拦截 ion 请求时状态栏保持“地形暂不可用”，诊断日志含 `HTTPS …/endpoint?access_token=***` 与 XHR 失败；人为让 WebGL `drawElements` 抛错后，状态栏显示渲染错误、诊断日志含完整堆栈，`.cesium-widget-errorPanel` 与重复 toast 均为 0。
- 范围：未改正式数据、拓扑、动力学、高程采样算法、V1 存档结构或设置格式；诊断日志只在页面内存中，刷新即丢弃。
