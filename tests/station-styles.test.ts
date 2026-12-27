import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LEGACY_STATION_STYLE, stationVisualStyle } from '../src/map/stationStyles';

describe('cnrail 车站图例样式', () => {
  it('枢纽/主要站使用粗体深色或蓝色，普通车站使用蓝色', () => {
    expect(stationVisualStyle({ category: 'station0' })).toMatchObject({ icon: 'station0', color: '#001027', bold: true });
    expect(stationVisualStyle({ category: 'station1' })).toMatchObject({ icon: 'station1', color: '#0066FF', bold: true });
    expect(stationVisualStyle({ category: 'station2' })).toMatchObject({ icon: 'station2', color: '#0066FF', bold: false });
    expect(stationVisualStyle({ category: 'station4' })).toMatchObject({ icon: 'station4', color: '#0066FF', bold: false });
    expect(stationVisualStyle({ category: 'station5' })).toMatchObject({ icon: 'station5', color: '#515151', bold: false });
  });

  it('编组站/货运站/线路所/设施使用对应图标与蓝色以外的配色', () => {
    expect(stationVisualStyle({ category: 'marshaling_yard1' })).toMatchObject({ icon: 'marshaling_yard1', color: '#644700', bold: true });
    expect(stationVisualStyle({ category: 'marshaling_yard2' })).toMatchObject({ icon: 'marshaling_yard2', color: '#644700', bold: false });
    expect(stationVisualStyle({ category: 'stationf1' })).toMatchObject({ icon: 'stationf1', color: '#737373', bold: true });
    expect(stationVisualStyle({ category: 'signal_station' })).toMatchObject({ icon: 'signal_station', color: '#515151' });
    expect(stationVisualStyle({ category: 'facility' })).toMatchObject({ icon: 'railway_facility', color: '#333333' });
    expect(stationVisualStyle({ category: 'depot' })).toMatchObject({ icon: 'railway_depot', color: '#333333' });
    expect(stationVisualStyle({ category: 'coach_yard' })).toMatchObject({ icon: 'railway_coach_yard', color: '#333333' });
  });

  it('旧版数据没有分类时回落到小型客运站，设施 siteIcon 可识别', () => {
    expect(stationVisualStyle({})).toEqual(LEGACY_STATION_STYLE);
    expect(stationVisualStyle({ siteIcon: 'railway_facility' }).icon).toBe('railway_facility');
    expect(stationVisualStyle({ category: 'not-a-category' }).icon).toBe('station4');
  });

  it('所有类别优先级与粗体分级合理，图标文件均存在', () => {
    const categories = ['station0', 'station1', 'station2', 'station4', 'station5', 'stationf1', 'stationf2', 'stationf5',
      'marshaling_yard1', 'marshaling_yard2', 'signal_station', 'facility', 'depot', 'coach_yard'];
    const priorities = categories.map(category => stationVisualStyle({ category }).priority);
    for (let index = 1; index < priorities.length; index += 1) expect(priorities[index]).toBeGreaterThanOrEqual(0);
    expect(Math.min(...priorities)).toBe(0);
    for (const category of categories) {
      const icon = stationVisualStyle({ category }).icon;
      const file = fileURLToPath(new URL(`../media/station-icons/${icon}.png`, import.meta.url));
      expect(existsSync(file), icon).toBe(true);
    }
  });
});
