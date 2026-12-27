import {
  Cartesian2, Cartesian3, Cartographic, Color, ConstantProperty, DistanceDisplayCondition, HeightReference,
  LabelStyle, NearFarScalar, SceneTransforms, VerticalOrigin, type Entity, type Viewer,
} from 'cesium';
import { APP_CONFIG } from '../config';
import { stationKey } from '../data/stations';
import { stationVisualStyle } from './stationStyles';
import { mediaUrl } from '../utils/assets';
import type { LonLat, Station } from '../types';
import { distance } from '../utils/geo';
import { chooseStationLabels, nearbyStations, stationLabelTextFor, stationLabelWidth, type StationScreenLabel } from './stationLabels';

type StationLabelMode = 'none' | 'overview' | 'driving';

interface DisplayStation {
  station: Station;
  entity: Entity;
  /**
   * WGS84 station anchor. The entity renders at `markerHeight` above the
   * terrain surface (HeightReference.RELATIVE_TO_GROUND); screen projection
   * re-applies the currently loaded terrain height at this anchor.
   */
  anchor: Cartographic;
  text: string;
  /** 标签防重叠时的类别优先级（cnrail 图例：枢纽 > 主要站 > 一般站/设施）。 */
  priority: number;
  /** 低级别灰色小型站：低缩放时同时隐藏图标和标签。 */
  detailOnly: boolean;
}

const LABEL_OUTLINE = Color.fromCssColorString('#ffffff').withAlpha(0.75);

const scratchToStation = new Cartesian3();
const scratchScreen = new Cartesian2();
const scratchWorld = new Cartesian3();

/**
 * Draws cnrail-style station icons and floating station-name labels on the 3D map.
 *
 * The renderer owns a bounded entity set rather than adding all 2,879 stations
 * to Cesium. In driving mode only stations within `renderDistance` of the
 * locomotive exist as entities; labels additionally fade out before
 * `displayDistance`. Labels are greedily de-cluttered in screen space because
 * Cesium entity labels do not avoid each other.
 */
export class StationLabelRenderer {
  private mode: StationLabelMode = 'none';
  private readonly entities = new Map<string, DisplayStation>();
  private readonly visible = new Set<string>();
  private drivingCenter?: LonLat;
  private lastLabelUpdate = 0;
  private cameraMoving = false;
  /** 相机高度是否已经进入市级细节范围；仅在跨越阈值时批量切换图标。 */
  private detailVisible = true;

  constructor(private readonly viewer: Viewer) {}

  showOverview(stations: readonly Station[]): void {
    if (this.viewer.isDestroyed()) return;
    this.mode = 'overview';
    this.drivingCenter = undefined;
    this.replaceAll(this.uniqueStations(stations), 'overview');
    this.updateDetailVisibility();
    this.lastLabelUpdate = performance.now();
    this.refreshVisibleLabels();
  }

  /**
   * Called every frame by CesiumMap. `center` is the locomotive position while
   * driving; when it is absent, any driving set is released. The overview set
   * is kept because it is only replaced by showOverview/clear.
   */
  update(now: number, center: LonLat | undefined, stations: readonly Station[]): void {
    if (this.viewer.isDestroyed()) return;
    if (this.mode !== 'none') this.updateDetailVisibility();
    if (center) {
      if (this.mode !== 'driving') {
        this.mode = 'driving';
        this.replaceAll([], 'driving');
        this.drivingCenter = undefined;
      }
      if (!this.drivingCenter || distance(center, this.drivingCenter) >= APP_CONFIG.stationLabels.refreshDistance) {
        this.refreshDrivingSet(center, stations);
        this.lastLabelUpdate = now;
        this.refreshVisibleLabels();
      }
    } else if (this.mode === 'driving') {
      this.clear();
      return;
    }

    if (this.mode === 'none') return;
    if (now - this.lastLabelUpdate < APP_CONFIG.stationLabels.labelUpdateIntervalMs) return;
    this.lastLabelUpdate = now;
    this.refreshVisibleLabels();
  }

  clear(): void {
    this.removeAll();
    this.mode = 'none';
    this.drivingCenter = undefined;
    this.lastLabelUpdate = 0;
  }

