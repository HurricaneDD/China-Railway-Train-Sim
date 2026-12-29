import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadSettings, saveSettings, saveStore, validateGameSave } from '../src/core/storage';
import { APP_CONFIG, DEFAULT_SETTINGS, SETTINGS_VERSION } from '../src/config';
import { initialTrainState } from '../src/core/dynamics';

const validSave = () => ({
  id: 'test', name: '测试', version: 1 as const, savedAt: '2026-11-02T00:00:00Z', elapsed: 10,
  position: { province: '江苏省', segmentId: '320000:0:0', offset: 10, travelled: 10, direction: 1 as const },
  train: initialTrainState(),
  routeHistory: [
    { lon: 118, lat: 32, height: 0, heading: 90, travelled: -20 },
    { lon: 118.001, lat: 32, height: 0, heading: 90, travelled: 10 },
  ],
  consist: APP_CONFIG.train.cars,
});
afterEach(() => vi.unstubAllGlobals());

describe('存档校验', () => {
  it('拒绝错误版本与缺字段对象', () => {
    expect(validateGameSave(null)).toBe(false);
    expect(validateGameSave({ version: 2 })).toBe(false);
    expect(validateGameSave({ version: 1, position: {} })).toBe(false);
    expect(validateGameSave(validSave())).toBe(true);
  });
  it('保存并校验可选的线路数据版本来源', () => {
    expect(validateGameSave(validSave())).toBe(true);
    expect(validateGameSave({ ...validSave(), railwayData: 'formal' })).toBe(true);
    expect(validateGameSave({ ...validSave(), railwayData: 'osm3' })).toBe(true);
    expect(validateGameSave({ ...validSave(), railwayData: 'future' })).toBe(false);
  });
  it('拒绝越界坐标、倒序历史、无效编组与驾驶数值', () => {
    const invalidPoint = validSave(); invalidPoint.routeHistory[0].lon = 200;
    expect(validateGameSave(invalidPoint)).toBe(false);
    const invalidHistory = validSave(); invalidHistory.routeHistory.reverse();
    expect(validateGameSave(invalidHistory)).toBe(false);
    const invalidConsist = { ...validSave(), consist: [{ length: 20, width: 0, height: 4, mass: 100 }] };
    expect(validateGameSave(invalidConsist)).toBe(false);
    const invalidTrain = validSave(); invalidTrain.train.velocity = Infinity;
    expect(validateGameSave(invalidTrain)).toBe(false);
  });
  it('允许初始负里程与倒车后在机车前方的已知路径', () => {
    const save = validSave(); save.routeHistory.push({ ...save.routeHistory[1], travelled: 20 });
    expect(validateGameSave(save)).toBe(true);
  });
});

function fakeDatabase() {
  const request = { result: undefined, error: null, onsuccess: undefined as undefined | (() => void), onerror: undefined as undefined | (() => void) };
  const store = { put: vi.fn(() => request) };
  const tx = { error: null, objectStore: () => store, oncomplete: undefined as undefined | (() => void), onabort: undefined as undefined | (() => void), onerror: undefined as undefined | (() => void) };
  const db = { transaction: () => tx, close: vi.fn() };
  const openRequest = { result: db, onsuccess: undefined as undefined | (() => void) };
  vi.stubGlobal('indexedDB', { open: () => { queueMicrotask(() => openRequest.onsuccess?.()); return openRequest; } });
  return { request, tx, db, store };
}

