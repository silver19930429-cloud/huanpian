import { describe, it, expect } from 'vitest';
import { CHANGELOG } from '../../src/logic/changelog.js';

describe('更新紀錄', () => {
  it('每筆都有日期、標題、至少一項內容，新的在上面', () => {
    expect(CHANGELOG.length).toBeGreaterThan(0);
    for (const v of CHANGELOG) {
      expect(v.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(v.title.trim()).not.toBe('');
      expect(v.items.length).toBeGreaterThan(0);
      for (const t of v.items) expect(t.trim()).not.toBe('');
    }
    const dates = CHANGELOG.map((v) => v.date);
    expect([...dates].sort().reverse()).toEqual(dates);
    expect(new Set(dates).size).toBe(dates.length);
  });
});