  private uniqueStations(stations: readonly Station[]): Station[] {
    const seen = new Set<string>();
    const result: Station[] = [];
    for (const station of stations) {
      const key = stationKey(station);
      if (!key || seen.has(key)) continue;
      if (!Number.isFinite(station.longitude) || !Number.isFinite(station.latitude)) continue;
      seen.add(key);
      result.push(station);
    }
    return result;
  }

  private replaceAll(stations: readonly Station[], mode: Exclude<StationLabelMode, 'none'>): void {
    this.removeAll();
    for (const station of this.uniqueStations(stations)) this.addStation(station, mode);
  }

  private refreshDrivingSet(center: LonLat, stations: readonly Station[]): void {
    const config = APP_CONFIG.stationLabels;
    const nearby = nearbyStations(stations, center, config.renderDistance, config.maxDrivingStations);
    const next = new Set(nearby.map(entry => stationKey(entry.station)));
    for (const [key, item] of this.entities) {
      if (next.has(key)) continue;
      this.viewer.entities.remove(item.entity);
      this.entities.delete(key);
      this.visible.delete(key);
    }
    for (const entry of nearby) {
      const key = stationKey(entry.station);
      if (!this.entities.has(key)) this.addStation(entry.station, 'driving');
    }
    this.drivingCenter = { lon: center.lon, lat: center.lat };
  }

  private addStation(station: Station, mode: Exclude<StationLabelMode, 'none'>): void {
    const config = APP_CONFIG.stationLabels;
    const key = stationKey(station);
    const text = stationLabelTextFor(station);
    const style = stationVisualStyle(station);
    const detailOnly = style.detailOnly === true;
    // One shared fade band for the icon and the name. Using the same object
    // prevents the two primitives from drifting apart in future edits.
    const fadeBand = mode === 'driving'
      ? new NearFarScalar(config.displayDistance * 0.8, 1, config.displayDistance, 0)
      : undefined;
    // RELATIVE_TO_GROUND keeps the marker at markerHeight above the terrain
    // surface, so high-altitude stations no longer sink below the globe.
    const anchor = Cartographic.fromDegrees(station.longitude, station.latitude);
    const entity = this.viewer.entities.add({
      id: `station-${key}`,
      name: station.full_name,
      position: Cartesian3.fromRadians(anchor.longitude, anchor.latitude, config.markerHeight),
      billboard: {
        image: mediaUrl(`station-icons/${style.icon}.png`),
        width: style.iconSize,
        height: style.iconSize,
        show: !(detailOnly && !this.detailVisible),
        heightReference: HeightReference.RELATIVE_TO_GROUND,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        ...(mode === 'driving' ? {
          // Keep icons and labels in the same display band; the larger render
          // radius only keeps entities ready for the train's approach. The icon
          // and the name share one fade band so neither pops in ahead of the
          // other as the train approaches.
          distanceDisplayCondition: new DistanceDisplayCondition(0, config.displayDistance),
          translucencyByDistance: fadeBand,
        } : {}),
      },
      label: {
        text,
        font: `${style.bold ? 700 : 500} ${config.fontSize}px "Noto Sans SC", "Microsoft YaHei", sans-serif`,
        style: LabelStyle.FILL_AND_OUTLINE,
        fillColor: Color.fromCssColorString(style.color),
        outlineColor: LABEL_OUTLINE,
        outlineWidth: 2,
        showBackground: false,
        verticalOrigin: VerticalOrigin.BOTTOM,
        pixelOffset: new Cartesian2(0, -config.labelOffsetY),
        show: false,
        heightReference: HeightReference.RELATIVE_TO_GROUND,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        ...(mode === 'driving' ? {
          distanceDisplayCondition: new DistanceDisplayCondition(0, config.displayDistance),
          // The dot uses the same fade band so text and dot appear together.
          translucencyByDistance: fadeBand,
        } : {}),
      },
    });
    this.entities.set(key, { station, entity, anchor, text, priority: style.priority, detailOnly });
  }

  private removeAll(): void {
    for (const item of this.entities.values()) this.viewer.entities.remove(item.entity);
    this.entities.clear();
    this.visible.clear();
  }

