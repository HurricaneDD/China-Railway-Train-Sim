import {
  Cartesian2, Cartesian3, Cartographic, Color, ColorGeometryInstanceAttribute, EllipsoidTerrainProvider, GeometryInstance,
  GroundPolylineGeometry, GroundPolylinePrimitive, ImageryLayer, ImageryProvider, JulianDate, PerspectiveFrustum, PolylineColorAppearance, PolylineGeometry, Primitive, Rectangle,
  createWorldImageryAsync, createWorldTerrainAsync, HeadingPitchRange, Ion, Math as CesiumMath, Matrix4,
  ScreenSpaceEventHandler, ScreenSpaceEventType, UrlTemplateImageryProvider, WebMercatorTilingScheme, Viewer,
} from 'cesium';
import type { TerrainProvider } from 'cesium';
import { APP_CONFIG } from '../config';
import { cnrailLineColor, cnrailLineDisplayWidth } from '../data/cnrailLines';
import { addDiagnostic, describeDiagnosticError } from '../core/diagnostics';
import type { GameSession } from '../core/session';
import type { CameraMode, LonLat, RailSegment, Station } from '../types';
import { BASEMAPS, DEFAULT_MAP_TILES, type BasemapCoordinateSystem, type MapTileId } from './basemap';
import { cabCameraFov, cabCameraPose, defaultFixedCameraView, fixedCameraFov, fixedCameraPose, rotateFixedCamera, zoomFixedCamera, zoomFixedCameraByScale } from './cameraPose';
import type { FixedCameraSide } from './cameraPose';
import { createBd09ImageryProvider } from './bd09ImageryProvider';
import { createGcj02ImageryProvider } from './gcj02ImageryProvider';
import { RailRenderer } from './RailRenderer';
import { SceneryManager } from './SceneryManager';
import { StationLabelRenderer } from './StationLabelRenderer';
import { TrainRenderer } from './TrainRenderer';
import { CabRenderer } from './CabRenderer';
import { offsetPoint } from '../utils/geo';
import { provinceOverviewRectangle } from './provinceView';
import { withTimeout } from '../utils/assets';

/**
 * Cesium World Terrain 冷启动还要换取 ion 临时令牌、下载 layer.json 并构建可用性。
 * 12 秒会稳定覆盖不了跨境网络；保持异步加载，失败时仍降级为椭球地球。
 */
const TERRAIN_BOOTSTRAP_TIMEOUT_MS = 30_000;

// Cesium emits this shape for PINCH_MOVE although its d.ts declares TwoPointMotionEvent.
type FixedPinchMoveEvent = {
  distance: {
    startPosition: Cartesian2;
    endPosition: Cartesian2;
  };
};

export class CesiumMap {
  viewer!: Viewer;
  onStatus?: (message: string) => void;
  onError?: (message: string) => void;
  serviceStatus = '';
  private disposed = false;
  private serviceGeneration = 0;
  private servicesLoading?: Promise<void>;
  private removeRenderError?: () => void;
  private removeTerrainError?: () => void;
  private mapTiles: MapTileId = DEFAULT_MAP_TILES;
  /** Day/night shading of the globe; the map-selection screen keeps it off for readability. */
  private dayNightLighting = true;
  private tileLayers: ImageryLayer[] = [];
  private tileGeneration = 0;
  private tileLoadFailed = false;
  private railRenderer!: RailRenderer;
  private scenery!: SceneryManager;
  private sceneryCheckTime = 0;
  private provinceRailway?: GroundPolylinePrimitive;
  private provinceRailFallback?: Primitive;
  private provinceColoredLines = false;
  private provinceDepthTestDisabled = false;
  private provinceCameraMoving = false;
  private pendingImageryRequests = 0;
  private imageryRequestSerial = 0;
  private trainRenderer!: TrainRenderer;
  private cabRenderer!: CabRenderer;
  private stationLabels!: StationLabelRenderer;
  private handler?: ScreenSpaceEventHandler;
  private session?: GameSession;
  private cameraTarget?: Cartesian3;
  private cameraRange: number = APP_CONFIG.camera.range;
  private cameraRangeDirty = true;
  private cameraMode: CameraMode = 'cab';
  private fixedView = defaultFixedCameraView();
  private fixedDragging = false;
  private fixedPinching = false;
  private stopFixedDrag = (): void => { this.fixedDragging = false; };
  private stopFixedInteraction = (): void => { this.fixedDragging = false; this.fixedPinching = false; };
  private defaultFov = Math.PI / 3;
  private cabHeading?: number;
  private removeBeforeUpdate?: () => void;
  private previousTime = 0;
  private downPosition?: Cartesian2;
  private pickLocation?: (point: LonLat) => void;
  private pickStation?: (stationKey: string) => void;

