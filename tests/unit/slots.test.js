import { describe, it, expect } from 'vitest';
import {
  styleCode, parseSlotId, remainingByStyle, totalRemaining, lowestFreeNumber,
  signupState, validateHandle, compareSlotIds, buildOverview,
} from '../../src/logic/slots.js';
import { pttPostText } from '../../src/logic/pttText.js';

const styles = [{ code: 'A', quantity: 3 }, { code: 'B', quantity: 2 }];

describe('編號與剩餘數量', () => {
  it('款式代號依序 A、B、C', () => {
    expect([0, 1, 2].map(styleCode)).toEqual(['A', 'B', 'C']);
  });
  it('解析編號', () => {
    expect(parseSlotId('A12')).toEqual({ code: 'A', n: 12 });
    expect(parseSlotId('a1')).toBeNull();
    expect(parseSlotId('')).toBeNull();
  });
  it('每款剩幾張', () => {
    expect(remainingByStyle(styles, ['A1', 'A3', 'B1'])).toEqual({ A: 1, B: 1 });
    expect(totalRemaining(styles, [])).toBe(5);
  });
  it('剩餘不會變負數', () => {
    expect(remainingByStyle(styles, ['B1', 'B2', 'B3']).B).toBe(0);
  });
  it('拿最小的空號，取消空出來的號碼會被補上', () => {
    expect(lowestFreeNumber('A', 3, [])).toBe(1);
    expect(lowestFreeNumber('A', 3, ['A1', 'A3', 'B2'])).toBe(2);
    expect(lowestFreeNumber('A', 3, ['A1', 'A2', 'A3'])).toBeNull();
  });
});

describe('報名狀態', () => {
  const plan = { styles, closed: false, signupCloseDate: null };
  it('還有名額就是報名中', () => expect(signupState(plan, [])).toBe('open'));
  it('全部換完就是額滿', () => expect(signupState(plan, ['A1', 'A2', 'A3', 'B1', 'B2'])).toBe('full'));
  it('主揪提早截止', () => expect(signupState({ ...plan, closed: true }, [])).toBe('closed'));
  it('截止日當天還可以報，隔天就截止', () => {
    const p = { ...plan, signupCloseDate: '2026-12-20' };
    expect(signupState(p, [], new Date(2026, 11, 20, 23, 0))).toBe('open');
    expect(signupState(p, [], new Date(2026, 11, 21, 0, 1))).toBe('closed');
  });
});

describe('ID 規則', () => {
  it('接受 PTT 風格 ID', () => expect(validateHandle('hisoka911')).toBeNull());
  it('拒絕太短、太長、中文與空白', () => {
    expect(validateHandle('a')).toBeTruthy();
    expect(validateHandle('a'.repeat(21))).toBeTruthy();
    expect(validateHandle('小明')).toBeTruthy();
    expect(validateHandle('a b')).toBeTruthy();
  });
});

describe('總表', () => {
  it('編號依數字排序，不是字串排序', () => {
    expect(['A10', 'B1', 'A2'].sort(compareSlotIds)).toEqual(['A2', 'A10', 'B1']);
  });
  it('先報名的在上面；每個編號兩個方向都是待寄出', () => {
    const rows = buildOverview([
      { uid: 'u2', handle: 'two', picks: ['B1'], createdAt: 2 },
      { uid: 'u1', handle: 'one', picks: ['A2', 'A1'], createdAt: 1, raincoat: true },
    ]);
    expect(rows.map((r) => r.handle)).toEqual(['one', 'two']);
    expect(rows[0].picks.map((p) => p.slot)).toEqual(['A1', 'A2']);
    expect(rows[0].raincoat).toBe(true);
    expect(rows[0].picks[0]).toMatchObject({ hostToMember: 'pending', memberToHost: 'pending' });
  });
});

describe('PTT 發文文字', () => {
  it('包含款式編號範圍、期限和連結', () => {
    const t = pttPostText({
      title: '聖誕換片', description: '', styles: [{ code: 'A', name: '雪人', quantity: 15 }],
      accepts: '原創片', rejects: 'ibon', signupCloseDate: null, sendBy: '2026-12-24',
    }, 'https://example.com/#/p/x');
    expect(t).toContain('[交換] 聖誕換片');
    expect(t).toContain('A1~A15 雪人');
    expect(t).toContain('報名：額滿為止');
    expect(t).toContain('寄出期限：12/24 前');
    expect(t).toContain('https://example.com/#/p/x');
  });
});

import { socialShareText } from '../../src/logic/pttText.js';
describe('一般社群分享文字', () => {
  it('短版，含款式、期限和連結', () => {
    const t = socialShareText({
      title: '聖誕換片', styles: [{ code: 'A', quantity: 15 }, { code: 'B', quantity: 5 }],
      rejects: 'ibon', signupCloseDate: '2026-12-20', sendBy: '2026-12-24',
    }, 'https://example.com/#/p/x');
    expect(t).toContain('【明信片交換】聖誕換片');
    expect(t).toContain('A 款 15 張、B 款 5 張');
    expect(t).toContain('報名到 12/20，12/24 前寄出');
    expect(t).toContain('https://example.com/#/p/x');
  });
});
