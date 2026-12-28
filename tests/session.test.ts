import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameSession } from '../src/core/session';
import { APP_CONFIG } from '../src/config';
import { distance } from '../src/utils/geo';
import type { LonLat, RailSegment, Station } from '../src/types';
import { initialSteepGradeAssistState } from '../src/core/dynamics';
import { validateGameSave } from '../src/core/storage';

// Deterministic geometry fixtures, not evidence of real-world route availability.
function sessionOnLine(length = 3000, split = 1000, initialize = true) {
  const session = new GameSession({ railwayData: 'formal' });
  let previousNode = '';
  for (let i = 0; i < length / split; i++) {
    const points = [{ lon: 118 + i * split / 111195, lat: 0 }, { lon: 118 + (i + 1) * split / 111195, lat: 0 }];
    const startNode = previousNode || `n${i}`, endNode = `n${i + 1}`;
    const id = `320000:${i}:0`, segmentLength = distance(points[0], points[1]);
    const segment: RailSegment = { id, points, cumulative: [0, segmentLength], length: segmentLength, startNode, endNode,
      properties: { osmId: String(i), province: '江苏省', name: '测试线', layer: 0, bridge: false, tunnel: false } };
    session.railway.network.segments.set(id, segment);
    for (const [nodeId, point] of [[startNode, points[0]], [endNode, points[1]]] as [string, LonLat][]) {
      let node = session.railway.network.nodes.get(nodeId);
      if (!node) { node = { ...point, id: nodeId, layer: 0, bridge: false, tunnel: false, segmentIds: [] }; session.railway.network.nodes.set(nodeId, node); }
      node.segmentIds.push(id);
    }
    previousNode = endNode;
  }
  session.position = { province: '江苏省', segmentId: '320000:1:0', offset: 200, direction: 1, travelled: 0 };
  const internals = session as unknown as {
    advance(distance: number): void; initializeHistory(): void; tick(dt: number): void;
    refreshSlope(): Promise<void>; history: { travelled: number }[];
  };
  if (initialize) internals.initializeHistory();
  return { session, internals };
}

afterEach(() => vi.unstubAllGlobals());

it('默认采用 3.0 线路与 cnrail 车站/设施数据集', () => {
  const session = new GameSession();
  expect(session.railway.source).toBe('osm3');
  expect(session.stations.dataset).toBe('cnrail');
});