  async initialize(container: HTMLElement): Promise<void> {
    Ion.defaultAccessToken = APP_CONFIG.cesiumIonToken;
    const terrain = new EllipsoidTerrainProvider();
    this.viewer = new Viewer(container, {
      baseLayer: false,
      terrainProvider: terrain,
      animation: false,
      baseLayerPicker: false,
      fullscreenButton: false,
      geocoder: false,
      homeButton: false,
      infoBox: false,
      navigationHelpButton: false,
      sceneModePicker: false,
      // Train-local moving geometry must not be projected as ECEF for unused 2D/Columbus modes.
      scene3DOnly: true,
      selectionIndicator: false,
      timeline: false,
      requestRenderMode: false,
      // Cesium 自带的居中淡红渲染错误面板会覆盖地图并遮住操作；错误统一交给应用状态栏和诊断日志。
      showRenderLoopErrors: false,
      msaaSamples: 2,
    });
    this.viewer.scene.globe.baseColor = Color.fromCssColorString('#253a31');
    this.session?.elevation.setProvider(this.viewer.terrainProvider);
    this.viewer.scene.globe.depthTestAgainstTerrain = true;
    // 世界时钟由 App/GameTime 驱动；禁止 Cesium Clock 自己推进时间。
    this.viewer.clock.shouldAnimate = false;
    // 昼夜光照按所选时间计算；昼夜更替开关只控制时间轴是否前进。
    // 地图选择页会调用 setDayNightLighting(false)，避免夜间整个中国区域变黑、无法选点。
    this.viewer.scene.globe.enableLighting = this.dayNightLighting;
    this.viewer.scene.globe.dynamicAtmosphereLighting = this.dayNightLighting;
    // Cesium 默认在相机距地约 10,000 km 以内把 globe lighting 渐隐为全亮
    // （lightingFadeOutDistance = π/2 × 地球半径）。驾驶视角离地只有几十米，
    // 默认值会让夜间地表仍按白天全亮渲染。把渐变窗口压到近零，近地视角才保留昼夜明暗。
    this.viewer.scene.globe.lightingFadeOutDistance = 0;
    this.viewer.scene.globe.lightingFadeInDistance = 1;
    this.viewer.scene.screenSpaceCameraController.minimumZoomDistance = APP_CONFIG.camera.minRange;
    this.viewer.scene.screenSpaceCameraController.maximumZoomDistance = 20_000_000;
    this.viewer.camera.setView({ destination: Cartesian3.fromDegrees(108, 34, 10_500_000) });
    const initialFrustum = this.viewer.camera.frustum;
    if (initialFrustum instanceof PerspectiveFrustum) this.defaultFov = (initialFrustum as PerspectiveFrustum).fov ?? this.defaultFov;
    this.viewer.cesiumWidget.creditContainer.setAttribute('style', 'font-size:10px;opacity:.65');
    this.railRenderer = new RailRenderer(this.viewer, this.session!.elevation);
    this.scenery = new SceneryManager(this.viewer, this.session!.elevation);
    this.trainRenderer = new TrainRenderer(this.viewer);
    this.cabRenderer = new CabRenderer(this.viewer);
    this.stationLabels = new StationLabelRenderer(this.viewer);
    // Apply the selected raster source before the first visible frame; AMap
    // needs no ion round-trip and starts loading immediately.
    this.applyMapTiles(this.mapTiles);
    this.setupPicking();
    this.removeRenderError = this.viewer.scene.renderError.addEventListener((_scene, error) => {
      addDiagnostic('error', 'render', 'Cesium 渲染循环中断', describeDiagnosticError(error));
      if (this.session) this.session.paused = true;
      this.onError?.('三维画面暂时中断，列车已暂停。请重试地图服务后继续驾驶。');
    });
    this.previousTime = performance.now();
    // Update the eye and train-local cockpit before Cesium derives this frame's culling volumes.
    this.removeBeforeUpdate = this.viewer.scene.preUpdate.addEventListener(this.animate);
    void this.retryServices();
  }

  /** Optional online scenery never blocks entry into the simulator. */
  retryServices(): Promise<void> {
    if (this.servicesLoading) return this.servicesLoading;
    this.servicesLoading = this.loadServices().then(() => {
      // Retry a failed Bing layer only after the terrain attempt; AMap is already
      // resident as a fallback and does not need to be recreated.
      if (!this.disposed && this.tileLoadFailed) {
        this.tileLoadFailed = false;
        this.applyMapTiles(this.mapTiles);
      }
    }).catch((error) => {
      if (this.disposed) return;
      addDiagnostic('error', 'terrain', '地图服务重试失败', describeDiagnosticError(error));
      this.serviceStatus = '地形服务恢复失败，请重试；当前驾驶进度已保留';
      this.onStatus?.(this.serviceStatus);
    }).finally(() => { this.servicesLoading = undefined; });
    return this.servicesLoading;
  }

  private followTerrainErrors(provider: TerrainProvider): void {
    this.removeTerrainError?.();
    let logged = 0;
    this.removeTerrainError = provider.errorEvent.addEventListener((tileError) => {
      // 地形服务故障时可能连续报很多瓦片错误；保留前 20 条，避免冲掉更关键的初始化信息。
      if (logged++ >= 20) return;
      const tile = tileError.level === undefined || tileError.x === undefined || tileError.y === undefined
        ? '未知瓦片'
        : `L${tileError.level} ${tileError.x}/${tileError.y}`;
      const detail = [
        tileError.message,
        tileError.error ? describeDiagnosticError(tileError.error) : '',
        `重试次数 ${tileError.timesRetried ?? 0}`,
      ].filter(Boolean).join('\n');
      addDiagnostic('warn', 'terrain', `地形瓦片请求失败（${tile}）`, detail);
    });
  }

