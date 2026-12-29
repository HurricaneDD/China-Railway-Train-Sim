import { DEFAULT_SETTINGS, isRailwayDataSource, SETTINGS_VERSION, type GameSettings } from '../config';
import { isDialogMapTileId, isMapTileId } from '../map/basemap';
import { isThemeMode } from './theme';
import { normalizeTimeOptions } from './time';
import type { GameSave } from '../types';

const DB_NAME = 'china-railway-train-sim';
const STORE = 'saves';
const SETTINGS_KEY = 'crts-settings';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transaction<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      let result: T;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error ?? new Error('存档事务已中止，未写入完成'));
      tx.onerror = () => reject(tx.error ?? new Error('存档事务失败'));
      const request = action(tx.objectStore(STORE));
      request.onsuccess = () => { result = request.result; };
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export const saveStore = {
  async list(): Promise<GameSave[]> {
    const saves = await transaction('readonly', (store) => store.getAll() as IDBRequest<GameSave[]>);
    return saves.filter(validateGameSave).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  },
  async put(save: GameSave): Promise<void> {
    if (!validateGameSave(save)) throw new Error('存档格式无效');
    await transaction('readwrite', (store) => store.put(structuredClone(save)));
  },
  async import(save: GameSave): Promise<GameSave> {
    if (!validateGameSave(save)) throw new Error('存档格式无效');
    const imported = structuredClone(save);
    await transaction('readwrite', (store) => {
      const request = store.get(imported.id);
      request.addEventListener('success', () => {
        // Check and add share one readwrite transaction, so an import cannot overwrite a save.
        if (request.result !== undefined) {
          imported.id = `import-${crypto.randomUUID()}`;
          imported.name = `${imported.name}（导入副本）`;
        }
        store.add(imported);
      });
      return request;
    });
    return imported;
  },
  async delete(id: string): Promise<void> {
    await transaction('readwrite', (store) => store.delete(id));
  },
  async latest(): Promise<GameSave | undefined> {
    return (await this.list())[0];
  },
};

export function validateGameSave(value: unknown): value is GameSave {
  if (!value || typeof value !== 'object') return false;
  const save = value as Partial<GameSave>;
  const train = save.train;
  const position = save.position;
  const finite = (input: unknown): input is number => typeof input === 'number' && Number.isFinite(input);
  if (save.version !== 1 || typeof save.id !== 'string' || !save.id.trim() || typeof save.name !== 'string' || !save.name.trim() || typeof save.savedAt !== 'string' || !Number.isFinite(Date.parse(save.savedAt)) || !finite(save.elapsed) || save.elapsed < 0) return false;
  if (save.railwayData !== undefined && !isRailwayDataSource(save.railwayData)) return false;
  if (!position || typeof position.segmentId !== 'string' || !position.segmentId || typeof position.province !== 'string' || !position.province || !Number.isFinite(position.offset) || position.offset < 0 || !Number.isFinite(position.travelled) || position.travelled < 0 || (position.direction !== 1 && position.direction !== -1)) return false;
  if (!train) return false;
  const numericFields = ['velocity', 'throttle', 'brakeCommand', 'brakeActual', 'brakePipe', 'acceleration', 'tractionForce', 'brakeForce', 'resistanceForce', 'gradeForce', 'slope', 'sandRemaining'];
  const trainValues = train as unknown as Record<string, unknown>;
  if (!numericFields.every((field) => typeof trainValues[field] === 'number' && Number.isFinite(trainValues[field]))) return false;
  if (train.throttle < 0 || train.throttle > 100 || train.brakeCommand < 0 || train.brakeCommand > 100 || train.brakeActual < 0 || train.brakeActual > 100 || (train.reverser !== -1 && train.reverser !== 0 && train.reverser !== 1) || typeof train.adhesionLimited !== 'boolean' || train.brakePipe < 0 || train.brakePipe > 1000 || train.sandRemaining < 0) return false;
  if (!Array.isArray(save.routeHistory) || save.routeHistory.length === 0 || save.routeHistory.length > 5000) return false;
  if (!save.routeHistory.every((point) => point && ['lon', 'lat', 'height', 'heading', 'travelled'].every((field) => typeof (point as unknown as Record<string, unknown>)[field] === 'number' && Number.isFinite((point as unknown as Record<string, unknown>)[field])))) return false;
  if (save.routeHistory.some((point, index) => point.lon < -180 || point.lon > 180 || point.lat < -90 || point.lat > 90 || (index > 0 && point.travelled < save.routeHistory![index - 1].travelled))) return false;
  return Array.isArray(save.consist) && save.consist.length <= 100 && save.consist.every((vehicle) => vehicle && ['length', 'width', 'height', 'mass'].every((field) => {
    const value = (vehicle as unknown as Record<string, unknown>)[field];
    return finite(value) && value > 0;
  }));
}

export function loadSettings(): GameSettings {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}');
    if (!stored || typeof stored !== 'object') return { ...DEFAULT_SETTINGS };
    const values = stored as Partial<GameSettings>;
    // Older settings have no mapTiles field and must start on the new AMap default.
    // 旧设置同样没有 theme 字段，按“跟随系统”处理；未知值也回落到默认。
    // 旧设置没有 settingsVersion：时间升级为默认同步现实时钟并开启昼夜更替；
    // 已写入 v2 的设置则尊重用户显式关闭，同时仍校正两项联动。
    const now = Date.now();
    const storedVersion = typeof values.settingsVersion === 'number' && Number.isFinite(values.settingsVersion)
      ? values.settingsVersion
      : 0;
    const migrateTimeDefaults = storedVersion < SETTINGS_VERSION;
    const time = normalizeTimeOptions({
      useRealTime: migrateTimeDefaults ? true : values.timeUseRealTime === true,
      dayNight: migrateTimeDefaults ? true : values.timeDayNight === true,
      value: typeof values.timeValue === 'number' && Number.isFinite(values.timeValue) ? values.timeValue : now,
    }, now);
    return {
      ...DEFAULT_SETTINGS,
      ...values,
      mapTiles: isMapTileId(values.mapTiles) ? values.mapTiles : DEFAULT_SETTINGS.mapTiles,
      // 旧设置没有 departureMapTiles（选站界面底图）：默认高德卫星带路网；未知值同样回落。
      departureMapTiles: isDialogMapTileId(values.departureMapTiles) ? values.departureMapTiles : DEFAULT_SETTINGS.departureMapTiles,
      // 道岔界面原先与选站共用 departureMapTiles；没有 junctionMapTiles 的旧设置先继承旧值，保持升级前后一致。
      junctionMapTiles: isDialogMapTileId(values.junctionMapTiles)
        ? values.junctionMapTiles
        : (isDialogMapTileId(values.departureMapTiles) ? values.departureMapTiles : DEFAULT_SETTINGS.junctionMapTiles),
      // 旧设置没有 railwayData：默认 3.0；未知值同样回落。
      railwayData: isRailwayDataSource(values.railwayData) ? values.railwayData : DEFAULT_SETTINGS.railwayData,
      theme: isThemeMode(values.theme) ? values.theme : DEFAULT_SETTINGS.theme,
      // 性能监测是新增的开发者选项，缺少或非布尔值都按默认关闭处理，避免旧设置被意外开启。
      performanceMonitor: values.performanceMonitor === true,
      settingsVersion: SETTINGS_VERSION,
      timeUseRealTime: time.useRealTime,
      timeDayNight: time.dayNight,
      timeValue: time.value,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}