describe('驾驶与编组', () => {
  it('默认辅助接入会话，驻车和制动输入在下一物理步优先撤销', () => {
    const { session, internals } = sessionOnLine();
    session.train.throttle = 100;
    session.train.slope = 0.18;
    internals.tick(1 / 60);
    expect(session.steepGradeAssist.force).toBe(0);
    session.parkingBrake = false;
    session.train.brakeActual = session.train.brakeCommand = 0;
    internals.tick(1 / 60);
    expect(session.steepGradeAssist.force).toBeGreaterThan(0);
    session.brakeHeld = true;
    internals.tick(1 / 60);
    expect(session.steepGradeAssist).toEqual(initialSteepGradeAssistState());
    session.brakeHeld = false;
    session.train.brakeActual = session.train.brakeCommand = 0;
    internals.tick(1 / 60);
    expect(session.steepGradeAssist.force).toBeGreaterThan(0);
    session.parkingBrake = true;
    internals.tick(1 / 60);
    expect(session.steepGradeAssist.force).toBe(0);
  });

  it('辅助不写入V1存档，新行程、读档和实际换向重置运行状态', async () => {
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const { session, internals } = sessionOnLine();
    vi.spyOn(internals, 'refreshSlope').mockResolvedValue();
    vi.spyOn(session as unknown as { loadNearbyProvinces(): Promise<void> }, 'loadNearbyProvinces').mockResolvedValue();
    vi.spyOn(session.railway, 'load').mockResolvedValue();
    session.parkingBrake = false;
    session.train.throttle = 100;
    session.train.slope = 0.18;
    internals.tick(1 / 60);
    const save = JSON.parse(JSON.stringify(session.createSave('辅助中')));
    expect(validateGameSave(save)).toBe(true);
    expect(save.version).toBe(1);
    expect(save).not.toHaveProperty('steepGradeAssist');
    expect(save.train).not.toHaveProperty('steepGradeAssist');
    expect(session.setReverser(-1)).toBe(true);
    expect(session.steepGradeAssist).toEqual(initialSteepGradeAssistState());
    Object.assign(session.steepGradeAssist, { active: true, direction: -1, sufficientTime: 0.5, force: 300_000 });
    await session.restore(save);
    expect(session.steepGradeAssist).toEqual(initialSteepGradeAssistState());
    internals.tick(1 / 60);
    expect(session.steepGradeAssist.force).toBeGreaterThan(0);
    session.startOnTrack('320000:1:0', 200, 1);
    expect(session.steepGradeAssist).toEqual(initialSteepGradeAssistState());
    expect(session.parkingBrake).toBe(true);
    session.stop();
  });

  it('拒绝跨 3.0/0.1 demo 区段版本的读档，旧存档无版本字段时在 3.0 下也拒绝', async () => {
    const { session } = sessionOnLine();
    const save = session.createSave('版本检查');
    await expect(session.restore({ ...save, railwayData: 'osm3' })).rejects.toThrow('数据版本');
    const oldSave = { ...save };
    delete oldSave.railwayData;
    const osm3Session = new GameSession({ railwayData: 'osm3' });
    await expect(osm3Session.restore(oldSave)).rejects.toThrow('数据版本');
  });

  it('靠近唯一的桥隧推定连接时显示提醒，驶过后清除', () => {
    const { session, internals } = sessionOnLine();
    const next = session.railway.network.segments.get('320000:2:0')!;
    next.properties.bridge = true;
    next.properties.layer = 1;
    session.position!.offset = 950;
    internals.advance(1);
    expect(session.connectionWarning).toContain('桥隧过渡');
    internals.advance(100);
    expect(session.position!.segmentId).toBe(next.id);
    expect(session.connectionWarning).toBe('');
  });
  it('60Hz微步推进100米，所有车厢保持配置间距', () => {
    const { session, internals } = sessionOnLine();
    const before = session.consistPoints();
    for (let i = 0; i < 600; i++) internals.advance(1 / 6);
    const after = session.consistPoints();
    expect(after).toHaveLength(5);
    after.forEach((point, index) => expect(distance(before[index], point)).toBeCloseTo(100, 1));
    expect(distance(after[0], after[1])).toBeCloseTo(24, 1);
    expect(internals.history.length).toBeGreaterThan(250);
  });

  it('前进30米再倒退15米，编组整体回退且机车朝向不随换向翻转', () => {
    const { session, internals } = sessionOnLine();
    internals.advance(30);
    const before = session.consistPoints();
    session.setReverser(-1);
    for (let i = 0; i < 90; i++) internals.advance(-1 / 6);
    const after = session.consistPoints();
    after.forEach((point, index) => expect(distance(before[index], point)).toBeCloseTo(15, 1));
    expect(after[0].heading).toBeCloseTo(before[0].heading);
    expect(session.position!.travelled).toBeCloseTo(45);
    expect(distance(after[0], after[1])).toBeCloseTo(24, 1);
  });

  it('倒车穿过区段起点继续向前一区段内部移动', () => {
    const { session, internals } = sessionOnLine();
    session.position!.offset = 1;
    internals.initializeHistory();
    internals.advance(-2);
    expect(session.position!.segmentId).toBe('320000:0:0');
    expect(session.position!.direction).toBe(1);
    expect(session.position!.offset).toBeCloseTo(session.railway.network.segments.get('320000:0:0')!.length - 1);
  });

  it('正反向坐标排列的短区段可以连续跨越', () => {
    const { session, internals } = sessionOnLine(300, 100, false);
    const reversed = session.railway.network.segments.get('320000:0:0')!;
    reversed.points.reverse();
    [reversed.startNode, reversed.endNode] = [reversed.endNode, reversed.startNode];
    session.position!.offset = 1;
    internals.initializeHistory();
    internals.advance(-30);
    expect(session.position!.segmentId).toBe(reversed.id);
    expect(session.position!.direction).toBe(-1);
    expect(session.position!.offset).toBeCloseTo(29);
  });

  it('单一连续的模拟线路跨区段行驶20km，不丢里程和编组间距', () => {
    const { session, internals } = sessionOnLine(30000);
    for (let i = 0; i < 120000; i++) internals.advance(1 / 6);
    expect(session.position!.travelled).toBeCloseTo(20000, 3);
    expect(session.position!.segmentId).toBe('320000:21:0');
    const points = session.consistPoints();
    expect(points).toHaveLength(5);
    expect(distance(points[0], points[1])).toBeCloseTo(24, 1);
  }, 15000);

  it('暂停时不推进，暂停释放牵引/制动按键', () => {
    const { session, internals } = sessionOnLine();
    session.holdThrottle('up', true);
    session.brakeHeld = true;
    session.setPaused(true);
    internals.tick(1);
    expect(session.elapsed).toBe(0);
    expect(session.position!.travelled).toBe(0);
    expect(session.brakeHeld).toBe(false);
    session.setPaused(false);
    internals.tick(1);
    expect(session.train.throttle).toBe(0);
  });

  it('存档恢复保留往返后的车体位置和车厢间距', async () => {
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const first = sessionOnLine();
    first.internals.advance(30);
    first.internals.advance(-15);
    const save = first.session.createSave('往返');
    const next = sessionOnLine();
    vi.spyOn(next.session.railway, 'load').mockResolvedValue();
    await next.session.restore(save);
    expect(next.session.position!.travelled).toBeCloseTo(45);
    const original = first.session.consistPoints(), restored = next.session.consistPoints();
    restored.forEach((point, index) => expect(distance(original[index], point)).toBeLessThan(0.001));
    expect(restored).toHaveLength(5);
  });

  it('线路终点停车并解除牵引，给出明确终点状态', async () => {
    const { session, internals } = sessionOnLine();
    const segment = session.railway.network.segments.get('320000:2:0')!;
    session.position!.segmentId = segment.id;
    session.position!.offset = segment.length - 1;
    session.train.velocity = 10;
    session.train.throttle = 50;
    internals.advance(2);
    await Promise.resolve();
    await Promise.resolve();
    expect(session.train.velocity).toBe(0);
    expect(session.train.throttle).toBe(0);
    expect(session.routeEnd).toBe(true);
  });
});