  /**
   * 相机移动期间保持当前站名显示；标签是挂在站点实体上的，会随地图一起移动。
   * 这里只暂停屏幕空间防重叠重排，避免拖动/缩放时每 200 ms 做整省投影造成卡顿；
   * 移动结束后立即重排并补上进入视野的站名，而不是先把文字全部隐藏再出现。
   */
  setCameraMoving(moving: boolean): void {
    if (this.mode !== 'overview') return;
    this.cameraMoving = moving;
    if (!moving) {
      this.lastLabelUpdate = 0;
      this.refreshVisibleLabels();
    }
  }

  private refreshVisibleLabels(): void {
    if (this.mode === 'none' || this.entities.size === 0) {
      this.hideAll();
      return;
    }
    // 拖动/缩放中保留现有标签（Cesium 仍按站点实体渲染），只暂停重新排版。
    if (this.cameraMoving) return;
    const scene = this.viewer.scene;
    const width = scene.canvas.clientWidth || scene.canvas.width;
    const height = scene.canvas.clientHeight || scene.canvas.height;
    if (!width || !height) return;
    const camera = this.viewer.camera;
    const config = APP_CONFIG.stationLabels;
    const candidates: StationScreenLabel[] = [];
    for (const [key, item] of this.entities) {
      // Mirror the RELATIVE_TO_GROUND rendering height with the terrain tiles
      // that are currently loaded; falls back to the ellipsoid when unloaded.
      const terrainHeight = scene.globe.getHeight(item.anchor) ?? 0;
      const world = Cartesian3.fromRadians(
        item.anchor.longitude, item.anchor.latitude,
        terrainHeight + config.markerHeight, scene.globe.ellipsoid, scratchWorld,
      );
      const cameraDistance = Cartesian3.distance(camera.positionWC, world);
      if (item.detailOnly && !this.detailVisible) continue;
      if (this.mode === 'driving' && cameraDistance > config.displayDistance) continue;
      const toStation = Cartesian3.subtract(world, camera.positionWC, scratchToStation);
      if (Cartesian3.dot(toStation, camera.directionWC) <= 0) continue;
      const screen = SceneTransforms.worldToWindowCoordinates(scene, world, scratchScreen);
      if (!screen) continue;
      const priority = this.mode === 'driving'
        ? cameraDistance
        : item.priority * 1_000_000 + Math.hypot(screen.x - width / 2, screen.y - height / 2);
      candidates.push({
        key, text: item.text, x: screen.x, y: screen.y,
        width: stationLabelWidth(item.text), priority,
      });
    }
    const shown = new Set(chooseStationLabels(candidates, { width, height }, config.maxVisibleLabels));
    for (const [key, item] of this.entities) {
      const shouldShow = shown.has(key);
      if (this.visible.has(key) === shouldShow) continue;
      item.entity.label!.show = new ConstantProperty(shouldShow);
      if (shouldShow) this.visible.add(key);
      else this.visible.delete(key);
    }
  }

  /** 低缩放隐藏灰色小型站；跨越阈值时切换 billboard，标签由下一次布局重算。 */
  private updateDetailVisibility(): void {
    if (this.viewer.isDestroyed() || this.entities.size === 0) return;
    const height = this.viewer.camera.positionCartographic.height;
    const showDetail = !Number.isFinite(height) || height <= APP_CONFIG.stationLabels.detailMaxCameraHeight;
    if (showDetail === this.detailVisible) return;
    this.detailVisible = showDetail;
    for (const [key, item] of this.entities) {
      if (!item.detailOnly) continue;
      item.entity.billboard!.show = new ConstantProperty(showDetail);
      if (!showDetail) {
        item.entity.label!.show = new ConstantProperty(false);
        this.visible.delete(key);
      }
    }
    // 进入细节范围后立即重新布局，而不是等待下一个 200 ms 间隔。
    if (showDetail) this.lastLabelUpdate = 0;
  }

  private hideAll(): void {
    for (const key of this.visible) {
      const item = this.entities.get(key);
      if (item) item.entity.label!.show = new ConstantProperty(false);
    }
    this.visible.clear();
  }
}