describe('存档事务提交', () => {
  it('request成功不提前报告保存，等待事务完成才返回', async () => {
    const fake = fakeDatabase();
    let completed = false;
    const promise = saveStore.put(validSave()).then(() => { completed = true; });
    await vi.waitFor(() => expect(fake.store.put).toHaveBeenCalledOnce());
    fake.request.onsuccess?.();
    await Promise.resolve();
    expect(completed).toBe(false);
    expect(fake.db.close).not.toHaveBeenCalled();
    fake.tx.oncomplete?.();
    await promise;
    expect(completed).toBe(true);
    expect(fake.db.close).toHaveBeenCalledOnce();
  });
  it('request成功后事务abort仍报告失败', async () => {
    const fake = fakeDatabase();
    const promise = saveStore.put(validSave());
    const rejection = expect(promise).rejects.toThrow('存档事务已中止');
    await vi.waitFor(() => expect(fake.store.put).toHaveBeenCalledOnce());
    fake.request.onsuccess?.();
    fake.tx.onabort?.();
    await rejection;
    expect(fake.db.close).toHaveBeenCalledOnce();
  });
});

describe('地图瓦片设置迁移', () => {
  it('旧设置没有 mapTiles 时默认高德卫星', () => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ sound: false }), setItem: vi.fn() });
    expect(loadSettings()).toMatchObject({ sound: false, mapTiles: 'amap-satellite' });
  });

  it('无效或未知的瓦片值回落到默认值', () => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ mapTiles: 'unknown-tiles' }), setItem: vi.fn() });
    expect(loadSettings().mapTiles).toBe('amap-satellite');
  });

  it('旧设置没有车站选择底图时默认高德卫星带路网', () => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ sound: false }), setItem: vi.fn() });
    expect(loadSettings()).toMatchObject({ sound: false, departureMapTiles: 'amap-hybrid', junctionMapTiles: 'amap-hybrid' });
  });

  it('车站选择底图接受卫星/带路网/街道值，非法值回落默认', () => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ departureMapTiles: 'amap-satellite' }), setItem: vi.fn() });
    expect(loadSettings().departureMapTiles).toBe('amap-satellite');
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ departureMapTiles: 'amap-hybrid' }), setItem: vi.fn() });
    expect(loadSettings().departureMapTiles).toBe('amap-hybrid');
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ departureMapTiles: 'unknown-tiles' }), setItem: vi.fn() });
    expect(loadSettings().departureMapTiles).toBe('amap-hybrid');
  });

  it('道岔界面瓦片独立保存；旧共享字段迁移到两个界面', () => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ departureMapTiles: 'amap-street' }), setItem: vi.fn() });
    expect(loadSettings()).toMatchObject({ departureMapTiles: 'amap-street', junctionMapTiles: 'amap-street' });
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ departureMapTiles: 'amap-street', junctionMapTiles: 'arcgis-street' }), setItem: vi.fn() });
    expect(loadSettings()).toMatchObject({ departureMapTiles: 'amap-street', junctionMapTiles: 'arcgis-street' });
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ junctionMapTiles: 'unknown-tiles' }), setItem: vi.fn() });
    expect(loadSettings().junctionMapTiles).toBe('amap-hybrid');
  });
});

describe('界面主题设置迁移', () => {
  it('旧设置没有 theme 字段时默认跟随系统', () => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ sound: false }), setItem: vi.fn() });
    expect(loadSettings()).toMatchObject({ sound: false, theme: 'system' });
  });

  it('未知主题值回落到跟随系统，合法值保留', () => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ theme: 'sepia' }), setItem: vi.fn() });
    expect(loadSettings().theme).toBe('system');

    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ theme: 'light' }), setItem: vi.fn() });
    expect(loadSettings().theme).toBe('light');
  });

  it('保存设置时写回主题偏好', () => {
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { getItem: () => '{}', setItem });
    saveSettings({ ...DEFAULT_SETTINGS, theme: 'dark' });
    expect(JSON.parse(setItem.mock.calls[0][1] as string)).toMatchObject({ theme: 'dark' });
  });
});