  private async loadServices(): Promise<void> {
    const generation = ++this.serviceGeneration;
    const current = () => !this.disposed && generation === this.serviceGeneration && !this.viewer.isDestroyed();
    this.serviceStatus = '正在加载地形，可先选择车站';
    this.onStatus?.(this.serviceStatus);
    const startedAt = performance.now();
    addDiagnostic('info', 'terrain', '开始加载 Cesium World Terrain');
    const [terrain] = await Promise.allSettled([
      withTimeout(createWorldTerrainAsync(), TERRAIN_BOOTSTRAP_TIMEOUT_MS, '地形服务连接超时'),
    ]);
    const elapsed = Math.round(performance.now() - startedAt);
    if (!current()) {
      addDiagnostic('info', 'terrain', '地形服务请求已过期，忽略本次结果', `${elapsed} ms`);
      return;
    }
    if (terrain.status === 'fulfilled') {
      this.viewer.terrainProvider = terrain.value;
      this.session?.elevation.setProvider(terrain.value);
      this.followTerrainErrors(terrain.value);
      addDiagnostic('info', 'terrain', 'Cesium World Terrain 加载成功', `${elapsed} ms`);
    } else {
      addDiagnostic('error', 'terrain', 'Cesium World Terrain 加载失败', `耗时 ${elapsed} ms\n${describeDiagnosticError(terrain.reason)}`);
    }
    const unavailable = terrain.status === 'rejected' ? '地形' : '';
    if (unavailable) {
      this.serviceStatus = '地形暂不可用，已使用基础地球；可继续驾驶或重试';
    } else if (!this.serviceStatus.startsWith('Bing') && !this.serviceStatus.startsWith('正在加载 Bing')) {
      // Do not erase a Bing loading/failure message when terrain finishes later.
      this.serviceStatus = '';
    }
    this.onStatus?.(this.serviceStatus);
    this.viewer.useDefaultRenderLoop = true;
    this.viewer.scene.requestRender();
    const point = this.session?.currentPoint();
    if (terrain.status === 'fulfilled' && point && this.session?.running) {
      void this.renderRailway(this.session.railway.network.segmentsNear(point, APP_CONFIG.data.renderRadius)).catch(() => {
        this.onStatus?.('地形已恢复，附近轨道将在下一次更新时重绘');
      });
    }
  }

  /** Switch the 3D raster source without rebuilding the Viewer or railway data. */
  /** Cesium 不会自动感知容器 CSS 尺寸变化；分栏切换后需显式重算画布和相机视口。 */
  resize(): void {
    if (this.viewer && !this.viewer.isDestroyed()) this.viewer.resize();
  }

  setMapTiles(tiles: MapTileId): void {
    const changed = tiles !== this.mapTiles;
    this.mapTiles = tiles;
    if (!this.viewer || this.viewer.isDestroyed()) return;
    if (!changed && this.tileLayers.length) return;
    this.applyMapTiles(tiles);
  }

  private applyMapTiles(tiles: MapTileId): void {
    if (this.disposed || !this.viewer || this.viewer.isDestroyed()) return;
    this.mapTiles = tiles;
    this.tileGeneration++;
    this.tileLoadFailed = false;
    this.removeTileLayers();
    if (tiles === 'bing') {
      void this.loadBingImagery(this.tileGeneration);
      return;
    }
    // A previous Bing failure/loading message must not survive an explicit
    // AMap switch, but an unrelated terrain warning should stay visible.
    if (!this.serviceStatus || this.serviceStatus.startsWith('Bing') || this.serviceStatus.startsWith('正在加载 Bing')) {
      this.serviceStatus = '';
      this.onStatus?.('');
    }
    this.addRasterTileLayers(tiles);
  }

  /** Add the base (and optional overlay) raster layers for a non-Bing tile id. */
  private addRasterTileLayers(tiles: Exclude<MapTileId, 'bing'>): void {
    if (!this.viewer || this.viewer.isDestroyed()) return;
    const basemap = BASEMAPS[tiles];
    const addLayer = (urlTemplate: string | undefined, hasAlphaChannel: boolean, credit: string) => {
      if (!urlTemplate) return;
      const provider = this.trackImageryProvider(this.createRasterProvider(basemap, urlTemplate, hasAlphaChannel, credit));
      const layer = new ImageryLayer(provider);
      this.viewer!.imageryLayers.add(layer);
      this.tileLayers.push(layer);
    };
    addLayer(basemap.tileUrlTemplate, false, basemap.attribution);
    if (basemap.overlayTileUrlTemplate) addLayer(basemap.overlayTileUrlTemplate, true, '');
  }

  /** Build an imagery provider for a provider's coordinate system (WGS84 / GCJ-02 / BD-09MC). */
  private createRasterProvider(
    basemap: { coordinateSystem: BasemapCoordinateSystem; minZoom: number; maxZoom: number; subdomains?: string[] },
    urlTemplate: string,
    hasAlphaChannel: boolean,
    credit: string,
  ) {
    const options = {
      urlTemplate,
      subdomains: basemap.subdomains ?? ['1', '2', '3', '4'],
      minimumLevel: basemap.minZoom,
      maximumLevel: basemap.maxZoom,
      hasAlphaChannel,
      credit,
    };
    if (basemap.coordinateSystem === 'gcj02') return createGcj02ImageryProvider(options);
    if (basemap.coordinateSystem === 'bd09') return createBd09ImageryProvider(options);
    return new UrlTemplateImageryProvider({
      url: urlTemplate,
      tilingScheme: new WebMercatorTilingScheme(),
      minimumLevel: basemap.minZoom,
      maximumLevel: basemap.maxZoom,
      tileWidth: 256,
      tileHeight: 256,
      subdomains: basemap.subdomains ?? ['1', '2', '3', '4'],
      hasAlphaChannel,
      credit,
      enablePickFeatures: false,
    });
  }

