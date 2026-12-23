import { describe, it, expect } from 'vitest';
import { planKind, kindsFor, filterByKind, waitsForBlank, myCards, myTodo, planProgress, planDone, planDoneDate, closedPublicPlans, buildOverview } from '../../src/logic/slots.js';
import { dueDate, displayStatus, checkBackDays, stillSending, computeReminders } from '../../src/logic/deadlines.js';
import { pttPostText, socialShareText, pttReportText } from '../../src/logic/pttText.js';
import { buildNotice } from '../../src/logic/notice.js';

const plan = {
  title: '幫我寫', kind: 'write', backDays: 14, prompt: '寫一段旅行回憶', hostUid: 'host', hostHandle: 'hostie',
  sendBy: '2026-12-24', receiveWithinDays: 30, styles: [{ code: 'A', name: '', quantity: 3 }],
};
const entries = [{ uid: 'amy', handle: 'amy', picks: ['A1'] }];
const sent = { 'A1-h2m': { status: 'sent', sentAt: '2026-12-20' } };
const got = { 'A1-h2m': { status: 'received', sentAt: '2026-12-20', receivedAt: '2026-12-28' } };

describe('玩法', () => {
  it('舊計畫或不認得的值＝指定款式；同片、代寫只有明信片有；可以篩選', () => {
    expect(planKind({})).toBe('styles');
    expect(planKind({ kind: 'weird' })).toBe('styles');
    expect(kindsFor('postcard')).toEqual(['styles', 'blind', 'same', 'write', 'gift']);
    expect(kindsFor('card')).toEqual(['styles', 'blind', 'gift']);
    expect(filterByKind([plan, {}], 'write')).toEqual([plan]);
    expect(filterByKind([plan, {}], 'styles')).toEqual([{}]);
    expect(filterByKind([plan, {}], 'all')).toHaveLength(2);
  });
  it('分享文字有寫玩法、想請你寫什麼、寄回期限', () => {
    for (const text of [pttPostText(plan, 'u'), socialShareText(plan, 'u')]) {
      expect(text).toContain('代寫片');
      expect(text).toContain('寫一段旅行回憶');
      expect(text).toContain('收到空白片後 14 天內寫好寄回');
    }
    expect(pttPostText({ ...plan, kind: 'same' }, 'u')).toContain('同片交換');
    expect(pttPostText({ ...plan, kind: 'styles' }, 'u')).not.toContain('旅行回憶');
  });
});

describe('代寫片的先後順序', () => {
  it('片友按「收到了」之前不能寄回、沒有期限；別的玩法不受影響', () => {
    expect(waitsForBlank(plan, {}, 'A1-m2h')).toBe(true);
    expect(waitsForBlank(plan, sent, 'A1-m2h')).toBe(true);
    expect(waitsForBlank(plan, got, 'A1-m2h')).toBe(false);
    expect(waitsForBlank(plan, {}, 'A1-h2m')).toBe(false);
    expect(waitsForBlank({ ...plan, kind: 'same' }, {}, 'A1-m2h')).toBe(false);
    expect(dueDate(plan, {}, 'A1-m2h', sent)).toBe(null);
    expect(displayStatus(plan, null, {}, 'A1-m2h', '2027-03-01', sent)).toBe('waiting');
  });
  it('寄回期限從收到那天起算，主揪可以改天數，也能延期', () => {
    expect(dueDate(plan, {}, 'A1-h2m', got)).toBe('2026-12-24');
    expect(dueDate(plan, {}, 'A1-m2h', got)).toBe('2027-01-11');
    expect(dueDate({ ...plan, backDays: 7 }, {}, 'A1-m2h', got)).toBe('2027-01-04');
    expect(dueDate(plan, { 'A1-m2h': { count: 1 } }, 'A1-m2h', got)).toBe('2027-01-25');
    expect(displayStatus(plan, null, {}, 'A1-m2h', '2027-01-11', got)).toBe('pending');
    expect(displayStatus(plan, null, {}, 'A1-m2h', '2027-01-12', got)).toBe('overdue');
  });
  it('改寄回天數：沒人報名隨便改，有人報名只能加長；加長後正在倒數的期限跟著延後', () => {
    expect(() => checkBackDays(plan, 7, false)).not.toThrow();
    expect(() => checkBackDays(plan, 7, true)).toThrow('只能加長');
    expect(() => checkBackDays(plan, 21, true)).not.toThrow();
    expect(() => checkBackDays(plan, 14, true)).not.toThrow();
    for (const bad of [0, 61, 1.5]) expect(() => checkBackDays(plan, bad, false)).toThrow('1～60');
    expect(() => checkBackDays({ kind: 'same' }, 20, false)).toThrow('代寫片');
    expect(dueDate({ ...plan, backDays: 21 }, {}, 'A1-m2h', got)).toBe('2027-01-18');
  });
  it('待辦：收到之前片友沒有要寄的', () => {
    const before = myCards(plan, entries, {}, 'amy');
    expect([before.toSend.length, before.locked.length, before.toReceive.length]).toEqual([0, 1, 1]);
    expect(myTodo(plan, entries, {}, 'amy').hasTodo).toBe(false);
    expect(myTodo(plan, entries, {}, 'host').toSend).toBe(1);
    expect(myTodo(plan, entries, got, 'amy', { dueOf: (cid) => dueDate(plan, {}, cid, got), today: '2027-01-12' })).toMatchObject({ toSend: 1, overdue: 1 });
  });
  it('提醒：收到前只催主揪；收到後照新的期限催片友', () => {
    const run = (today, cards) => computeReminders({ planId: 'p', plan, entries, cards, delays: {}, today });
    expect(run('2026-12-23', {}).map((x) => [x.to, x.kind])).toEqual([['host', 'before']]);
    expect(run('2026-12-26', {}).map((x) => [x.to, x.kind])).toEqual([['host', 'overdue']]);
    expect(run('2027-01-02', got)).toEqual([]);
    expect(run('2027-01-10', got)).toEqual([expect.objectContaining({ to: 'amy', kind: 'before', due: '2027-01-11' })]);
    // 總結要等到寄回、收到的時間也過了（12/24 ＋ 30 ＋ 14 ＋ 30 天）
    expect(run('2027-03-08', got).some((x) => x.kind === 'summary')).toBe(false);
    expect(run('2027-03-09', got).some((x) => x.kind === 'summary')).toBe(true);
  });
  it('改寄出期限只通知還沒寄空白片的片友；通知說明寄回怎麼算', () => {
    expect(stillSending(entries[0], {}, plan)).toBe(true);
    expect(stillSending(entries[0], sent, plan)).toBe(false);
    const n = (type, cards) => buildNotice(type, { plan, planId: 'p', who: 'hostie', slots: ['A1'], date: '2026-12-20', cards }).body;
    expect(n('sendby')).toContain('空白片');
    expect(n('sendby')).not.toContain('請在');
    expect(n('sent', ['A1-h2m'])).toContain('14 天內寫好寄回');
    expect(n('sent', ['A1-m2h'])).not.toContain('寫好寄回');
  });
});