describe('人工检查倍速', () => {
  it('只接受配置中的 1/2/5/10/20/30/50 倍速', () => {
    const { session } = sessionOnLine();
    expect(session.setSimulationSpeed(2)).toBe(true);
    expect(session.simulationSpeed).toBe(2);
    expect(session.setSimulationSpeed(5)).toBe(true);
    expect(session.simulationSpeed).toBe(5);
    expect(session.setSimulationSpeed(7)).toBe(false);
    expect(session.simulationSpeed).toBe(5);
    expect(session.setSimulationSpeed(20)).toBe(true);
    expect(session.simulationSpeed).toBe(20);
    expect(session.setSimulationSpeed(30)).toBe(true);
    expect(session.simulationSpeed).toBe(30);
    expect(session.setSimulationSpeed(50)).toBe(true);
    expect(session.simulationSpeed).toBe(50);
  });

  it('20 倍速下十帧 100ms 真实帧推进约 20 秒模拟时间', () => {
    let frame: FrameRequestCallback | undefined;
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frame = callback; return 1; });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const { session, internals } = sessionOnLine();
    session.running = true;
    session.paused = false;
    session.setSimulationSpeed(20);
    const start = 1_000;
    const now = vi.spyOn(performance, 'now').mockReturnValue(start);
    (internals as unknown as { startLoop(): void }).startLoop();
    for (let index = 1; index <= 10; index++) frame!(start + index * 100);
    expect(session.elapsed).toBeCloseTo(20, 1);
    session.stop();
    now.mockRestore();
  });

  it('50 倍速下十帧 100ms 真实帧推进约 50 秒模拟时间', () => {
    let frame: FrameRequestCallback | undefined;
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frame = callback; return 1; });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const { session, internals } = sessionOnLine();
    session.running = true;
    session.paused = false;
    session.setSimulationSpeed(50);
    const start = 1_000;
    const now = vi.spyOn(performance, 'now').mockReturnValue(start);
    (internals as unknown as { startLoop(): void }).startLoop();
    for (let index = 1; index <= 10; index++) frame!(start + index * 100);
    expect(session.elapsed).toBeCloseTo(50, 1);
    session.stop();
    now.mockRestore();
  });
});


describe('方向最近站缓存', () => {
  it('每真实秒最多重算一次，倍速不加频；倒滑和停车使用实际运动方向', () => {
    const { session, internals } = sessionOnLine();
    session.stations.stations = [
      { name: '后站', longitude: 118, latitude: 0 },
      { name: '前站', longitude: 118.025, latitude: 0 },
    ] as Station[];
    let now = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    try {
      const first = session.nearbyStations;
      expect(first.next?.name).toBe('前站');
      session.simulationSpeed = 50;
      session.train.velocity = -1;
      internals.tick(1 / 60);
      now = 999;
      expect(session.nearbyStations).toBe(first);
      now = 1000;
      expect(session.nearbyStations.next?.name).toBe('后站');
      session.train.velocity = 0;
      now = 2000;
      expect(session.nearbyStations.next?.name).toBe('后站');
      expect(session.setReverser(1)).toBe(true);
      expect(session.nearbyStations.next?.name).toBe('前站');
    } finally { clock.mockRestore(); }
  });
  it('新行程和读档立即清理前一位置的缓存', async () => {
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const { session, internals } = sessionOnLine();
    vi.spyOn(internals, 'refreshSlope').mockResolvedValue();
    vi.spyOn(session as unknown as { loadNearbyProvinces(): Promise<void> }, 'loadNearbyProvinces').mockResolvedValue();
    vi.spyOn(session.railway, 'load').mockResolvedValue();
    session.stations.stations = [{ name: '中间站', longitude: 118.015, latitude: 0 }] as Station[];
    expect(session.nearbyStations.next?.name).toBe('中间站');
    const save = session.createSave('缓存测试');
    session.startOnTrack('320000:2:0', 100, 1);
    expect(session.nearbyStations.previous?.name).toBe('中间站');
    await session.restore(save);
    expect(session.nearbyStations.next?.name).toBe('中间站');
    session.stop();
  });
});