  /** 统计所有影像瓦片请求，供选省加载页等待右侧地图真正就绪。 */
  private trackImageryProvider<T extends ImageryProvider>(provider: T): T {
    const original = provider.requestImage.bind(provider);
    provider.requestImage = ((...args: Parameters<ImageryProvider['requestImage']>) => {
      const result = original(...args);
      if (!result) return result;
      this.pendingImageryRequests++;
      this.imageryRequestSerial++;
      return result.finally(() => {
        this.pendingImageryRequests = Math.max(0, this.pendingImageryRequests - 1);
      });
    }) as T['requestImage'];
    return provider;
  }

  /**
   * 等选省相机飞行结束，并等待影像瓦片请求全部落定一段时间。
   * 超时返回 false，调用方仍可进入预览，避免慢网络永久卡在加载页。
   */
  async waitForProvinceMap(options?: { timeoutMs?: number; quietMs?: number }): Promise<boolean> {
    if (!this.viewer || this.viewer.isDestroyed()) return false;
    const timeoutMs = options?.timeoutMs ?? 12_000;
    const quietMs = options?.quietMs ?? 600;
    const start = performance.now();
    const cameraDeadline = start + Math.min(timeoutMs, 4_000);
    while (this.provinceCameraMoving && performance.now() < cameraDeadline) {
      await new Promise<void>((resolve) => setTimeout(resolve, 50));
    }
    // 相机停下后给 Cesium 一点时间把最终视野的瓦片请求排入队列；
    // 这里只等影像瓦片，不因地形服务慢/不可用而把选站界面卡到超时。
    await new Promise<void>((resolve) => setTimeout(resolve, 800));
    let quietSince: number | undefined;
    while (performance.now() - start < timeoutMs) {
      if (!this.viewer || this.viewer.isDestroyed()) return false;
      const settled = this.pendingImageryRequests === 0;
      if (settled) {
        quietSince ??= performance.now();
        if (performance.now() - quietSince >= quietMs) return true;
      } else {
        quietSince = undefined;
      }
      await new Promise<void>((resolve) => setTimeout(resolve, 80));
    }
    return false;
  }

  private async loadBingImagery(generation: number): Promise<void> {
    this.serviceStatus = '正在加载 Bing 卫星影像，可先选择车站';
    this.onStatus?.(this.serviceStatus);
    try {
      const provider = this.trackImageryProvider(await withTimeout(createWorldImageryAsync(), 12_000, 'Bing 卫星影像连接超时'));
      if (this.disposed || generation !== this.tileGeneration || !this.viewer || this.viewer.isDestroyed()) return;
      const layer = this.viewer.imageryLayers.addImageryProvider(provider);
      this.tileLayers.push(layer);
      this.serviceStatus = '';
      this.onStatus?.('');
    } catch {
      if (this.disposed || generation !== this.tileGeneration || !this.viewer || this.viewer.isDestroyed()) return;
      this.tileLoadFailed = true;
      this.addRasterTileLayers('amap-satellite');
      this.serviceStatus = 'Bing 卫星影像加载失败，已临时使用高德卫星；可重试地图或更换瓦片';
      this.onStatus?.(this.serviceStatus);
    }
  }

  private removeTileLayers(): void {
    if (!this.viewer || this.viewer.isDestroyed()) {
      this.tileLayers = [];
      return;
    }
    for (const layer of this.tileLayers) {
      if (this.viewer.imageryLayers.contains(layer)) this.viewer.imageryLayers.remove(layer, true);
    }
    this.tileLayers = [];
  }

  attachSession(session: GameSession): void {
    this.session = session;
  }

  /**
   * 把应用内世界时钟应用到 Cesium：太阳、月亮和地球光照都由 clock.currentTime 推导。
   * 时间轴的前进/冻结由 App 的 GameTime 负责，这里只同步当前值。
   */
  setGameTime(timeMs: number): void {
    if (!this.viewer || this.viewer.isDestroyed()) return;
    if (!Number.isFinite(timeMs)) return;
    const date = new Date(timeMs);
    if (Number.isNaN(date.getTime())) return;
    this.viewer.clock.currentTime = JulianDate.fromDate(date);
    this.viewer.scene.requestRender();
  }

  /**
   * 驾驶时按所选时间渲染昼夜；地图选择页关闭光照，保证夜间也能看清瓦片。
   * 只影响显示层，不改变世界时钟或存档。
   */
  setDayNightLighting(enabled: boolean): void {
    this.dayNightLighting = enabled;
    if (!this.viewer || this.viewer.isDestroyed()) return;
    this.viewer.scene.globe.enableLighting = enabled;
    this.viewer.scene.globe.dynamicAtmosphereLighting = enabled;
    this.viewer.scene.requestRender();
  }

