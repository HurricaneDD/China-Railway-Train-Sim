/**
 * 省份预览相机的取景矩形计算。
 *
 * 桌面端“选择出发位置”页面是左 40% 面板 + 右 60% 地图的分栏。
 * Cesium 的 `camera.flyTo({ destination: Rectangle })` 总是把矩形放在整个画布中央，
 * 因此这里把取景矩形向左扩展，使省份中心落在右 60% 区域的中央（画布 70% 处），
 * 同时把矩形宽高比调整到与画布一致，避免竖向适配时水平位置再次偏移。
 *
 * 这是纯几何函数，不依赖 Cesium DOM，便于单元测试。
 */

export interface LonLatBounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface ProvinceOverview {
  rectangle: LonLatBounds;
  /** 省份中心在画布上的水平位置比例（0–1）。 */
  centerFractionX: number;
  /** 省份中心在画布上的垂直位置比例（0–1）。 */
  centerFractionY: number;
}

/** 每纬度约 111.32 km；用于把经纬度包围盒换算成局部米制宽高。 */
const METERS_PER_DEGREE_LAT = 111_319.49;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * 计算省份预览的 Cesium 取景矩形。
 *
 * @param bounds 省份线路的原始经纬度包围盒（度）。
 * @param viewportAspect 画布宽高比（width / height）。
 * @param rightPaneFraction 地图实际占用的画布宽度比例；桌面分栏为 0.6，整屏为 1。
 * @param paddingDegrees 省份边缘留白（度），沿用原有 0.1°。
 */
export function provinceOverviewRectangle(
  bounds: LonLatBounds,
  viewportAspect: number,
  rightPaneFraction = 1,
  paddingDegrees = 0.1,
): ProvinceOverview {
  const west = bounds.west - paddingDegrees;
  const east = bounds.east + paddingDegrees;
  const south = bounds.south - paddingDegrees;
  const north = bounds.north + paddingDegrees;

  if (!Number.isFinite(viewportAspect) || viewportAspect <= 0) viewportAspect = 1;
  if (!Number.isFinite(rightPaneFraction) || rightPaneFraction >= 0.999) {
    return {
      rectangle: { west, south, east, north },
      centerFractionX: 0.5,
      centerFractionY: 0.5,
    };
  }

  const pane = clamp(rightPaneFraction, 0.3, 1);
  // Cesium 的 Rectangle 取景会在四周额外留约 5% 边距（每侧 2.5%）。
  // 下面的比例先换算到“取景矩形内部”，再反推屏幕位置，避免省份中心从 70% 偏到 69%。
  const screenPadding = 0.05;
  const usable = 1 - screenPadding;
  const centerFractionX = 1 - pane / 2;
  const rectCenterFractionX = (centerFractionX - screenPadding / 2) / usable;
  // 地图区域内再留 2.5% 边距，避免省界紧贴右侧 60% 的边缘。
  const contentFraction = Math.max(0.25, (pane - screenPadding) / usable);
  const centerLon = (west + east) / 2;
  const centerLat = (south + north) / 2;
  const latRadians = (centerLat * Math.PI) / 180;
  const metersPerDegreeLon = Math.max(1, METERS_PER_DEGREE_LAT * Math.cos(latRadians));
  const provinceWidth = Math.max(1, (east - west) * metersPerDegreeLon);
  const provinceHeight = Math.max(1, (north - south) * METERS_PER_DEGREE_LAT);
  // 同时满足：省份宽度不超过目标区域，且矩形宽高比与画布一致。
  const expandedWidth = Math.max(provinceWidth / contentFraction, provinceHeight * viewportAspect);
  const expandedHeight = expandedWidth / viewportAspect;
  const expandedWest = centerLon - (rectCenterFractionX * expandedWidth) / metersPerDegreeLon;
  const expandedSouth = centerLat - expandedHeight / 2 / METERS_PER_DEGREE_LAT;

  return {
    rectangle: {
      west: expandedWest,
      east: expandedWest + expandedWidth / metersPerDegreeLon,
      south: expandedSouth,
      north: expandedSouth + expandedHeight / METERS_PER_DEGREE_LAT,
    },
    centerFractionX,
    centerFractionY: 0.5,
  };
}