describe('贈片：只有主揪寄給片友', () => {
  const gift = { ...plan, kind: 'gift', id: 'g', visibility: 'public', closed: true };
  it('主揪只有要寄的、片友只有要收的', () => {
    const host = myCards(gift, entries, {}, 'host');
    const amy = myCards(gift, entries, {}, 'amy');
    expect([host.toSend.length, host.toReceive.length]).toEqual([1, 0]);
    expect([amy.toSend.length, amy.locked.length, amy.toReceive.length]).toEqual([0, 0, 1]);
    expect(myTodo(gift, entries, {}, 'amy', { today: '2027-06-01' })).toMatchObject({ toSend: 0, overdue: 0, waiting: 1, hasTodo: false });
  });
  it('片友收到就完成；同樣的紀錄在交換計畫還不算完成', () => {
    expect(planProgress(entries, got, gift)).toEqual({ total: 1, sent: 1, received: 1 });
    expect(planDone(entries, sent, gift)).toBe(false);
    expect(planDone(entries, got, gift)).toBe(true);
    expect(planDone(entries, got, { ...gift, kind: 'same' })).toBe(false);
    expect(planDoneDate(entries, got, gift)).toBe('2026-12-28');
    expect(myTodo(gift, entries, got, 'host').done).toBe(true);
    expect(closedPublicPlans([gift], { g: { slots: ['A1'], entries, cards: got } }).done).toHaveLength(1);
  });
  it('提醒只催主揪，不催片友；收到後就沒有提醒', () => {
    const run = (today, cards) => computeReminders({ planId: 'g', plan: gift, entries, cards, delays: {}, today });
    expect(run('2026-12-26', {}).map((x) => [x.to, x.kind])).toEqual([['host', 'overdue']]);
    expect(run('2027-01-05', sent).map((x) => [x.to, x.kind])).toEqual([['amy', 'askrecv']]);
    expect(run('2027-03-01', got)).toEqual([]);
    expect(stillSending(entries[0], sent, gift)).toBe(false);
  });
  it('文字：分享文、收寄回報、通知都不會叫片友寄片', () => {
    expect(pttPostText(gift, 'u')).toContain('[贈送] 幫我寫');
    expect(socialShareText(gift, 'u')).toContain('【明信片贈送】');
    for (const t of [pttPostText(gift, 'u'), socialShareText(gift, 'u')]) {
      expect(t).toContain('不用回寄');
      expect(t).not.toContain('交換');
    }
    const report = pttReportText(gift, buildOverview(entries, got), () => 'received', '2026-12-29', 'u');
    expect(report).toContain('A1 amy  12/28收\n');
    expect(report).toContain('已收到 1 / 1 張');
    expect(report).not.toContain('片友→');
    const n = (type) => buildNotice(type, { plan: gift, planId: 'g', who: 'hostie', slots: ['A1'], date: '2026-12-20' }).body;
    expect(n('sendby')).toContain('不用回寄');
    expect(n('sendby')).not.toContain('請在');
    expect(n('deleted')).not.toContain('你的片已經寄出');
  });
});
