import { APP_CONFIG, type RailwayDataSource } from '../config';
import { isCnrailLineClass } from './cnrailLines';
import { deserializeFgb } from './flatgeobufLoader';
import type { LonLat, ProvinceInfo, RailNode, RailProperties, RailSegment, SnapResult } from '../types';
import { bearing, distance, nearestOnSegment, pointAt } from '../utils/geo';
import { fetchBinary, fetchJson, type FetchProgress, type FetchProgressHandler } from '../utils/assets';

export interface RailBoundary {
  offset: number;
  nodeId: string;
}

export interface RailExit {
  key: string;
  segmentId: string;
  offset: number;
  /** Outgoing direction along the original coordinate array. */
  direction: 1 | -1;
}

export interface RailConnection extends RailExit {
  angle: number;
  gap: number;
  valid: boolean;
  reason: string;
  confidence: 'derived' | 'uncertain';
}

interface ProvinceIndex {
  type: 'province_index';
  provinces: ProvinceInfo[];
}

interface RawFeature {
  properties: Record<string, unknown>;
  geometry: { type: string; coordinates: [number, number][][] };
}

interface RawProvince {
  type: 'FeatureCollection';
  features: RawFeature[];
}

/** Injectable so the development inspector can resolve nested-page data paths in dev and build. */
export type JsonFetcher = <T>(path: string, onProgress?: FetchProgressHandler) => Promise<T>;

/** FlatGeobuf 等二进制数据取数；注入以便测试与嵌套页面复用。 */
export type BinaryFetcher = (path: string, onProgress?: FetchProgressHandler) => Promise<ArrayBuffer>;

