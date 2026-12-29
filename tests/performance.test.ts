import { describe, expect, it } from 'vitest';
import {
  formatFrameRate,
  formatLatency,
  formatMemoryUsage,
  formatThroughput,
  readTabMemoryBytes,
  sumResourceTransferBytes,
} from '../src/core/performance';

describe('性能监测读取', () => {
  it('读取 Chromium 的标签页 JS 堆占用', () => {
    const target = { memory: { usedJSHeapSize: 128 * 1024 * 1024 } } as unknown as Performance;
    expect(readTabMemoryBytes(target)).toBe(128 * 1024 * 1024);
  });

  it('不支持、非数值或访问被阻止时返回 null', () => {
    expect(readTabMemoryBytes({} as Performance)).toBeNull();
    expect(readTabMemoryBytes({ memory: { usedJSHeapSize: Number.NaN } } as unknown as Performance)).toBeNull();
    expect(readTabMemoryBytes({ memory: { usedJSHeapSize: -1 } } as unknown as Performance)).toBeNull();
    const blocked = { get memory(): never { throw new Error('blocked'); } } as unknown as Performance;
    expect(readTabMemoryBytes(blocked)).toBeNull();
  });

  it('只汇总真实的网络传输字节，并排除延迟探测请求', () => {
    const entries = [
      { name: 'https://example.test/map/1.png', transferSize: 1024 },
      { name: 'https://example.test/data/province.json', transferSize: 4096 },
      { name: 'https://example.test/?__crts_perf_probe=abc', transferSize: 600 },
      { name: 'https://example.test/cache.png', transferSize: 0 },
      { name: 'https://example.test/opaque.png', transferSize: -1 },
    ] as unknown as PerformanceResourceTiming[];
    expect(sumResourceTransferBytes(entries, '__crts_perf_probe')).toBe(5120);
    expect(sumResourceTransferBytes(entries)).toBe(5720);
    expect(sumResourceTransferBytes([], '__crts_perf_probe')).toBe(0);
  });
});

describe('性能监测文本格式', () => {
  it('内存占用使用 KB / MB / GB', () => {
    expect(formatMemoryUsage(null)).toBe('不可用');
    expect(formatMemoryUsage(-1)).toBe('不可用');
    expect(formatMemoryUsage(512 * 1024)).toBe('512 KB');
    expect(formatMemoryUsage(52.5 * 1024 * 1024)).toBe('52.5 MB');
    expect(formatMemoryUsage(1.5 * 1024 * 1024 * 1024)).toBe('1.50 GB');
  });

  it('网络流量速度为 0 时显示 0 B/s，并区分 B/s、KB/s、MB/s', () => {
    expect(formatThroughput(0)).toBe('0 B/s');
    expect(formatThroughput(-1)).toBe('0 B/s');
    expect(formatThroughput(Number.NaN)).toBe('0 B/s');
    expect(formatThroughput(512.4)).toBe('512 B/s');
    expect(formatThroughput(1536)).toBe('1.5 KB/s');
    expect(formatThroughput(2.5 * 1024 * 1024)).toBe('2.50 MB/s');
  });

  it('网络延迟小于 1 ms 时保留可读性，较长延迟改用秒', () => {
    expect(formatLatency(0.4)).toBe('<1 ms');
    expect(formatLatency(23.6)).toBe('24 ms');
    expect(formatLatency(1500)).toBe('1.50 s');
    expect(formatLatency(Number.NaN)).toBe('不可用');
    expect(formatLatency(-3)).toBe('不可用');
  });

  it('帧率保留整数，没有样本时显示破折号', () => {
    expect(formatFrameRate(59.6)).toBe('60 FPS');
    expect(formatFrameRate(144)).toBe('144 FPS');
    expect(formatFrameRate(null)).toBe('—');
    expect(formatFrameRate(Number.NaN)).toBe('—');
    expect(formatFrameRate(-1)).toBe('—');
  });
});
