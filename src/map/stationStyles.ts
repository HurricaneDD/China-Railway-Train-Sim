import type { Station } from '../types';

/**
 * cnrail 中国铁路地图的车站/设施图例样式。
 *
 * 颜色、是否粗体取自 cnrail 地图样式（wtrans2-general-default-zhcn）的
 * `station-pax-01-LT` / `station-pax-245-LT` 图层；图标取自同一站点图例/
 * sprite 的 2× PNG。颜色只影响地图显示，不参与数据、拓扑或存档。
 */
export interface StationVisualStyle {
  /** media/station-icons/ 下的 PNG 文件名（不含扩展名）。 */
  icon: string;
  /** 标签文字颜色。 */
  color: string;
  /** 是否使用粗体（cnrail 的主要/枢纽/编组站/重要货运站）。 */
  bold: boolean;
  /** 图标显示边长（CSS 像素）。 */
  iconSize: number;
  /** 标签防重叠优先级，越小越优先。 */
  priority: number;
  /** 低级别灰色小型站：仅缩放到市级（相机高度低于阈值）后显示。 */
  detailOnly?: boolean;
}

const STYLES: Record<string, StationVisualStyle> = {
  station0: { icon: 'station0', color: '#001027', bold: true, iconSize: 20, priority: 0 },
  station1: { icon: 'station1', color: '#0066FF', bold: true, iconSize: 18, priority: 1 },
  station2: { icon: 'station2', color: '#0066FF', bold: false, iconSize: 16, priority: 3 },
  station4: { icon: 'station4', color: '#0066FF', bold: false, iconSize: 16, priority: 5 },
  station5: { icon: 'station5', color: '#515151', bold: false, iconSize: 14, priority: 7, detailOnly: true },
  stationf1: { icon: 'stationf1', color: '#737373', bold: true, iconSize: 18, priority: 2 },
  stationf2: { icon: 'stationf2', color: '#737373', bold: false, iconSize: 16, priority: 6 },
  stationf5: { icon: 'stationf5', color: '#737373', bold: false, iconSize: 14, priority: 8, detailOnly: true },
  marshaling_yard1: { icon: 'marshaling_yard1', color: '#644700', bold: true, iconSize: 20, priority: 1 },
  marshaling_yard2: { icon: 'marshaling_yard2', color: '#644700', bold: false, iconSize: 18, priority: 4 },
  signal_station: { icon: 'signal_station', color: '#515151', bold: false, iconSize: 16, priority: 8 },
  facility: { icon: 'railway_facility', color: '#333333', bold: false, iconSize: 16, priority: 9 },
  depot: { icon: 'railway_depot', color: '#333333', bold: false, iconSize: 16, priority: 9 },
  coach_yard: { icon: 'railway_coach_yard', color: '#333333', bold: false, iconSize: 16, priority: 9 },
  unknown: { icon: 'station5', color: '#515151', bold: false, iconSize: 14, priority: 9, detailOnly: true },
};

const SITE_ICON_CATEGORIES: Record<string, string> = {
  railway_facility: 'facility',
  railway_depot: 'depot',
  railway_coach_yard: 'coach_yard',
};

/** 旧版正式/OSM 增强数据没有 cnrail 分类；按“小型客运站”显示。 */
export const LEGACY_STATION_STYLE = STYLES.station4;

/**
 * 解析站点的图例样式：优先 category，其次 cnrail siteIcon；旧数据回落到
 * 小型客运站样式。未知分类也回落到中性站点样式，不把数据类别写回 Station。
 */
export function stationVisualStyle(
  station: Pick<Station, 'category' | 'siteIcon'>,
): StationVisualStyle {
  const category = station.category ?? (station.siteIcon ? SITE_ICON_CATEGORIES[station.siteIcon] : undefined);
  return (category && STYLES[category]) || LEGACY_STATION_STYLE;
}
