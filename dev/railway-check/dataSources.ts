import { isCnrailDataSource, RAILWAY_DATA_SOURCE_OPTIONS, type RailwayDataSource } from '../../src/config';
import type { StationDatasetSource } from '../../src/data/stations';

/**
 * 检查页默认检查完整的 cnrail 增量线路数据。主应用的默认值仍是旧版，因此这里不能
 * 复用它的 DEFAULT_SETTINGS；否则检查页默认会退回旧版。
 */
export const DEFAULT_INSPECTOR_DATA_SOURCE: RailwayDataSource = 'cnrailFull';

const INSPECTOR_SOURCE_ORDER: RailwayDataSource[] = ['cnrailFull', 'cnrail', 'enriched', 'formal'];
const INSPECTOR_SOURCE_NAMES: Partial<Record<RailwayDataSource, string>> = {
  formal: '旧版（正式分省）',
};
const INSPECTOR_SOURCE_DESCRIPTIONS: Record<RailwayDataSource, string> = {
  cnrailFull: '2.0 (cnrail)：增量补齐 cnrail 缺失线路的完整线路，使用 cnrail 车站/设施资料；默认检查版本。',
  cnrail: '2.0 仅车站设施：原分省 OSM 线路几何、cnrail 线路分类与 cnrail 车站/设施资料。',
  enriched: 'OSM 标签增强线路（优先 FlatGeobuf），车站仍使用 12306 资料。',
  formal: '旧版正式分省 GeoJSON，车站使用 12306 资料。',
};

export const INSPECTOR_DATA_SOURCE_OPTIONS = INSPECTOR_SOURCE_ORDER.map(id => {
  const option = RAILWAY_DATA_SOURCE_OPTIONS.find(item => item.id === id);
  return {
    id,
    name: INSPECTOR_SOURCE_NAMES[id] ?? option?.name ?? id,
    description: INSPECTOR_SOURCE_DESCRIPTIONS[id],
  };
});

export function inspectorDataSourceLabel(source: RailwayDataSource): string {
  return INSPECTOR_DATA_SOURCE_OPTIONS.find(option => option.id === source)?.name ?? source;
}

/** 与主应用一致：两种 cnrail 2.0 数据类型都使用 cnrail 车站/设施数据集。 */
export function stationDatasetForRailwaySource(source: RailwayDataSource): StationDatasetSource {
  return isCnrailDataSource(source) ? 'cnrail' : 'formal';
}
