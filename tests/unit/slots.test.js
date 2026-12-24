import { describe, it, expect } from 'vitest';
import {
  styleCode, parseSlotId, remainingByStyle, totalRemaining, lowestFreeNumber,
  signupState, validateHandle, compareSlotIds, buildOverview, planCategory, filterByCategory, myTodo, addressNeeded,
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

import { cardId, myCards, planProgress, canCancel } from '../../src/logic/slots.js';
describe('寄出／收到', () => {
  const plan = { hostUid: 'h', hostHandle: 'host' };
  const entries = [
    { uid: 'a', handle: 'amy', picks: ['A1', 'B1'], raincoat: true, createdAt: 1 },
    { uid: 'b', handle: 'bob', picks: ['A2'], createdAt: 2 },
  ];
  const cards = {
    'A1-h2m': { status: 'received', sentAt: '2026-12-18', receivedAt: '2026-12-20' },
    'A1-m2h': { status: 'sent', sentAt: '2026-12-19' },
  };
  it('卡片代號', () => expect(cardId('A1', 'h2m')).toBe('A1-h2m'));
  it('總表狀態依卡片紀錄', () => {
    const rows = buildOverview(entries, cards);
    expect(rows[0].picks[0]).toMatchObject({ slot: 'A1', hostToMember: 'received', memberToHost: 'sent' });
    expect(rows[0].picks[1]).toMatchObject({ slot: 'B1', hostToMember: 'pending', memberToHost: 'pending' });
  });
  it('主揪的待辦：每位片友的每個編號都要寄、都要收', () => {
    const m = myCards(plan, entries, cards, 'h');
    expect(m.toSend.map((c) => c.id)).toEqual(['B1-h2m', 'A2-h2m']);
    expect(m.sent.map((c) => c.id)).toEqual(['A1-h2m']);
    expect(m.toReceive.map((c) => c.id)).toEqual(['A1-m2h', 'B1-m2h', 'A2-m2h']);
    expect(m.toSend[0]).toMatchObject({ peer: { uid: 'a', handle: 'amy' }, raincoat: true });
  });
  it('片友的待辦只有自己的編號', () => {
    const m = myCards(plan, entries, cards, 'a');
    expect(m.toSend.map((c) => c.id)).toEqual(['B1-m2h']);
    expect(m.sent.map((c) => c.id)).toEqual(['A1-m2h']);
    expect(m.received.map((c) => c.id)).toEqual(['A1-h2m']);
    expect(m.toReceive.map((c) => c.id)).toEqual(['B1-h2m']);
    expect(m.toSend[0].peer).toEqual({ uid: 'h', handle: 'host', raincoat: false });
  });
  it('沒參加的人沒有待辦', () => {
    const m = myCards(plan, entries, cards, 'zzz');
    expect(m.toSend.length + m.toReceive.length).toBe(0);
  });
  it('進度：已收到也算已寄出', () => {
    expect(planProgress(entries, cards)).toEqual({ total: 6, sent: 2, received: 1 });
  });
  it('有寄出紀錄就不能取消報名', () => {
    expect(canCancel(entries[0], cards)).toBe(false);
    expect(canCancel(entries[1], cards)).toBe(true);
  });
});

import { planDone, albumItems } from '../../src/logic/slots.js';
import { pttReportText } from '../../src/logic/pttText.js';
import { buildOverview as overview } from '../../src/logic/slots.js';

describe('第 5 階段：完成、相簿、收寄回報文字', () => {
  const plan = { title: '聖誕換片', hostUid: 'host', hostHandle: 'hostie' };
  const entries = [{ uid: 'amy', handle: 'amy', picks: ['A1'], createdAt: 1 }];
  const cards = {
    'A1-h2m': { slot: 'A1', dir: 'h2m', from: 'host', to: 'amy', status: 'received', sentAt: '2026-12-09', receivedAt: '2026-12-14', receivedPhotoId: 'p1', message: '好美' },
    'A1-m2h': { slot: 'A1', dir: 'm2h', from: 'amy', to: 'host', status: 'sent', sentAt: '2026-12-10' },
  };
  it('全部收到才算完成', () => {
    expect(planDone(entries, cards)).toBe(false);
    expect(planDone(entries, { ...cards, 'A1-m2h': { ...cards['A1-m2h'], status: 'received' } })).toBe(true);
    expect(planDone([], {})).toBe(false);
  });
  it('相簿只放有照片或留言的已收到片', () => {
    expect(albumItems(entries, cards, plan)).toEqual([
      { slot: 'A1', dir: 'h2m', from: 'hostie', to: 'amy', date: '2026-12-14', photoId: 'p1', message: '好美' },
    ]);
  });
  it('收寄回報文字', () => {
    const shown = (slot, dir, card) => (card ? (card.status === 'received' ? 'received' : 'sent') : 'pending');
    const t = pttReportText(plan, overview(entries, cards), shown, '2026-12-17', 'https://e.test/#/p/x');
    expect(t).toContain('【收寄回報】聖誕換片');
    expect(t).toContain('A1 amy  12/14收 / 12/10寄');
    expect(t).toContain('已收到 1 / 2 張');
  });
});

import { isPublicPlan, openPublicPlans } from '../../src/logic/slots.js';
describe('公開計畫列表', () => {
  const st = [{ code: 'A', quantity: 2 }];
  const base = { styles: st, closed: false, signupCloseDate: null };
  it('沒有設定的舊計畫當作私人', () => {
    expect(isPublicPlan({})).toBe(false);
    expect(isPublicPlan({ visibility: 'private' })).toBe(false);
    expect(isPublicPlan({ visibility: 'public' })).toBe(true);
  });
  it('只列公開又還能報名的，新的在前，附剩餘張數', () => {
    const plans = [
      { ...base, id: 'old', visibility: 'public', createdAt: 1 },
      { ...base, id: 'new', visibility: 'public', createdAt: 2 },
      { ...base, id: 'priv', visibility: 'private', createdAt: 3 },
      { ...base, id: 'legacy', createdAt: 4 },
      { ...base, id: 'full', visibility: 'public', createdAt: 5 },
      { ...base, id: 'closed', visibility: 'public', closed: true, createdAt: 6 },
      { ...base, id: 'late', visibility: 'public', signupCloseDate: '2026-01-01', createdAt: 7 },
    ];
    const out = openPublicPlans(plans, { old: ['A1'], full: ['A1', 'A2'] }, new Date(2026, 5, 1));
    expect(out.map((p) => p.id)).toEqual(['new', 'old']);
    expect(out.map((p) => p.remaining)).toEqual([2, 1]);
  });
});

import { closedPublicPlans, planDoneDate } from '../../src/logic/slots.js';
describe('公開計畫：進行中、已完成', () => {
  const st = [{ code: 'A', quantity: 1 }];
  const base = { styles: st, closed: false, signupCloseDate: null, visibility: 'public' };
  const entries = [{ uid: 'm', picks: ['A1'] }];
  const got = (d1, d2) => ({
    'A1-h2m': { status: 'received', receivedAt: d1 },
    'A1-m2h': { status: 'received', receivedAt: d2 },
  });
  it('完成日＝最後一張收到的日期；沒收齊就是 null', () => {
    expect(planDoneDate(entries, got('2026-03-01', '2026-03-09'))).toBe('2026-03-09');
    expect(planDoneDate(entries, { 'A1-h2m': { status: 'received', receivedAt: '2026-03-01' } })).toBe(null);
    expect(planDoneDate([], {})).toBe(null);
  });
  it('額滿或截止、有人報名的分到進行中或已完成；還能報名、私人、沒人報名的不列', () => {
    const plans = [
      { ...base, id: 'open', styles: [{ code: 'A', quantity: 2 }], createdAt: 1 },
      { ...base, id: 'full', createdAt: 2 },
      { ...base, id: 'shut', closed: true, styles: [{ code: 'A', quantity: 2 }], createdAt: 3 },
      { ...base, id: 'empty', closed: true, createdAt: 4 },
      { ...base, id: 'priv', visibility: 'private', createdAt: 5 },
      { ...base, id: 'doneOld', createdAt: 6 },
      { ...base, id: 'doneNew', createdAt: 7 },
    ];
    const data = {
      open: { slots: ['A1'], entries, cards: {} },
      full: { slots: ['A1'], entries, cards: { 'A1-h2m': { status: 'sent' } } },
      shut: { slots: ['A1'], entries, cards: {} },
      empty: { slots: [], entries: [], cards: {} },
      priv: { slots: ['A1'], entries, cards: {} },
      doneOld: { slots: ['A1'], entries, cards: got('2026-02-01', '2026-02-03') },
      doneNew: { slots: ['A1'], entries, cards: got('2026-04-01', '2026-04-02') },
    };
    const { ongoing, done } = closedPublicPlans(plans, data, new Date(2026, 5, 1));
    expect(ongoing.map((p) => [p.id, p.status])).toEqual([['shut', 'closed'], ['full', 'full']]);
    expect(done.map((p) => [p.id, p.doneDate])).toEqual([['doneNew', '2026-04-02'], ['doneOld', '2026-02-03']]);
  });
});

import { renameStyles } from '../../src/logic/slots.js';
describe('款式改名', () => {
  const styles = [{ code: 'A', name: '', quantity: 5 }, { code: 'B', name: '貓咪', quantity: 3 }];
  it('只換名字，代號和數量不變', () => {
    expect(renameStyles(styles, { A: ' 聖誕樹款 ', B: '' })).toEqual([
      { code: 'A', name: '聖誕樹款', quantity: 5 }, { code: 'B', name: '', quantity: 3 },
    ]);
  });
  it('沒給的款式保留原名', () => {
    expect(renameStyles(styles, { A: '麋鹿' })[1]).toEqual({ code: 'B', name: '貓咪', quantity: 3 });
  });
  it('名字最多 40 字', () => {
    expect(renameStyles(styles, { A: 'x'.repeat(50) })[0].name).toHaveLength(40);
  });
});

import { editStyles, highestTaken, nextStyleCodes } from '../../src/logic/slots.js';
describe('主揪改款式數量', () => {
  const styles = [{ code: 'A', name: '', quantity: 5 }, { code: 'B', name: '貓咪', quantity: 3 }];
  it('最大號碼看的是編號，不是人數', () => {
    expect(highestTaken('A', ['A1', 'A4', 'B2'])).toBe(4);
    expect(highestTaken('A', ['B2'])).toBe(0);
  });
  it('可以變多，也可以變少到已發出的最大號碼', () => {
    expect(editStyles(styles, { quantities: { A: 10, B: 2 } }, ['B2'])).toEqual([
      { code: 'A', name: '', quantity: 10 }, { code: 'B', name: '貓咪', quantity: 2 },
    ]);
  });
  it('不能少於已發出的最大號碼，也不能超過 1～99', () => {
    expect(() => editStyles(styles, { quantities: { A: 3 } }, ['A4'])).toThrow('不能少於 4 張');
    for (const n of [0, 100, 1.5, NaN]) expect(() => editStyles(styles, { quantities: { A: n } }, [])).toThrow('1～99');
  });
});

describe('主揪新增、刪除款式', () => {
  const styles = ['A', 'B', 'C'].map((code) => ({ code, name: '', quantity: 5 }));
  const codes = (list) => list.map((s) => s.code);
  it('新款式接在留下來的最後一款後面，中間的空位不補', () => {
    expect(nextStyleCodes(['A', 'C'], 2)).toEqual(['D', 'E']);
    expect(nextStyleCodes(['A', 'B'], 1)).toEqual(['C']);
    expect(nextStyleCodes([], 1)).toEqual(['A']);
    expect(() => nextStyleCodes(['Z'], 1)).toThrow('Z');
  });
  it('刪掉中間的款式，其他代號不變', () => {
    expect(codes(editStyles(styles, { removed: ['B'], added: [{ code: 'D', name: ' 貓 ', quantity: 2 }] }, ['A1', 'C2']))).toEqual(['A', 'C', 'D']);
    expect(editStyles(styles, { added: [{ code: 'D', name: ' 貓 ', quantity: 2 }] }, []).at(-1)).toEqual({ code: 'D', name: '貓', quantity: 2 });
  });
  it('刪掉最後一款再新增，用同一個代號', () => {
    expect(editStyles(styles, { removed: ['C'], added: [{ code: 'C', name: '新', quantity: 1 }] }, []).at(-1)).toEqual({ code: 'C', name: '新', quantity: 1 });
  });
  it('有人報名的不能刪；至少一款、最多十款；新款數量要 1～99', () => {
    expect(() => editStyles(styles, { removed: ['B'] }, ['B3'])).toThrow('B 款已經有人報名');
    expect(() => editStyles(styles, { removed: ['A', 'B', 'C'] }, [])).toThrow('至少要一款');
    const add = (n) => nextStyleCodes(['C'], n).map((code) => ({ code, quantity: 1 }));
    expect(editStyles(styles, { added: add(7) }, [])).toHaveLength(10);
    expect(() => editStyles(styles, { added: add(8) }, [])).toThrow('最多 10 款');
    expect(() => editStyles(styles, { added: [{ code: 'D', quantity: 0 }] }, [])).toThrow('1～99');
  });
  it('編輯時計畫被別的視窗改過，代號對不上就擋下', () => {
    expect(() => editStyles(styles, { added: [{ code: 'C', quantity: 1 }] }, [])).toThrow('重新整理');
  });
});

import { isBlind } from '../../src/logic/slots.js';
describe('盲片交換', () => {
  const plan = { title: '盲換', kind: 'blind', styles: [{ code: 'A', name: '盲片', quantity: 5 }], signupCloseDate: null, sendBy: '2026-12-24' };
  it('舊計畫沒有交換方式＝指定款式', () => {
    expect(isBlind({})).toBe(false);
    expect(isBlind(plan)).toBe(true);
  });
  it('分享文字會說明是盲片', () => {
    expect(pttPostText(plan, 'u')).toContain('盲片交換：不放圖，收到才知道是哪一張！');
    expect(socialShareText(plan, 'u')).toContain('盲片交換');
    expect(pttPostText({ ...plan, kind: 'styles' }, 'u')).not.toContain('盲片交換');
  });
});

describe('計畫類別', () => {
  it('舊計畫沒有類別＝明信片；不認得的值也當明信片', () => {
    expect(planCategory({})).toBe('postcard');
    expect(planCategory({ category: 'sticker' })).toBe('postcard');
    expect(planCategory({ category: 'letter' })).toBe('letter');
  });
  it('依類別篩選，all 就是全部', () => {
    const plans = [{ id: 1 }, { id: 2, category: 'card' }, { id: 3, category: 'letter' }];
    expect(filterByCategory(plans, 'all')).toHaveLength(3);
    expect(filterByCategory(plans, 'postcard').map((p) => p.id)).toEqual([1]);
    expect(filterByCategory(plans, 'card').map((p) => p.id)).toEqual([2]);
  });
  it('分享文字寫出類別', () => {
    const plan = { title: '換卡', category: 'card', styles: [{ code: 'A', quantity: 2 }], sendBy: '2026-12-24' };
    expect(socialShareText(plan, 'u')).toContain('【卡片交換】換卡');
    expect(pttPostText(plan, 'u')).toContain('類別：卡片交換');
    expect(socialShareText({ ...plan, category: undefined }, 'u')).toContain('【明信片交換】');
  });
});

describe('我的計畫待辦摘要', () => {
  const plan = { hostUid: 'h', hostHandle: 'host', sendBy: '2026-12-28', styles };
  const entries = [{ uid: 'a', handle: 'amy', picks: ['A1', 'A2'] }, { uid: 'b', handle: 'bob', picks: ['B1'] }];
  it('還沒有人報名', () => {
    const t = myTodo(plan, [], {}, 'h');
    expect(t).toMatchObject({ empty: true, hasTodo: false, toSend: 0 });
  });
  it('主揪：要寄每個編號、對方寄出的等我按收到', () => {
    const cards = { 'A1-m2h': { status: 'sent' }, 'A1-h2m': { status: 'received' } };
    const t = myTodo(plan, entries, cards, 'h');
    expect(t).toMatchObject({ toSend: 2, toConfirm: 1, waiting: 2, hasTodo: true, done: false });
  });
  it('片友只算自己的；逾期看期限', () => {
    const t = myTodo(plan, entries, {}, 'b', { today: '2026-12-29' });
    expect(t).toMatchObject({ toSend: 1, overdue: 1, toConfirm: 0, waiting: 1 });
    const t2 = myTodo(plan, entries, {}, 'b', { today: '2026-12-29', dueOf: () => '2027-01-11' });
    expect(t2.overdue).toBe(0);
  });
  it('全部收到就是完成、沒有待辦', () => {
    const cards = Object.fromEntries(['A1', 'A2', 'B1'].flatMap((s) => ['h2m', 'm2h'].map((d) => [`${s}-${d}`, { status: 'received' }])));
    expect(myTodo(plan, entries, cards, 'a')).toMatchObject({ done: true, hasTodo: false });
  });
});

describe('刪除收件資料：這個計畫還用不用得到我的地址', () => {
  const plan = { hostUid: 'h', styles: [{ code: 'A', quantity: 2 }], closed: true };
  const entries = [{ uid: 'm', picks: ['A1'] }];
  const got = { status: 'received' };
  it('片友：主揪寄的片收到了就用不到', () => {
    expect(addressNeeded(plan, entries, {}, 'm')).toBe(true);
    expect(addressNeeded(plan, entries, { 'A1-h2m': { status: 'sent' } }, 'm')).toBe(true);
    expect(addressNeeded(plan, entries, { 'A1-h2m': { status: 'sent', lost: true } }, 'm')).toBe(false);
    expect(addressNeeded(plan, entries, { 'A1-h2m': got }, 'm')).toBe(false); // 自己還沒寄出也沒關係
  });
  it('主揪：截止報名而且全部收到才用不到', () => {
    expect(addressNeeded(plan, entries, { 'A1-h2m': got }, 'h')).toBe(true);
    expect(addressNeeded(plan, entries, { 'A1-m2h': got }, 'h')).toBe(false);
    expect(addressNeeded({ ...plan, closed: false }, entries, { 'A1-m2h': got }, 'h')).toBe(true);
    expect(addressNeeded(plan, [], {}, 'h')).toBe(false);
  });
  it('贈片的主揪不用收片', () => {
    expect(addressNeeded({ ...plan, kind: 'gift', closed: false }, entries, {}, 'h')).toBe(false);
  });
});