  async renderRailway(segments: RailSegment[]): Promise<void> {
    this.clearProvinceRailway();
    await this.railRenderer.render(segments, this.session?.currentPoint());
  }

  // Overview uses the original WGS84 vertices, with no straight-line joins between parts.
  showProvinceRailway(segments: RailSegment[], options?: { rightPaneFraction?: number }): void {
    this.clearProvinceRailway();
    this.scenery.clear();
    this.railRenderer.clear();
    if (!segments.length) return;
    this.provinceColoredLines = segments.some((segment) => Boolean(segment.properties?.cnrailClass));
    this.provinceCameraMoving = true;
    let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
    const provinceColor = Color.fromCssColorString('#d8ff62');
    // cnrail 2.0 区段按线路分类着色、双线略宽；旧版/增强版继续使用统一的荧光绿。
    const provinceStyles = segments.map((segment) => ({
      color: segment.properties?.cnrailClass
        ? Color.fromCssColorString(cnrailLineColor(segment.properties.cnrailClass))
        : provinceColor,
      width: segment.properties?.cnrailClass
        ? cnrailLineDisplayWidth(segment.properties.cnrailClass, segment.properties.cnrailTracks)
        : 2,
    }));
    const segmentPositions: Cartesian3[][] = [];
    const geometryInstances = segments.map((segment, index) => {
      const positions = segment.points.map((point) => {
        west = Math.min(west, point.lon); east = Math.max(east, point.lon);
        south = Math.min(south, point.lat); north = Math.max(north, point.lat);
        return Cartesian3.fromDegrees(point.lon, point.lat);
      });
      segmentPositions.push(positions);
      return new GeometryInstance({
        geometry: new GroundPolylineGeometry({ positions, width: provinceStyles[index].width }),
        attributes: { color: ColorGeometryInstanceAttribute.fromColor(provinceStyles[index].color) },
      });
    });
    // GroundPolylinePrimitive 要等 Cesium 异步构建贴地几何并完成地形分类；
    // 大省（上万条区段）可能让线路晚于车站十几秒甚至更久才出现。
    // 先同步构建一层椭球面折线作为即时预览（关闭地形深度遮挡以免被山体埋住），
    // 贴地几何 ready 后立即移除并恢复地形深度测试。
    const fallbackInstances = segmentPositions.flatMap((positions, index) => positions.length >= 2
      ? [new GeometryInstance({
        geometry: new PolylineGeometry({ positions, width: provinceStyles[index].width }),
        attributes: { color: ColorGeometryInstanceAttribute.fromColor(provinceStyles[index].color) },
      })]
      : []);
    if (fallbackInstances.length > 0) {
      // 一次性批量 Primitive：一条绘制命令，避免上万条折线各带 Material 在缩放时拖垮帧率。
      const fallback = new Primitive({
        geometryInstances: fallbackInstances,
        appearance: new PolylineColorAppearance(),
        asynchronous: false,
      });
      this.viewer.scene.primitives.add(fallback);
      this.provinceRailFallback = fallback;
      this.viewer.scene.globe.depthTestAgainstTerrain = false;
      this.provinceDepthTestDisabled = true;
    }
    this.provinceRailway = this.viewer.scene.groundPrimitives.add(new GroundPolylinePrimitive({
      geometryInstances,
      appearance: new PolylineColorAppearance(),
      allowPicking: false,
      // 先保持 show=true 让 Cesium 完成几何/命令初始化；ready 后再按相机是否移动切换。
    }));
    this.viewer.camera.moveStart.addEventListener(this.onProvinceCameraMoveStart);
    this.viewer.camera.moveEnd.addEventListener(this.onProvinceCameraMoveEnd);
    this.cameraTarget = undefined;
    this.viewer.camera.lookAtTransform(Matrix4.IDENTITY);
    const canvas = this.viewer.scene.canvas;
    const aspect = canvas.clientWidth > 0 && canvas.clientHeight > 0
      ? canvas.clientWidth / canvas.clientHeight
      : window.innerWidth / Math.max(1, window.innerHeight);
    const overview = provinceOverviewRectangle({ west, south, east, north }, aspect, options?.rightPaneFraction ?? 1);
    this.viewer.camera.flyTo({
      destination: Rectangle.fromDegrees(overview.rectangle.west, overview.rectangle.south, overview.rectangle.east, overview.rectangle.north),
      duration: 1.2,
    });
  }

  private clearProvinceRailway(): void {
    this.removeProvinceCameraListeners();
    if (this.provinceRailway && !this.viewer.isDestroyed()) this.viewer.scene.groundPrimitives.remove(this.provinceRailway);
    this.provinceRailway = undefined;
    this.provinceColoredLines = false;
    this.clearProvinceRailFallback();
  }

  /** 相机移动期间用批量折线，避免贴地几何在山地/LOD 变化时拖慢缩放。 */
  private readonly onProvinceCameraMoveStart = (): void => {
    if (!this.provinceRailFallback) return;
    this.provinceCameraMoving = true;
    this.stationLabels?.setCameraMoving(true);
    this.provinceRailFallback.show = true;
    // 贴地几何尚未 ready/编译分类 shader 时不能隐藏，否则 Cesium 可能不会创建可渲染实例。
    if (this.provinceGroundRenderable()) this.provinceRailway!.show = false;
    if (this.viewer && !this.viewer.isDestroyed()) {
      this.viewer.scene.globe.depthTestAgainstTerrain = false;
      this.provinceDepthTestDisabled = true;
    }
  };

