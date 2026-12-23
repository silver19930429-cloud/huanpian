import { describe, it, expect } from 'vitest';
import { dueDate, displayStatus, canDelay, canMarkLost, computeReminders, checkSendBy, stillSending } from '../../src/logic/deadlines.js';
import { addDays, daysBetween, todayTaipei } from '../../src/logic/date.js';
import { runReminders } from '../../api/_lib/cron.js';
import { fakeDb } from './fakeDb.js';

const plan = { title: '聖誕換片', hostUid: 'host', hostHandle: 'hostie', sendBy: '2026-12-24', receiveWithinDays: 30 };
const entries = [{ uid: 'amy', handle: 'amy', picks: ['A1'] }];

describe('日期', () => {
  it('加天數、相差天數、台灣今天', () => {
    expect(addDays('2026-12-24', 14)).toBe('2027-01-07');
    expect(daysBetween('2026-12-24', '2027-01-07')).toBe(14);
    expect(todayTaipei(new Date('2026-12-17T17:00:00Z'))).toBe('2026-12-18');
  });
});

describe('期限與延期', () => {
  it('每延一次多 2 週，最多 2 次', () => {
    expect(dueDate(plan, {}, 'A1-h2m')).toBe('2026-12-24');
    expect(dueDate(plan, { 'A1-h2m': { count: 2 } }, 'A1-h2m')).toBe('2027-01-21');
    expect(canDelay(null, { 'A1-h2m': { count: 1 } }, 'A1-h2m')).toBe(true);
    expect(canDelay(null, { 'A1-h2m': { count: 2 } }, 'A1-h2m')).toBe(false);
    expect(canDelay({ status: 'sent' }, {}, 'A1-h2m')).toBe(false);
  });
  it('狀態：待寄出、逾期、可能遺失', () => {
    expect(displayStatus(plan, null, {}, 'A1-h2m', '2026-12-24')).toBe('pending');
    expect(displayStatus(plan, null, {}, 'A1-h2m', '2026-12-25')).toBe('overdue');
    expect(displayStatus(plan, null, { 'A1-h2m': { count: 1 } }, 'A1-h2m', '2026-12-25')).toBe('pending');
    expect(displayStatus(plan, { status: 'sent', lost: true }, {}, 'A1-h2m', '2026-12-25')).toBe('lost');
  });
  it('寄出滿 30 天才能標記可能遺失', () => {
    const card = { status: 'sent', sentAt: '2026-12-01' };
    expect(canMarkLost(card, '2026-12-30')).toBe(false);
    expect(canMarkLost(card, '2026-12-31')).toBe(true);
    expect(canMarkLost({ ...card, status: 'received' }, '2027-02-01')).toBe(false);
  });
});

describe('主揪改寄出期限', () => {
  const today = '2026-12-23';
  it('可以延後、提前；不能選過去、不能早於報名截止日；沒改就不檢查', () => {
    expect(() => checkSendBy(plan, '2027-01-10', today)).not.toThrow();
    expect(() => checkSendBy(plan, today, today)).not.toThrow();
    expect(() => checkSendBy(plan, '2026-12-22', today)).toThrow('過去');
    expect(() => checkSendBy(plan, '', today)).toThrow('請選');
    expect(() => checkSendBy({ ...plan, signupCloseDate: '2026-12-28' }, '2026-12-27', today)).toThrow('報名截止日');
    expect(() => checkSendBy(plan, plan.sendBy, '2027-02-01')).not.toThrow();
  });
  it('延後之後不再逾期，延期從新日期往後算，新期限前會再提醒一次', () => {
    const moved = { ...plan, sendBy: '2027-01-10' };
    expect(displayStatus(moved, null, {}, 'A1-h2m', '2026-12-25')).toBe('pending');
    expect(dueDate(moved, { 'A1-h2m': { count: 1 } }, 'A1-h2m')).toBe('2027-01-24');
    const run = (p, d) => computeReminders({ planId: 'p1', plan: p, entries, cards: {}, delays: {}, today: d });
    expect(run(moved, '2026-12-25')).toEqual([]);
    expect(run(moved, '2027-01-08')[0].key).not.toBe(run(plan, '2026-12-22')[0].key);
  });
  it('雙方都寄出了就不用通知', () => {
    expect(stillSending(entries[0], {})).toBe(true);
    expect(stillSending(entries[0], { 'A1-h2m': { status: 'sent' } })).toBe(true);
    expect(stillSending(entries[0], { 'A1-h2m': { status: 'sent' }, 'A1-m2h': { status: 'received' } })).toBe(false);
  });
});

