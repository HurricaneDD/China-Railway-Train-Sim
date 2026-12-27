/**
 * cnrail 2.0 线路分类（“2.0 仅车站设施”与“2.0 (cnrail)”共用）的展示定义。
 *
 * 分类 ID 与 data/cnrail/geojson 中每条线路要素的 `cnrail_class` 字段、
 * data/cnrail/lines.json 的派生类别保持一致。颜色采用 cnrail 地图图例的
 * 主色，并把 cnrail 图例中合并的“快速铁路、城际铁路”拆成两类。
 */
export const CNRAIL_LINE_CLASSES = [
  {
    id: 'hsr',
    name: '高速铁路',
    color: '#ff3300',
    description: '高速铁路（设计速度通常大于 250 km/h）',
    width: 2.6,
  },
  {
    id: 'fast',
    name: '快速铁路',
    color: '#ff9900',
    description: '快速铁路（运行速度不低于 160 km/h 或客运专线）',
    width: 2.3,
  },
  {
    id: 'intercity',
    name: '城际铁路',
    color: '#ffcc00',
    description: '名称含“城际”的城际铁路',
    width: 2.3,
  },
  {
    id: 'passenger',
    name: '普通铁路（客运）',
    color: '#33a02c',
    description: '普通铁路，通常同时办理客运和货运',
    width: 2,
  },
  {
    id: 'freight',
    name: '普通铁路（货运）',
    color: '#86b300',
    description: '以货运为主的普通铁路',
    width: 2,
  },
  {
    id: 'other',
    name: '其他（专用线、联络线）',
    color: '#6464b5',
    description: '专用线、联络线、直通线及其他铁路设施线路',
    width: 1.8,
  },
] as const;

export type CnrailLineClass = (typeof CNRAIL_LINE_CLASSES)[number]['id'];

const CNRAIL_LINE_CLASS_IDS = new Set<string>(CNRAIL_LINE_CLASSES.map((item) => item.id));

export function isCnrailLineClass(value: unknown): value is CnrailLineClass {
  return typeof value === 'string' && CNRAIL_LINE_CLASS_IDS.has(value);
}

export function cnrailLineClassInfo(id: unknown) {
  return CNRAIL_LINE_CLASSES.find((item) => item.id === id);
}

export function cnrailLineClassName(id: unknown): string {
  return cnrailLineClassInfo(id)?.name ?? '其他（专用线、联络线）';
}

export function cnrailLineColor(id: unknown): string {
  return cnrailLineClassInfo(id)?.color ?? CNRAIL_LINE_CLASSES[CNRAIL_LINE_CLASSES.length - 1].color;
}

export function cnrailLineWidth(id: unknown, fallback = 2): number {
  return cnrailLineClassInfo(id)?.width ?? fallback;
}

/** 双线比单线略宽；未知线数时保持线路类别的基础宽度。 */
export function cnrailLineDisplayWidth(id: unknown, tracks: unknown, fallback = 2): number {
  const width = cnrailLineWidth(id, fallback);
  if (tracks === 2) return width + 0.5;
  if (tracks === 1) return Math.max(1.2, width - 0.3);
  return width;
}