  private readonly onProvinceCameraMoveEnd = (): void => {
    this.provinceCameraMoving = false;
    this.stationLabels?.setCameraMoving(false);
    this.syncProvinceRailVisibility();
  };

  /** 静止且贴地几何已就绪时切回贴地线路；否则保留批量折线。 */
  private syncProvinceRailVisibility(): void {
    if (!this.provinceRailFallback) return;
    const groundReady = this.provinceGroundRenderable();
    // cnrail 的分类异色线在部分无地形/批量异色渲染路径下贴地几何不可见；
    // 固定保留椭球面批量折线，保证分类颜色在省域预览可见（贴地几何仍创建）。
    const useGround = groundReady && !this.provinceCameraMoving && !this.provinceColoredLines;
    this.provinceRailFallback.show = !useGround;
    if (this.provinceRailway) {
      // 未 ready 时保持 show=true，让 Cesium 完成 geometry/command 初始化；ready 后再隐藏。
      if (useGround) this.provinceRailway.show = true;
      else if (groundReady) this.provinceRailway.show = false;
    }
    if (this.viewer && !this.viewer.isDestroyed()) {
      this.viewer.scene.globe.depthTestAgainstTerrain = useGround;
      this.provinceDepthTestDisabled = !useGround;
    }
  }

  private provinceGroundRenderable(): boolean {
    const primitive = this.provinceRailway as (GroundPolylinePrimitive & { _sp?: unknown }) | undefined;
    return primitive?.ready === true && !!primitive._sp;
  }

  private removeProvinceCameraListeners(): void {
    if (this.viewer && !this.viewer.isDestroyed()) {
      this.viewer.camera.moveStart.removeEventListener(this.onProvinceCameraMoveStart);
      this.viewer.camera.moveEnd.removeEventListener(this.onProvinceCameraMoveEnd);
    }
    this.provinceCameraMoving = false;
    this.stationLabels?.setCameraMoving(false);
  }

  private clearProvinceRailFallback(): void {
    if (this.viewer && !this.viewer.isDestroyed()) {
      if (this.provinceRailFallback) this.viewer.scene.primitives.remove(this.provinceRailFallback);
      if (this.provinceDepthTestDisabled) this.viewer.scene.globe.depthTestAgainstTerrain = true;
    }
    this.provinceRailFallback = undefined;
    this.provinceDepthTestDisabled = false;
  }

  clearRailway(): void {
    this.clearProvinceRailway();
    this.scenery.clear();
    this.railRenderer.clear();
  }

  /** Overview and map-selection stations; labels de-clutter automatically. */
  showStations(stations: Station[]): void {
    this.stationLabels?.showOverview(stations);
  }

  /** Remove station dots and labels; driving labels are rebuilt from the train. */
  clearStations(): void {
    this.stationLabels?.clear();
  }

  flyTo(point: LonLat, range = 25_000): void {
    this.cameraTarget = undefined;
    this.viewer.camera.lookAtTransform(Matrix4.IDENTITY);
    this.viewer.camera.flyTo({ destination: Cartesian3.fromDegrees(point.lon, point.lat, range), duration: 1.2 });
  }

  setPicking(onLocation?: (point: LonLat) => void, onStation?: (stationKey: string) => void): void {
    this.pickLocation = onLocation;
    this.pickStation = onStation;
  }

  setCameraRange(range: number): void {
    this.cameraRange = Math.max(APP_CONFIG.camera.minRange, Math.min(APP_CONFIG.camera.maxRange, range));
    this.cameraRangeDirty = true;
  }

  private isFixedMode(mode: CameraMode = this.cameraMode): boolean {
    return mode === 'fixed' || mode === 'fixed-front';
  }

  private fixedSide(): FixedCameraSide {
    return this.cameraMode === 'fixed-front' ? 'front' : 'rear';
  }

  setCameraMode(mode: CameraMode): void {
    if (this.isFixedMode(mode) && this.cameraMode !== mode) {
      this.fixedView = defaultFixedCameraView(mode === 'fixed-front' ? 'front' : 'rear');
    }
    this.stopFixedInteraction();
    this.cameraMode = mode;
    this.cameraTarget = undefined;
    this.cabHeading = undefined;
    this.cameraRangeDirty = true;
    this.viewer.camera.lookAtTransform(Matrix4.IDENTITY);
    // 固定视角会为取景放宽视场，切回驾驶室/自由视角时恢复默认镜头。
    if (!this.isFixedMode(mode)) this.applyFov(this.defaultFov);
    if (mode !== 'cab') {
      this.cabRenderer?.hide();
      if (this.viewer.camera.frustum instanceof PerspectiveFrustum) this.viewer.camera.frustum.near = 1;
    }
  }