/** 增强数据的 OSM 标签为字符串；正式数据无该键，返回 undefined。 */
function optionalTag(raw: Record<string, unknown>, key: string): string | undefined {
  const value = raw[key];
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

export interface ProvinceLoadProgress {
  phase: 'download' | 'parse' | 'done';
  /** Progress within the current phase, 0..1. */
  ratio: number;
  loadedBytes?: number;
  totalBytes?: number | null;
  featuresDone?: number;
  featuresTotal?: number;
}

export type ProvinceLoadProgressHandler = (progress: ProvinceLoadProgress) => void;

// Alias lookups keep existing V1 save IDs valid without rendering duplicate geometry.
class SegmentMap extends Map<string, RailSegment> {
  private aliases = new Map<string, string>();

  alias(id: string, canonicalId: string): void {
    this.aliases.set(id, canonicalId);
  }

  override get(id: string): RailSegment | undefined {
    return super.get(this.aliases.get(id) ?? id);
  }

  override has(id: string): boolean {
    return super.has(this.aliases.get(id) ?? id);
  }
}

const cellKey = (point: LonLat, size: number = APP_CONFIG.data.spatialCellSize) => `${Math.floor(point.lon / size)},${Math.floor(point.lat / size)}`;
/** ~5.5 m cells for interior-vertex attachment lookups; the tolerance is 2 m. */
const ATTACHMENT_CELL_SIZE = 0.00005;
const exitKey = (segmentId: string, direction: 1 | -1, offset: number) => `${segmentId}@${direction}@${offset.toFixed(6)}`;

export class RailNetwork {
  readonly segments = new SegmentMap();
  readonly nodes = new Map<string, RailNode>();
  readonly loadedProvinces = new Set<string>();
  private segmentGrid = new Map<string, Set<string>>();
  private nodeGrid = new Map<string, Set<string>>();
  private featureParts = new Map<string, string[]>();
  private nodeSequence = 0;
  /** Per-segment lazy boundary cache; never rebuilt for the whole loaded network. */
  private boundaries = new Map<string, RailBoundary[]>();
  /** Per-node lazy exit cache; filled only for nodes the train actually asks about. */
  private nodeExits = new Map<string, RailExit[]>();
  /** Fine node grid for matching interior vertices without rebuilding a global hash. */
  private attachmentNodes = new Map<string, RailNode[]>();
  /** Load order keeps exit ordering stable after lazy construction. */
  private segmentOrder = new Map<string, number>();
  private segmentSequence = 0;

  constructor(
    private readonly loadJson: JsonFetcher = fetchJson,
    private readonly loadBinary: BinaryFetcher = fetchBinary,
    private readonly source: RailwayDataSource = 'formal',
  ) {}

  async loadProvince(province: ProvinceInfo, onProgress?: ProvinceLoadProgressHandler): Promise<{ segments: number; nodes: number }> {
    if (this.loadedProvinces.has(province.adcode)) {
      onProgress?.({ phase: 'done', ratio: 1 });
      return { segments: this.segments.size, nodes: this.nodes.size };
    }
    const downloadProgress = onProgress ? (progress: FetchProgress) => {
      const totalBytes = progress.totalBytes ?? province.size_bytes;
      onProgress({
        phase: 'download',
        ratio: progress.totalBytes ? progress.ratio : Math.min(1, progress.loadedBytes / Math.max(1, province.size_bytes)),
        loadedBytes: progress.loadedBytes,
        totalBytes,
      });
    } : undefined;
    // 新版：增强 FGB → 增强/正式 GeoJSON；旧版：仅正式 GeoJSON。任一级失败自动降级。
    const candidates: Array<{ path: string; binary: boolean }> = [];
    const fileName = province.file.split('/').pop() ?? province.file;
    if (this.source === 'enriched') {
      candidates.push({ path: `enriched/fgb/${fileName.replace(/\.geojson$/, '.fgb')}`, binary: true });
    }
    candidates.push({ path: province.file, binary: province.file.endsWith('.fgb') });
    if (province.fallbackFile) candidates.push({ path: province.fallbackFile, binary: false });
    const attempts: Array<{ path: string; binary: boolean }> = [];
    for (const candidate of candidates) {
      if (!attempts.some((attempt) => attempt.path === candidate.path)) attempts.push(candidate);
    }
    let data: RawProvince | undefined;
    let lastError: unknown;
    for (const attempt of attempts) {
      try {
        if (attempt.binary) {
          const buffer = await this.loadBinary(attempt.path, downloadProgress);
          onProgress?.({ phase: 'parse', ratio: 0 });
          data = await deserializeFgb(buffer);
          onProgress?.({ phase: 'parse', ratio: 1, featuresDone: data.features.length, featuresTotal: data.features.length });
        } else {
          data = await this.loadJson<RawProvince>(attempt.path, downloadProgress);
        }
        break;
      } catch (error) {
        lastError = error;
      }
    }
    if (!data) throw lastError instanceof Error ? lastError : new Error(`${province.province}线路数据加载失败`);
    if (data.type !== 'FeatureCollection' || !Array.isArray(data.features)) throw new Error(`${province.province}线路数据格式不正确`);
    const featureTotal = data.features.length;
    onProgress?.({ phase: 'parse', ratio: 0, featuresDone: 0, featuresTotal: featureTotal });
    for (let featureIndex = 0; featureIndex < featureTotal; featureIndex++) {
      const feature = data.features[featureIndex];
      const properties = this.readProperties(feature.properties, province.province);
      if (!properties || feature.geometry?.type !== 'MultiLineString') continue;
      const dedupeKey = `${properties.osmId}:${properties.layer}`;
      let parts = this.featureParts.get(dedupeKey);
      if (!parts) {
        parts = [];
        this.featureParts.set(dedupeKey, parts);
      }
      const coordinates = feature.geometry.coordinates;
      for (let partIndex = 0; partIndex < coordinates.length; partIndex++) {
        const rawPoints = coordinates[partIndex];
        const points = rawPoints.filter((point) => point.length >= 2 && Number.isFinite(point[0]) && Number.isFinite(point[1])).map(([lon, lat]) => ({ lon, lat }));
        if (points.length < 2) continue;
        const id = `${province.adcode}:${featureIndex}:${partIndex}`;
        const existingId = parts.find((candidateId) => {
          const candidate = this.segments.get(candidateId)!;
          return candidate.points.length === points.length && candidate.points.every((point, index) => point.lon === points[index].lon && point.lat === points[index].lat);
        });
        if (existingId) {
          this.segments.alias(id, existingId);
          continue;
        }
        const cumulative = [0];
        for (let i = 1; i < points.length; i++) cumulative.push(cumulative[i - 1] + distance(points[i - 1], points[i]));
        if (cumulative[cumulative.length - 1] < 0.1) continue;
        const segment: RailSegment = { id, properties, points, cumulative, length: cumulative[cumulative.length - 1], startNode: '', endNode: '' };
        segment.startNode = this.connectNode(points[0], properties, id);
        segment.endNode = this.connectNode(points[points.length - 1], properties, id);
        this.segments.set(id, segment);
        this.segmentOrder.set(id, this.segmentSequence++);
        this.indexSegment(segment);
        parts.push(id);
      }
      if (onProgress && (featureIndex % 500 === 0 || featureIndex === featureTotal - 1)) {
        onProgress({ phase: 'parse', ratio: (featureIndex + 1) / featureTotal, featuresDone: featureIndex + 1, featuresTotal: featureTotal });
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
    onProgress?.({ phase: 'done', ratio: 1, featuresDone: featureTotal, featuresTotal: featureTotal });
    this.loadedProvinces.add(province.adcode);
    // New endpoints or interior shared vertices can change old topology. Invalidate the
    // lazy caches instead of rebuilding every loaded province on the next movement tick.
    this.boundaries.clear();
    this.nodeExits.clear();
    return { segments: this.segments.size, nodes: this.nodes.size };
  }

  /** Next existing endpoint/shared-vertex boundary, without splitting or moving source geometry. */
  nextBoundary(segmentId: string, offset: number, coordinateDirection: number): RailBoundary | undefined {
    const segment = this.segments.get(segmentId);
    if (!segment) return;
    const attachments = this.boundariesFor(segment);
    if (coordinateDirection > 0) return attachments.find(boundary => boundary.offset > offset + 0.000001) ?? attachments[attachments.length - 1];
    for (let index = attachments.length - 1; index >= 0; index--) {
      if (attachments[index].offset < offset - 0.000001) return attachments[index];
    }
    return attachments[0];
  }

  /** Read-only snapshot for offline diagnostics; boundaries remain owned by the network. */
  boundariesOf(segmentId: string): RailBoundary[] {
    const segment = this.segments.get(segmentId);
    return segment ? this.boundariesFor(segment).map(boundary => ({ ...boundary })) : [];
  }

  /** Oriented exits at a shared vertex, excluding only the direction just travelled from. */
  exitsAt(segmentId: string, boundary: RailBoundary, coordinateDirection: number): RailExit[] {
    const segment = this.segments.get(segmentId);
    if (!segment) return [];
    return this.exitsFor(boundary.nodeId).filter(exit => !(exit.segmentId === segment.id &&
      Math.abs(exit.offset - boundary.offset) < 0.000001 && exit.direction === -Math.sign(coordinateDirection)));
  }

  /** Derived geometry only: positive angle turns right, negative turns left. */
  connectionsAt(segmentId: string, boundary: RailBoundary, coordinateDirection: number): RailConnection[] {
    const incoming = this.segments.get(segmentId);
    if (!incoming) return [];
    const at = pointAt(incoming, boundary.offset);
    const before = pointAt(incoming, boundary.offset - Math.sign(coordinateDirection) * 10);
    const incomingLength = distance(before, at);
    return this.exitsAt(segmentId, boundary, coordinateDirection).map(exit => {
      const next = this.segments.get(exit.segmentId)!;
      const start = pointAt(next, exit.offset);
      const after = pointAt(next, exit.offset + exit.direction * 10);
      const gap = distance(at, start);
      const outgoingLength = distance(start, after);
      const angle = ((bearing(start, after) - bearing(before, at) + 540) % 360) - 180;
      const interior = (boundary.offset > 0.000001 && boundary.offset < incoming.length - 0.000001) ||
        (exit.offset > 0.000001 && exit.offset < next.length - 0.000001);
      // A nearby endpoint is not proof of an attachment to an existing interior vertex.
      const interiorGapUncertain = incoming.id !== exit.segmentId && interior && gap > APP_CONFIG.simulation.junctionInteriorMaxGap;
      const a = incoming.properties, b = next.properties;
      const attributeConflict = a.layer !== b.layer || a.bridge !== b.bridge || a.tunnel !== b.tunnel;
      const bridgeTunnelChange = a.bridge !== b.bridge || a.tunnel !== b.tunnel;
      // Exact OSM shared vertices are evidence of a common node. Bridge/tunnel/layer tags describe
      // the way, not a second connection test, so a ground-to-bridge or layer change at the same
      // coordinate must not cut the main line. Keep the looser tolerance rules for non-exact gaps.
      const exactSharedVertex = gap < APP_CONFIG.simulation.junctionExactMaxGap;
      const exactAttributeTransition = exactSharedVertex && Math.abs(angle) <= APP_CONFIG.simulation.junctionTransitionMaxTurnDegrees;
      const plausibleTransition = !exactSharedVertex && gap <= APP_CONFIG.simulation.junctionTransitionMaxGap &&
        Math.abs(angle) <= APP_CONFIG.simulation.junctionTransitionMaxTurnDegrees &&
        !(a.bridge && b.tunnel) && !(a.tunnel && b.bridge) && Math.abs(a.layer - b.layer) <= 1 &&
        bridgeTunnelChange;
      let reason = exactSharedVertex ? '原始坐标重合，方向连续性推定' : '距离容差内的派生连接';
      if (incomingLength < 0.1 || outgoingLength < 0.1) reason = '切线长度不足';
      else if (gap > APP_CONFIG.simulation.junctionTransitionMaxGap) reason = '端点存在间隙，无法确认物理连接';
      else if (interiorGapUncertain) reason = '内部顶点与外部端点未重合，连接未确认';
      else if (Math.abs(angle) >= APP_CONFIG.simulation.junctionMaxTurnDegrees) reason = '接近掉头，须停车换向';
      else if (attributeConflict && exactAttributeTransition) {
        reason = bridgeTunnelChange ? '共享端点的桥隧过渡，按几何连续性推定' : '共享端点的层级变化，按几何连续性推定';
      } else if (attributeConflict && !plausibleTransition) reason = '层级或桥隧属性冲突，连接未确认';
      else if (attributeConflict) reason = '重合且走向连续的桥隧过渡，仍需核验';
      const valid = incomingLength >= 0.1 && outgoingLength >= 0.1 && gap <= APP_CONFIG.simulation.junctionTransitionMaxGap && !interiorGapUncertain &&
        Math.abs(angle) < APP_CONFIG.simulation.junctionMaxTurnDegrees && (!attributeConflict || exactAttributeTransition || plausibleTransition);
      return { ...exit, angle, gap, valid, reason, confidence: attributeConflict || gap >= APP_CONFIG.simulation.junctionExactMaxGap ? 'uncertain' as const : 'derived' as const };
    }).sort((a, b) => a.angle - b.angle || a.key.localeCompare(b.key));
  }

  drivableExits(segmentId: string, boundary: RailBoundary, direction: number): RailConnection[] {
    return this.connectionsAt(segmentId, boundary, direction).filter(connection => connection.valid);
  }

  previewPath(first: RailConnection): { points: LonLat[]; length: number; stopReason: string; names: string[]; uncertain: boolean } {
    const points: LonLat[] = [];
    const names = new Set<string>();
    const visited = new Set<string>();
    let exit: RailExit = first, length = 0, uncertain = first.confidence === 'uncertain';
    let stopReason = '节点数量上限';
    for (let i = 0; i < APP_CONFIG.simulation.junctionPathMaxBoundaries; i++) {
      if (visited.has(exit.key)) { stopReason = '检测到环路'; break; }
      visited.add(exit.key);
      const segment = this.segments.get(exit.segmentId);
      if (!segment) { stopReason = '区段数据缺失'; break; }
      if (segment.properties.name !== '未命名铁路') names.add(segment.properties.name);
      const boundary = this.nextBoundary(segment.id, exit.offset, exit.direction);
      if (!boundary) { stopReason = '线路数据边界'; break; }
      const available = Math.abs(boundary.offset - exit.offset);
      const step = Math.min(available, APP_CONFIG.simulation.junctionPathPreviewMeters - length);
      const end = exit.offset + exit.direction * step;
      if (!points.length) points.push(pointAt(segment, exit.offset));
      const vertices = segment.cumulative.map((offset, index) => ({ offset, point: segment.points[index] }))
        .filter(item => exit.direction > 0 ? item.offset > exit.offset && item.offset < end : item.offset < exit.offset && item.offset > end);
      if (exit.direction < 0) vertices.reverse();
      points.push(...vertices.map(item => item.point), pointAt(segment, end));
      length += step;
      if (step < available || length >= APP_CONFIG.simulation.junctionPathPreviewMeters) { stopReason = '预览距离上限'; break; }
      const exits = this.drivableExits(segment.id, boundary, exit.direction);
      if (exits.length !== 1) { stopReason = exits.length ? '下一处分岔' : '线路中断或数据边界'; break; }
      uncertain ||= exits[0].confidence === 'uncertain';
      exit = exits[0];
    }
    return { points, length, stopReason, names: [...names], uncertain };
  }

  /** Boundaries for one original segment, computed once per load generation. */
  private boundariesFor(segment: RailSegment): RailBoundary[] {
    const cached = this.boundaries.get(segment.id);
    if (cached) return cached;
    const attachments: RailBoundary[] = [];
    segment.points.forEach((point, index) => {
      let nodeId: string | undefined;
      if (index === 0) nodeId = segment.startNode;
      else if (index === segment.points.length - 1) nodeId = segment.endNode;
      else nodeId = this.attachmentNodeNear(point)?.id;
      if (!nodeId) return;
      const offset = segment.cumulative[index];
      if (attachments.some(boundary => Math.abs(boundary.offset - offset) < 0.000001)) return;
      attachments.push({ offset, nodeId });
    });
    this.boundaries.set(segment.id, attachments);
    return attachments;
  }

  /** Exits at one shared vertex, discovered from the local segment grid instead of a global pass. */
  private exitsFor(nodeId: string): RailExit[] {
    const cached = this.nodeExits.get(nodeId);
    if (cached) return cached;
    const exits: RailExit[] = [];
    const node = this.nodes.get(nodeId);
    if (!node) {
      this.nodeExits.set(nodeId, exits);
      return exits;
    }
    // Endpoints merged into this node are always candidates. Interior vertices of other
    // segments are found from the local segment grid, so no whole-network build is needed.
    const candidates = new Set(node.segmentIds);
    const size = APP_CONFIG.data.spatialCellSize;
    const tolerance = APP_CONFIG.data.endpointTolerance;
    const latitudeSpan = tolerance / 110_000;
    const outerLatitude = Math.min(89, Math.abs(node.lat) + latitudeSpan);
    const longitudeSpan = tolerance / (110_000 * Math.cos(outerLatitude * Math.PI / 180));
    for (let x = Math.floor((node.lon - longitudeSpan) / size); x <= Math.floor((node.lon + longitudeSpan) / size); x++) {
      for (let y = Math.floor((node.lat - latitudeSpan) / size); y <= Math.floor((node.lat + latitudeSpan) / size); y++) {
        this.segmentGrid.get(`${x},${y}`)?.forEach(id => candidates.add(id));
      }
    }
    const orderOf = (id: string) => this.segmentOrder.get(id) ?? Number.MAX_SAFE_INTEGER;
    const ordered = [...candidates]
      .filter(id => this.segments.has(id))
      .sort((a, b) => orderOf(a) - orderOf(b));
    for (const id of ordered) {
      const segment = this.segments.get(id)!;
      // Cheap prefilter: no vertex can touch the node if the polyline itself is farther away.
      const nearest = nearestOnSegment(segment, node);
      if (!nearest || nearest.distance > tolerance) continue;
      for (const boundary of this.boundariesFor(segment)) {
        if (boundary.nodeId !== nodeId) continue;
        if (boundary.offset > 0.000001) exits.push({
          key: exitKey(segment.id, -1, boundary.offset), segmentId: segment.id, offset: boundary.offset, direction: -1,
        });
        if (boundary.offset < segment.length - 0.000001) exits.push({
          key: exitKey(segment.id, 1, boundary.offset), segmentId: segment.id, offset: boundary.offset, direction: 1,
        });
      }
    }
    this.nodeExits.set(nodeId, exits);
    return exits;
  }

  /** Nearest existing node within the endpoint tolerance, using the maintained fine grid. */
  private attachmentNodeNear(point: LonLat): RailNode | undefined {
    const cx = Math.floor(point.lon / ATTACHMENT_CELL_SIZE), cy = Math.floor(point.lat / ATTACHMENT_CELL_SIZE);
    const rangeX = Math.ceil(APP_CONFIG.data.endpointTolerance / (110_000 * Math.cos(Math.min(89, Math.abs(point.lat)) * Math.PI / 180) * ATTACHMENT_CELL_SIZE));
    const rangeY = Math.ceil(APP_CONFIG.data.endpointTolerance / (110_000 * ATTACHMENT_CELL_SIZE));
    let nearest: number = APP_CONFIG.data.endpointTolerance;
    let found: RailNode | undefined;
    for (let x = cx - rangeX; x <= cx + rangeX; x++) {
      for (let y = cy - rangeY; y <= cy + rangeY; y++) {
        for (const node of this.attachmentNodes.get(`${x},${y}`) ?? []) {
          const d = distance(point, node);
          if (d <= nearest) { nearest = d; found = node; }
        }
      }
    }
    return found;
  }

  nearest(point: LonLat, maxDistance: number): SnapResult | null {
    const candidates = this.candidatesNear(point, maxDistance);
    let best: SnapResult | null = null;
    for (const id of candidates) {
      const segment = this.segments.get(id);
      if (!segment) continue;
      const snapped = nearestOnSegment(segment, point);
      if (snapped && snapped.distance <= maxDistance && (!best || snapped.distance < best.distance)) best = snapped;
    }
    return best;
  }

  connections(segmentId: string, atEnd: boolean): RailSegment[] {
    const segment = this.segments.get(segmentId);
    if (!segment) return [];
    const node = this.nodes.get(atEnd ? segment.endNode : segment.startNode);
    return node ? node.segmentIds.filter((id) => id !== segment.id).map((id) => this.segments.get(id)!).filter(Boolean) : [];
  }

  nodeFor(segmentId: string, atEnd: boolean): RailNode | undefined {
    const segment = this.segments.get(segmentId);
    return segment ? this.nodes.get(atEnd ? segment.endNode : segment.startNode) : undefined;
  }

  segmentsNear(point: LonLat, radius: number, limit: number = APP_CONFIG.data.maxRenderSegments, prioritySegmentId?: string): RailSegment[] {
    const priority = prioritySegmentId ? this.segments.get(prioritySegmentId)?.id : undefined;
    return [...this.candidatesNear(point, radius)]
      .map((id) => {
        const segment = this.segments.get(id)!;
        return { segment, distance: nearestOnSegment(segment, point)?.distance ?? Infinity };
      })
      .filter((entry) => entry.distance <= radius)
      .sort((a, b) => Number(b.segment.id === priority) - Number(a.segment.id === priority) || a.distance - b.distance)
      .slice(0, limit)
      .map((entry) => entry.segment);
  }

  private candidatesNear(point: LonLat, radius: number): Set<string> {
    const size = APP_CONFIG.data.spatialCellSize;
    // Longitude degrees shrink northwards; use the outer latitude for a conservative bound.
    const latitudeSpan = radius / 110_000;
    const outerLatitude = Math.min(89, Math.abs(point.lat) + latitudeSpan);
    const longitudeSpan = radius / (110_000 * Math.cos(outerLatitude * Math.PI / 180));
    const candidates = new Set<string>();
    for (let x = Math.floor((point.lon - longitudeSpan) / size); x <= Math.floor((point.lon + longitudeSpan) / size); x++) {
      for (let y = Math.floor((point.lat - latitudeSpan) / size); y <= Math.floor((point.lat + latitudeSpan) / size); y++) {
        this.segmentGrid.get(`${x},${y}`)?.forEach((id) => candidates.add(id));
      }
    }
    return candidates;
  }

  private readProperties(raw: Record<string, unknown>, fallbackProvince: string): RailProperties | null {
    const code = typeof raw.code === 'number' ? raw.code : undefined;
    const fclass = typeof raw.fclass === 'string' ? raw.fclass : undefined;
    if (code !== 6101 && !(code === undefined && fclass === 'rail')) return null;
    const cnrailClass = isCnrailLineClass(raw.cnrail_class) ? raw.cnrail_class : undefined;
    const cnrailTracks = raw.cnrail_tracks === 1 || raw.cnrail_tracks === 2 ? raw.cnrail_tracks : undefined;
    return {
      province: typeof raw.province === 'string' ? raw.province : fallbackProvince,
      osmId: String(raw.osm_id ?? 'unknown'),
      code,
      fclass,
      name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : '未命名铁路',
      layer: typeof raw.layer === 'number' ? raw.layer : 0,
      bridge: raw.bridge === 'T',
      tunnel: raw.tunnel === 'T',
      maxspeed: optionalTag(raw, 'maxspeed'),
      electrified: optionalTag(raw, 'electrified'),
      voltage: optionalTag(raw, 'voltage'),
      frequency: optionalTag(raw, 'frequency'),
      gauge: optionalTag(raw, 'gauge'),
      usage: optionalTag(raw, 'usage'),
      service: optionalTag(raw, 'service'),
      tracks: optionalTag(raw, 'tracks'),
      'railway:ref': optionalTag(raw, 'railway:ref'),
      cnrailClass,
      cnrailTracks,
      cnrailId: optionalTag(raw, 'cnrail_id'),
      cnrailName: optionalTag(raw, 'cnrail_name'),
      cnrailRailType: optionalTag(raw, 'cnrail_railtype'),
      cnrailDesignSpeed: optionalTag(raw, 'cnrail_design_speed'),
      cnrailElectrification: optionalTag(raw, 'cnrail_electrification'),
      cnrailSource: optionalTag(raw, 'cnrail_source'),
      cnrailTileType: optionalTag(raw, 'cnrail_tile_type'),
      cnrailColor: optionalTag(raw, 'cnrail_color'),
    };
  }

  private connectNode(point: LonLat, properties: RailProperties, segmentId: string): string {
    const cx = Math.floor(point.lon / APP_CONFIG.data.spatialCellSize);
    const cy = Math.floor(point.lat / APP_CONFIG.data.spatialCellSize);
    let found: RailNode | undefined;
    let nearestDistance: number = APP_CONFIG.data.endpointTolerance;
    for (let x = cx - 1; x <= cx + 1; x++) {
      for (let y = cy - 1; y <= cy + 1; y++) {
        this.nodeGrid.get(`${x},${y}`)?.forEach((id) => {
          const node = this.nodes.get(id)!;
          const d = distance(point, node);
          // Connectivity follows endpoint position only; bridge/tunnel/layer remain metadata.
          if (d <= nearestDistance) {
            found = node;
            nearestDistance = d;
          }
        });
      }
    }
    if (!found) {
      const id = `node-${this.nodeSequence++}`;
      found = { ...point, id, layer: properties.layer, bridge: properties.bridge, tunnel: properties.tunnel, segmentIds: [] };
      this.nodes.set(id, found);
      const key = cellKey(point);
      if (!this.nodeGrid.has(key)) this.nodeGrid.set(key, new Set());
      this.nodeGrid.get(key)!.add(id);
      const attachmentKey = cellKey(point, ATTACHMENT_CELL_SIZE);
      let bucket = this.attachmentNodes.get(attachmentKey);
      if (!bucket) this.attachmentNodes.set(attachmentKey, bucket = []);
      bucket.push(found);
    }
    if (!found.segmentIds.includes(segmentId)) found.segmentIds.push(segmentId);
    return found.id;
  }

  private indexSegment(segment: RailSegment): void {
    const size = APP_CONFIG.data.spatialCellSize;
    const cells = new Set<string>();
    for (let i = 1; i < segment.points.length; i++) {
      const a = segment.points[i - 1];
      const b = segment.points[i];
      // Cover every cell touched by an edge, including long edges without internal vertices.
      for (let x = Math.floor(Math.min(a.lon, b.lon) / size); x <= Math.floor(Math.max(a.lon, b.lon) / size); x++) {
        for (let y = Math.floor(Math.min(a.lat, b.lat) / size); y <= Math.floor(Math.max(a.lat, b.lat) / size); y++) cells.add(`${x},${y}`);
      }
    }
    cells.forEach((key) => {
      if (!this.segmentGrid.has(key)) this.segmentGrid.set(key, new Set());
      this.segmentGrid.get(key)!.add(segment.id);
    });
  }

}

export class RailwayRepository {
  readonly network: RailNetwork;
  readonly source: RailwayDataSource;
  provinces: ProvinceInfo[] = [];
  private indexLoaded = false;
  private loading = new Map<string, Promise<unknown>>();

  constructor(
    private readonly loadJson: JsonFetcher = fetchJson,
    private readonly loadBinary: BinaryFetcher = fetchBinary,
    options: { source?: RailwayDataSource } = {},
  ) {
    this.source = options.source ?? 'formal';
    this.network = new RailNetwork(loadJson, loadBinary, this.source);
  }

  async loadIndex(): Promise<void> {
    if (this.indexLoaded) return;
    const data = await this.loadJson<ProvinceIndex>('provinces_index.json');
    if (data.type !== 'province_index' || !Array.isArray(data.provinces)) throw new Error('分省线路索引格式不正确');
    this.provinces = data.provinces;
    if (this.source === 'enriched') await this.mergeSourceIndex('enriched/provinces_index.json');
    else if (this.source === 'cnrail') await this.mergeSourceIndex('cnrail/provinces_index.json');
    else if (this.source === 'cnrailFull') await this.mergeSourceIndex('cnrail-full/provinces_index.json');
    else if (this.source === 'osm3') await this.mergeSourceIndex('osm3/provinces_index.json');
    this.indexLoaded = true;
  }

  /**
   * 可选数据版本索引：用 `enriched/provinces_index.json`、`cnrail/provinces_index.json`、
   * `cnrail-full/provinces_index.json` 或 `osm3/provinces_index.json` 把分省来源指向对应目录，
   * 原正式路径留作 fallbackFile。索引允许追加正式数据没有的省级条目（当前 cnrail 瓦片源
   * 不含台湾 rail 图层；这份能力保留给未来数据；其余版本仍只覆盖已有条目）。索引缺失或
   * 格式异常时静默保持旧版，不算错误。
   */
  private async mergeSourceIndex(indexPath: string): Promise<void> {
    try {
      const overlay = await this.loadJson<{ provinces?: Array<Record<string, unknown>> }>(indexPath);
      if (!Array.isArray(overlay.provinces)) return;
      const byAdcode = new Map(this.provinces.map((province) => [province.adcode, province]));
      for (const entry of overlay.provinces) {
        if (typeof entry.adcode !== 'string' || typeof entry.file !== 'string' || !entry.file) continue;
        let province = byAdcode.get(entry.adcode);
        if (!province) {
          // 正式数据缺台湾省；允许 overlay 追加正式索引中不存在的省级条目（当前数据未使用）。
          if (typeof entry.province !== 'string' || !entry.province || typeof entry.short_name !== 'string') continue;
          province = {
            adcode: entry.adcode,
            province: entry.province,
            short_name: entry.short_name,
            type: typeof entry.type === 'string' ? entry.type : '省',
            file: entry.file,
            feature_count: typeof entry.feature_count === 'number' ? entry.feature_count : 0,
            point_count: typeof entry.point_count === 'number' ? entry.point_count : 0,
            size_bytes: typeof entry.size_bytes === 'number' ? entry.size_bytes : 0,
          };
          this.provinces.push(province);
          byAdcode.set(entry.adcode, province);
          continue;
        }
        if (province.file !== entry.file) {
          province.fallbackFile = province.file;
          province.file = entry.file;
        }
        if (typeof entry.feature_count === 'number') province.feature_count = entry.feature_count;
        if (typeof entry.point_count === 'number') province.point_count = entry.point_count;
        if (typeof entry.size_bytes === 'number') province.size_bytes = entry.size_bytes;
      }
    } catch {
      // 可选索引不存在（未生成或部署未包含）时保持正式数据路径。
    }
  }

  byProvince(name: string): ProvinceInfo | undefined {
    return this.provinces.find((province) => province.province === name);
  }

  async load(name: string, onProgress?: ProvinceLoadProgressHandler): Promise<void> {
    const province = this.byProvince(name);
    if (!province) throw new Error(`没有 ${name} 的铁路数据`);
    if (this.network.loadedProvinces.has(province.adcode)) {
      onProgress?.({ phase: 'done', ratio: 1 });
      return;
    }
    if (!this.loading.has(province.adcode)) {
      this.loading.set(province.adcode, this.network.loadProvince(province, onProgress).finally(() => this.loading.delete(province.adcode)));
    }
    await this.loading.get(province.adcode);
  }
}