describe('世界时钟设置迁移', () => {
  it('旧设置默认同步现实时间并开启昼夜更替', () => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ sound: false }), setItem: vi.fn() });
    expect(loadSettings()).toMatchObject({ timeUseRealTime: true, timeDayNight: true, settingsVersion: SETTINGS_VERSION });
  });

  it('已写入新版本的设置尊重用户关闭状态', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => JSON.stringify({ settingsVersion: SETTINGS_VERSION, timeUseRealTime: false, timeDayNight: false }),
      setItem: vi.fn(),
    });
    expect(loadSettings()).toMatchObject({ timeUseRealTime: false, timeDayNight: false });
  });

  it('新版本设置仍校正现实时间与昼夜更替的联动', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => JSON.stringify({ settingsVersion: SETTINGS_VERSION, timeUseRealTime: true, timeDayNight: false }),
      setItem: vi.fn(),
    });
    expect(loadSettings()).toMatchObject({ timeUseRealTime: true, timeDayNight: true });
  });
});

describe('性能监测设置', () => {
  it('旧设置没有性能监测字段时默认关闭', () => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ sound: false }), setItem: vi.fn() });
    expect(loadSettings()).toMatchObject({ sound: false, performanceMonitor: false });
    expect(DEFAULT_SETTINGS.performanceMonitor).toBe(false);
  });

  it('仅接受布尔 true，字符串或数字不会意外开启', () => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ performanceMonitor: true }), setItem: vi.fn() });
    expect(loadSettings().performanceMonitor).toBe(true);
    for (const value of ['true', 1, {}, null]) {
      vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ performanceMonitor: value }), setItem: vi.fn() });
      expect(loadSettings().performanceMonitor).toBe(false);
    }
  });

  it('保存设置时写回性能监测开关', () => {
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { getItem: () => '{}', setItem });
    saveSettings({ ...DEFAULT_SETTINGS, performanceMonitor: true });
    expect(JSON.parse(setItem.mock.calls[0][1] as string)).toMatchObject({ performanceMonitor: true });
  });
});

describe('铁路数据版本设置迁移', () => {
  it('旧设置没有 railwayData 时默认采用 3.0', () => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ sound: false }), setItem: vi.fn() });
    expect(loadSettings()).toMatchObject({ sound: false, railwayData: 'osm3' });
  });

  it('未知版本值回落默认 3.0，合法值保留', () => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ railwayData: 'future' }), setItem: vi.fn() });
    expect(loadSettings().railwayData).toBe('osm3');

    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ railwayData: 'enriched' }), setItem: vi.fn() });
    expect(loadSettings().railwayData).toBe('enriched');
  });

  it('保存设置时写回铁路数据版本', () => {
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { getItem: () => '{}', setItem });
    saveSettings({ ...DEFAULT_SETTINGS, railwayData: 'enriched' });
    expect(JSON.parse(setItem.mock.calls[0][1] as string)).toMatchObject({ railwayData: 'enriched' });
  });
});

it('导入同ID时在同一事务创建副本，不覆盖已有存档', async () => {
  let onGetSuccess: (() => void) | undefined;
  const request = { result: validSave(), onsuccess: undefined as undefined | (() => void), addEventListener: (_event: string, callback: () => void) => { onGetSuccess = callback; } };
  const store = { get: vi.fn(() => request), add: vi.fn() };
  const tx = { objectStore: () => store, oncomplete: undefined as undefined | (() => void) };
  const db = { transaction: () => tx, close: vi.fn() };
  const opening = { result: db, onsuccess: undefined as undefined | (() => void) };
  vi.stubGlobal('indexedDB', { open: () => { queueMicrotask(() => opening.onsuccess?.()); return opening; } });
  const input = validSave();
  const promise = saveStore.import(input);
  await vi.waitFor(() => expect(store.get).toHaveBeenCalledWith('test'));
  onGetSuccess?.(); request.onsuccess?.();
  const added = store.add.mock.calls[0][0] as ReturnType<typeof validSave>;
  expect(added.id).not.toBe('test');
  expect(added.name).toContain('导入副本');
  expect(input.id).toBe('test');
  tx.oncomplete?.();
  expect((await promise).id).toBe(added.id);
});