  destroy(): void {
    this.disposed = true;
    this.serviceGeneration++;
    this.tileGeneration++;
    this.tileLayers = [];
    this.removeBeforeUpdate?.();
    this.removeRenderError?.();
    this.removeTerrainError?.();
    if (this.viewer && !this.viewer.isDestroyed()) {
      this.stationLabels?.clear();
      this.railRenderer?.clear();
      this.scenery?.clear();
      this.cabRenderer?.destroy();
      this.clearProvinceRailway();
    }
    window.removeEventListener('blur', this.stopFixedInteraction);
    this.handler?.destroy();
    if (this.viewer && !this.viewer.isDestroyed()) this.viewer.destroy();
  }

  private setupPicking(): void {
    this.handler = new ScreenSpaceEventHandler(this.viewer.scene.canvas);
    window.addEventListener('blur', this.stopFixedInteraction);
    // Cesium maps a single touch to LEFT_DOWN / MOUSE_MOVE / LEFT_UP, including cancellation.
    this.handler.setInputAction((event: ScreenSpaceEventHandler.PositionedEvent) => {
      this.downPosition = Cartesian2.clone(event.position);
      this.fixedDragging = !this.fixedPinching && this.isFixedMode() && !!this.session?.running;
    }, ScreenSpaceEventType.LEFT_DOWN);
    this.handler.setInputAction(this.stopFixedDrag, ScreenSpaceEventType.LEFT_UP);
    this.handler.setInputAction((event: ScreenSpaceEventHandler.MotionEvent) => {
      if (!this.fixedDragging || this.fixedPinching || !this.isFixedMode() || !this.session?.running) return;
      rotateFixedCamera(this.fixedView, event.endPosition.x - event.startPosition.x, event.endPosition.y - event.startPosition.y);
    }, ScreenSpaceEventType.MOUSE_MOVE);
    this.handler.setInputAction((delta: number) => {
      if (this.isFixedMode() && this.session?.running) zoomFixedCamera(this.fixedView, delta);
    }, ScreenSpaceEventType.WHEEL);
    this.handler.setInputAction(() => {
      // A second finger must stop the one-finger rotate gesture before pinch begins.
      this.fixedDragging = false;
      this.fixedPinching = this.isFixedMode() && !!this.session?.running;
    }, ScreenSpaceEventType.PINCH_START);
    this.handler.setInputAction((event: ScreenSpaceEventHandler.TwoPointMotionEvent) => {
      if (!this.fixedPinching || !this.isFixedMode() || !this.session?.running) return;
      const pinch = event as unknown as FixedPinchMoveEvent;
      const start = pinch.distance?.startPosition.y ?? 0;
      const end = pinch.distance?.endPosition.y ?? 0;
      if (start > 0 && end > 0) zoomFixedCameraByScale(this.fixedView, end / start);
    }, ScreenSpaceEventType.PINCH_MOVE);
    this.handler.setInputAction(() => { this.fixedPinching = false; }, ScreenSpaceEventType.PINCH_END);
    this.handler.setInputAction((event: ScreenSpaceEventHandler.PositionedEvent) => {
      if (!this.downPosition || Cartesian2.distance(this.downPosition, event.position) > 5) return;
      const picked = this.viewer.scene.pick(event.position);
      const stationId = picked?.id?.id as string | undefined;
      if (stationId?.startsWith('station-') && this.pickStation) {
        this.pickStation(stationId.slice(8));
        return;
      }
      if (!this.pickLocation) return;
      const ray = this.viewer.camera.getPickRay(event.position);
      const cartesian = ray ? this.viewer.scene.globe.pick(ray, this.viewer.scene) : undefined;
      if (!cartesian) return;
      const cartographic = Cartographic.fromCartesian(cartesian);
      this.pickLocation({ lon: CesiumMath.toDegrees(cartographic.longitude), lat: CesiumMath.toDegrees(cartographic.latitude) });
    }, ScreenSpaceEventType.LEFT_CLICK);
  }

