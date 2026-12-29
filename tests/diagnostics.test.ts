import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addDiagnostic,
  clearDiagnostics,
  describeDiagnosticError,
  formatDiagnosticText,
  getDiagnosticEntries,
  redactDiagnosticText,
  subscribeDiagnostics,
} from '../src/core/diagnostics';

beforeEach(() => clearDiagnostics());

describe('地图诊断日志', () => {
  it('隐藏查询参数里的访问令牌、JWT 与 Bearer 令牌', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signature';
    const raw = `GET https://assets.example/terrain?access_token=opaque-token&v=1.2.0 Authorization: Bearer secret-token ${jwt}`;
    const redacted = redactDiagnosticText(raw);
    expect(redacted).not.toContain('opaque-token');
    expect(redacted).not.toContain('secret-token');
    expect(redacted).not.toContain(jwt);
    expect(redacted).toContain('access_token=***');
    expect(redacted).toContain('v=1.2.0');
    expect(redacted).toContain('jwt-***');
  });

  it('记录结构化错误、HTTP 状态与普通对象，详情可被截断', () => {
    const error = new Error('load failed');
    error.name = 'RequestError';
    const text = describeDiagnosticError(error);
    expect(text).toContain('RequestError: load failed');
    expect(describeDiagnosticError({ message: 'token expired', statusCode: 401 })).toContain('HTTP 401');
    expect(describeDiagnosticError({ reason: 'timeout' })).toContain('"reason": "timeout"');

    class EmptyRequestError {
      toString(): string { return 'Request has failed.'; }
    }
    expect(describeDiagnosticError(new EmptyRequestError())).toContain('EmptyRequestError: Request has failed.');

    addDiagnostic('error', 'terrain', '加载失败', 'x'.repeat(7000));
    const detail = getDiagnosticEntries()[0].detail ?? '';
    expect(detail.length).toBeLessThan(7000);
    expect(detail).toContain('已截断');
  });

  it('只保留最近 160 条事件并通知订阅者', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeDiagnostics(listener);
    for (let index = 0; index < 180; index++) addDiagnostic('info', 'test', `事件 ${index}`);
    const entries = getDiagnosticEntries();
    expect(entries).toHaveLength(160);
    expect(entries[0].message).toBe('事件 20');
    expect(entries[159].message).toBe('事件 179');
    expect(listener).toHaveBeenCalledTimes(180);
    unsubscribe();
    addDiagnostic('info', 'test', '事件 180');
    expect(listener).toHaveBeenCalledTimes(180);
  });

  it('复制前生成的文本包含环境、事件与错误堆栈', () => {
    addDiagnostic('warn', 'terrain', '地形瓦片请求失败', new Error('timeout'));
    const text = formatDiagnosticText();
    expect(text).toContain('国铁列车驾驶模拟器 · 地图诊断日志');
    expect(text).toContain('[WARN] [terrain] 地形瓦片请求失败');
    expect(text).toContain('Error: timeout');
    expect(text).toContain('== 最近事件 ==');
  });
});
