import { describe, it, expect } from 'vitest';
import { pullDistance, pullState, THRESHOLD, MAX } from '../../src/logic/pull.js';

describe('下拉重新整理', () => {
  it('往上或沒動不算拉', () => {
    expect(pullDistance(0)).toBe(0);
    expect(pullDistance(-50)).toBe(0);
    expect(pullDistance(NaN)).toBe(0);
    expect(pullState(0)).toBe('idle');
  });
  it('拉的距離打對折，最多到 MAX', () => {
    expect(pullDistance(60)).toBe(30);
    expect(pullDistance(1000)).toBe(MAX);
  });
  it('拉不夠是 pull，夠了是 ready', () => {
    expect(pullState(pullDistance(THRESHOLD * 2 - 2))).toBe('pull');
    expect(pullState(pullDistance(THRESHOLD * 2))).toBe('ready');
  });
});