  private animate = (): void => {
    if (this.disposed || this.viewer.isDestroyed()) return;
    if (this.provinceRailFallback && this.provinceGroundRenderable()) {
      if (this.provinceColoredLines) {
        // 贴地几何就绪后隐藏贴地线，只保留椭球面异色批量折线。
        if (this.provinceRailway?.show) {
          this.provinceRailway.show = false;
          this.viewer.scene.globe.depthTestAgainstTerrain = false;
          this.provinceDepthTestDisabled = true;
        }
        if (!this.provinceRailFallback.show) this.provinceRailFallback.show = true;
      } else if (this.provinceCameraMoving ? this.provinceRailway!.show : (!this.provinceRailway!.show || this.provinceRailFallback.show)) {
        this.syncProvinceRailVisibility();
      }
    }
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.previousTime) / 1000);
    this.previousTime = now;
    let stationCenter: LonLat | undefined;
    if (this.session?.running) {
      const points = this.session.consistPoints();
      stationCenter = points[0];
      if (stationCenter && now - this.sceneryCheckTime >= 250) {
        this.sceneryCheckTime = now;
        const network = this.session.railway.network;
        const preferred = this.session.position?.segmentId;
        if (this.scenery.needsUpdate(stationCenter, preferred, network.segments.size, now)) {
          const segments = network.segmentsNear(stationCenter, APP_CONFIG.scenery.radius + APP_CONFIG.scenery.chunkLength, 120, preferred);
          void this.scenery.update(segments, stationCenter, preferred, network.segments.size);
        }
      }
      const inCab = this.cameraMode === 'cab';
      if (!inCab) this.cabRenderer.hide();
      // 自由视角使用 Cesium 控制器；固定视角用独立拖动/滚轮状态随车重建相机。
      this.viewer.scene.screenSpaceCameraController.enableInputs = this.cameraMode === 'free';
      this.trainRenderer.update(inCab ? [] : points);
      if (points[0]) {
        const point = points[0];
        if (inCab) this.driveFromCab(point.lon, point.lat, point.height, point.heading, dt);
        else if (this.isFixedMode()) this.followFixed(point.lon, point.lat, point.height, point.heading, this.fixedSide());
        else this.follow(point.lon, point.lat, point.height, point.heading, dt);
      }
    } else {
      this.viewer.scene.screenSpaceCameraController.enableInputs = true;
      this.cameraTarget = undefined;
      this.cabHeading = undefined;
      this.trainRenderer.update([]);
      this.cabRenderer.hide();
    }
    // Driving station dots/labels are bounded by APP_CONFIG.stationLabels and
    // rebuilt only after the train has moved far enough.
    this.stationLabels?.update(now, stationCenter, this.session?.stations.stations ?? []);
  };

  private driveFromCab(lon: number, lat: number, height: number, heading: number, dt: number): void {
    const desired = CesiumMath.toRadians(heading);
    if (this.cabHeading === undefined) this.cabHeading = desired;
    else {
      const difference = Math.atan2(Math.sin(desired - this.cabHeading), Math.cos(desired - this.cabHeading));
      this.cabHeading += difference * (1 - Math.exp(-APP_CONFIG.camera.cabHeadingSmoothing * dt));
    }
    // Camera and interior share one smoothed body frame, including grade and the seat's offset.
    const eye = cabCameraPose({ lon, lat, height }, this.cabHeading * 180 / Math.PI, this.session?.train.slope ?? 0);
    const canvas = this.viewer.scene.canvas;
    this.applyFov(cabCameraFov(canvas.clientWidth, canvas.clientHeight));
    if (this.viewer.camera.frustum instanceof PerspectiveFrustum) this.viewer.camera.frustum.near = APP_CONFIG.camera.cabNear;
    if (this.session) this.cabRenderer.update(eye.frame, this.session.train, this.session.elapsed, performance.now());
    this.viewer.camera.lookAtTransform(Matrix4.IDENTITY);
    this.viewer.camera.setView({
      destination: eye.position,
      orientation: { direction: eye.direction, up: eye.up },
    });
  }

  private followFixed(lon: number, lat: number, height: number, heading: number, side: FixedCameraSide): void {
    const canvas = this.viewer.scene.canvas;
    this.applyFov(fixedCameraFov(canvas.clientWidth, canvas.clientHeight));
    const pose = fixedCameraPose({ lon, lat, height }, heading, this.fixedView, side);
    this.viewer.camera.lookAtTransform(Matrix4.IDENTITY);
    this.viewer.camera.setView({
      destination: Cartesian3.fromDegrees(pose.lon, pose.lat, pose.altitude),
      orientation: { heading: CesiumMath.toRadians(pose.heading), pitch: pose.pitch, roll: 0 },
    });
  }

  private applyFov(fov: number): void {
    if (!this.viewer || this.viewer.isDestroyed()) return;
    const frustum = this.viewer.camera.frustum;
    if (!(frustum instanceof PerspectiveFrustum)) return;
    const perspective = frustum as PerspectiveFrustum;
    if (perspective.fov === undefined || Math.abs(perspective.fov - fov) > 1e-7) perspective.fov = fov;
  }

  private follow(lon: number, lat: number, height: number, heading: number, dt: number): void {
    const target = Cartesian3.fromDegrees(lon, lat, height + 5);
    const firstFrame = !this.cameraTarget;
    if (!this.cameraTarget) this.cameraTarget = target;
    else Cartesian3.lerp(this.cameraTarget, target, 1 - Math.exp(-APP_CONFIG.camera.smoothing * dt), this.cameraTarget);
    const currentRange = Cartesian3.distance(this.viewer.camera.positionWC, this.cameraTarget);
    const useCurrentRange = !this.cameraRangeDirty && Number.isFinite(currentRange) && currentRange < 100_000;
    const range = Math.max(APP_CONFIG.camera.minRange, Math.min(APP_CONFIG.camera.maxRange, useCurrentRange ? currentRange : this.cameraRange));
    this.viewer.camera.lookAt(this.cameraTarget, new HeadingPitchRange(firstFrame ? CesiumMath.toRadians(heading) : this.viewer.camera.heading, firstFrame ? APP_CONFIG.camera.pitch : Math.min(-0.08, this.viewer.camera.pitch), range));
    this.cameraRangeDirty = false;
    const cameraHeight = this.viewer.scene.globe.getHeight(this.viewer.camera.positionCartographic);
    if (cameraHeight !== undefined && this.viewer.camera.positionCartographic.height < cameraHeight + 8) {
      const correctedWorldPosition = Cartesian3.fromRadians(this.viewer.camera.positionCartographic.longitude, this.viewer.camera.positionCartographic.latitude, cameraHeight + 8);
      this.viewer.camera.position = this.viewer.camera.worldToCameraCoordinatesPoint(correctedWorldPosition);
    }
  }
}
