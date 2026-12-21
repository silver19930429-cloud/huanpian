import { describe, it, expect } from 'vitest';
import { CHANGELOG, checkChangelog, mergeChangelog, changelogNews } from '../../src/logic/changelog.js';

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

  it('站長填的內容：一行一點，去掉空行和開頭的點', () => {
    expect(checkChangelog({ date: '2026-12-22', title: ' 小更新 ', text: '・第一點\n\n- 第二點 ' }))
      .toEqual({ date: '2026-12-22', title: '小更新', items: ['第一點', '第二點'] });
    expect(() => checkChangelog({ date: '', title: 'a', text: 'b' })).toThrow('請選日期');
    expect(() => checkChangelog({ date: '2026-12-22', title: '', text: 'b' })).toThrow('請填標題');
    expect(() => checkChangelog({ date: '2026-12-22', title: 'a', text: ' \n ' })).toThrow('至少寫一點');
    expect(() => checkChangelog({ date: '2026-12-22', title: 'a', text: Array(11).fill('x').join('\n') })).toThrow('最多 10 點');
  });
  it('資料庫的紀錄蓋過內建的、刪掉的不顯示、新的在上', () => {
    const b = CHANGELOG[0];
    expect(mergeChangelog([])[0]).toMatchObject({ id: b.id, builtin: true });
    const edited = mergeChangelog([{ id: b.id, date: b.date, title: '改過', items: ['x'], at: 5 }, { id: 'n1', date: '2099-01-01', title: '新', items: ['y'], at: 9 }]);
    expect(edited.map((v) => v.title)).toEqual(['新', '改過']);
    expect(mergeChangelog([{ id: b.id, hidden: true, date: '2000-01-01', title: '', items: [] }]).find((v) => v.id === b.id)).toBeUndefined();
  });
  it('一起發通知時：每點前面加・，內容不超過 500 字', () => {
    expect(changelogNews({ title: '小更新', items: ['a', 'b'] })).toEqual({ title: '小更新', body: '・a\n・b' });
    expect(changelogNews({ title: 't', items: Array(10).fill('字'.repeat(200)) }).body).toHaveLength(500);
  });
});