describe('自動提醒', () => {
  const run = (today, cards = {}, delays = {}) => computeReminders({ planId: 'p1', plan, entries, cards, delays, today });
  it('期限前 2 天提醒雙方寄出', () => {
    const r = run('2026-12-22');
    expect(r.map((x) => [x.to, x.kind])).toEqual([['host', 'before'], ['amy', 'before']]);
    expect(run('2026-12-21')).toEqual([]);
  });
  it('逾期提醒；延期後是新的期限、會再提醒', () => {
    const a = run('2026-12-25');
    expect(a.map((x) => x.kind)).toEqual(['overdue', 'overdue']);
    const b = run('2027-01-06', {}, { 'A1-h2m': { count: 1 } });
    expect(b.find((x) => x.to === 'host').kind).toBe('before');
    expect(b.find((x) => x.to === 'host').key).not.toBe(a.find((x) => x.to === 'host').key);
  });
  it('寄出滿 2 週沒回報收到 → 問收件人', () => {
    const r = run('2026-12-24', { 'A1-h2m': { status: 'sent', sentAt: '2026-12-10' }, 'A1-m2h': { status: 'received' } });
    expect(r).toEqual([expect.objectContaining({ to: 'amy', kind: 'askrecv', peer: 'hostie' })]);
  });
  it('全部收到就不提醒；收件期限過了給主揪總結', () => {
    expect(run('2027-03-01', { 'A1-h2m': { status: 'received' }, 'A1-m2h': { status: 'received' } })).toEqual([]);
    const r = run('2027-01-24', { 'A1-h2m': { status: 'sent', sentAt: '2027-01-20' } });
    expect(r.find((x) => x.kind === 'summary')).toEqual(expect.objectContaining({ to: 'host', unsent: 1, unreceived: 1, total: 2 }));
  });
});

describe('每天的提醒', () => {
  it('每人合成一則、同一件事只提醒一次、關掉推播時只留站內通知', async () => {
    const db = fakeDb({
      'plans/p1': plan,
      'plans/p1/entries/amy': entries[0],
      'plans/p2': { ...plan, title: '第二團' },
      'plans/p2/entries/amy': entries[0],
      'privates/host': { notify: { remind: false } },
      'users/host/pushSubs/s1': { endpoint: 'https://push.example.com/host' },
      'users/amy/pushSubs/s1': { endpoint: 'https://push.example.com/amy' },
    });
    const pushed = [];
    const deps = { db, push: async (sub, m) => { pushed.push({ to: sub.endpoint, ...m }); return 'ok'; }, now: () => 1, today: '2026-12-22' };
    const r = await runReminders(deps);
    expect(r).toEqual({ users: 2, notices: 2, pushed: 1, mailed: 0, failed: 0 });
    expect(pushed[0].to).toBe('https://push.example.com/amy');
    expect(pushed[0].title).toBe('你有 2 件明信片待辦');
    expect(pushed[0].body).toContain('「第二團」A1 要寄給 hostie，寄出期限是 12/24，快到囉。');
    expect(pushed[0].url).toBe('#/notices');
    expect(db.notices('host')).toHaveLength(1);
    pushed.length = 0;
    await runReminders(deps);
    expect(pushed).toEqual([]);
    expect(db.notices('amy')).toHaveLength(1);
  });
});
