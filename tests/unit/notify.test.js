import { describe, it, expect, beforeEach } from 'vitest';
import { handleNotify } from '../../api/_lib/notify.js';
import { buildNotice, wantsPush, wantsMail, buildMail } from '../../src/logic/notice.js';
import { deliverNotice } from '../../api/_lib/deliver.js';
import { fakeDb } from './fakeDb.js';

const SUB = (id) => ({ endpoint: `https://push.example.com/${id}`, keys: { p256dh: 'k', auth: 'a' } });

let db, pushed, deps;
beforeEach(() => {
  db = fakeDb({
    'plans/p1': { title: '聖誕換片', hostUid: 'host' },
    'profiles/host': { handle: 'hostie' },
    'profiles/amy': { handle: 'amy' },
    'profiles/bob': { handle: 'bob' },
    'users/host/pushSubs/s1': SUB('host-phone'),
    'users/amy/pushSubs/s1': SUB('amy-phone'),
    'users/amy/pushSubs/s2': SUB('amy-old'),
    'plans/p1/entries/amy': { picks: ['A1', 'B2'], createdAt: 5 },
    'plans/p1/cards/A1-h2m': { slot: 'A1', dir: 'h2m', from: 'host', to: 'amy', status: 'sent', sentAt: '2026-12-09' },
    'plans/p1/cards/B2-h2m': { slot: 'B2', dir: 'h2m', from: 'host', to: 'amy', status: 'sent', sentAt: '2026-12-09' },
    'plans/p1/cards/A3-h2m': { slot: 'A3', dir: 'h2m', from: 'host', to: 'bob', status: 'sent', sentAt: '2026-12-09' },
    'plans/p1/cards/A1-m2h': { slot: 'A1', dir: 'm2h', from: 'amy', to: 'host', status: 'received', receivedAt: '2026-12-14', message: '好可愛' },
  });
  pushed = [];
  deps = {
    db,
    now: () => 1000,
    push: async (sub, payload) => {
      if (sub.endpoint.endsWith('amy-old')) return 'gone'; // 這台裝置已經取消訂閱
      pushed.push({ to: sub.endpoint.split('/').pop(), ...payload });
      return 'ok';
    },
  };
});

describe('通知（站內＋推播）', () => {
  it('報名：通知主揪，同一次報名只通知一次', async () => {
    expect((await handleNotify('amy', { type: 'signup', planId: 'p1' }, deps)).results).toEqual(['sent']);
    expect(db.notices('host')).toEqual([expect.objectContaining({
      type: 'signup', title: 'amy 報名了「聖誕換片」', url: '#/p/p1', read: false, at: 1000, planId: 'p1',
    })]);
    expect(db.notices('host')[0].body).toContain('A1、B2');
    expect(pushed).toEqual([expect.objectContaining({ to: 'host-phone', title: 'amy 報名了「聖誕換片」', url: '#/p/p1' })]);
    expect((await handleNotify('amy', { type: 'signup', planId: 'p1' }, deps)).results).toEqual(['duplicate']);
    expect(db.notices('host')).toHaveLength(1);
  });

  it('沒報名的人不能叫伺服器送報名通知', async () => {
    await expect(handleNotify('bob', { type: 'signup', planId: 'p1' }, deps)).rejects.toThrow('no-entry');
  });

  it('批次寄出：同一位收件人合成一則，不同人各一則', async () => {
    const r = await handleNotify('host', { type: 'sent', planId: 'p1', cards: ['A1-h2m', 'B2-h2m', 'A3-h2m'] }, deps);
    expect(r.results).toEqual(['sent', 'sent']);
    expect(db.notices('amy').map((n) => n.title)).toEqual(['hostie 已經寄出給你了']);
    expect(db.notices('amy')[0].body).toContain('A1、B2');
    expect(db.notices('amy')[0].url).toBe('#/p/p1?recv=A1-h2m,B2-h2m'); // 點進去直接打開「確認收到」
    expect(db.notices('bob')).toHaveLength(1);
  });

  it('沒開推播的人照樣收到站內通知；取消訂閱的裝置會被清掉', async () => {
    await handleNotify('host', { type: 'sent', planId: 'p1', cards: ['A3-h2m', 'A1-h2m'] }, deps);
    expect(db.notices('bob')).toHaveLength(1);
    expect(pushed.map((p) => p.to)).toEqual(['amy-phone']);
    expect(db.store.has('users/amy/pushSubs/s2')).toBe(false);
    expect(db.store.has('users/amy/pushSubs/s1')).toBe(true);
  });

  it('不能替別人回報寄出', async () => {
    await expect(handleNotify('amy', { type: 'sent', planId: 'p1', cards: ['A1-h2m'] }, deps)).rejects.toThrow('not-yours');
  });

  it('收到：通知寄件人，帶留言', async () => {
    await handleNotify('host', { type: 'received', planId: 'p1', card: 'A1-m2h' }, deps);
    expect(db.notices('amy')[0].title).toBe('hostie 收到你的片了');
    expect(db.notices('amy')[0].body).toContain('對方說：「好可愛」');
  });

  it('撤回後同一個編號重新寄出：再通知一次；同一次回報重送不會重複', async () => {
    const send = () => handleNotify('host', { type: 'sent', planId: 'p1', cards: ['A3-h2m'] }, deps);
    const card = db.store.get('plans/p1/cards/A3-h2m');
    expect((await send()).results).toEqual(['sent']);
    expect((await send()).results).toEqual(['duplicate']);
    await db.doc('plans/p1/cards/A3-h2m').delete(); // 撤回寄出，或片友被移除後又報到同一個編號
    await db.doc('plans/p1/cards/A3-h2m').create(card);
    expect((await send()).results).toEqual(['sent']);
    expect((await send()).results).toEqual(['duplicate']);
    expect(db.notices('bob')).toHaveLength(2);
  });

  it('重新報名後同一個編號再收到：也再通知一次', async () => {
    const recv = () => handleNotify('host', { type: 'received', planId: 'p1', card: 'A1-m2h' }, deps);
    const card = db.store.get('plans/p1/cards/A1-m2h');
    expect((await recv()).results).toEqual(['sent']);
    expect((await recv()).results).toEqual(['duplicate']);
    await db.doc('plans/p1/cards/A1-m2h').delete();
    await db.doc('plans/p1/cards/A1-m2h').create(card);
    expect((await recv()).results).toEqual(['sent']);
    expect(db.notices('amy')).toHaveLength(2);
  });

  it('撤回「已收到」後再回報一次：也再通知一次', async () => {
    const recv = () => handleNotify('host', { type: 'received', planId: 'p1', card: 'A1-m2h' }, deps);
    const card = db.doc('plans/p1/cards/A1-m2h');
    expect((await recv()).results).toEqual(['sent']);
    await card.update({ status: 'sent', receivedAt: null, message: '' });
    await card.update({ status: 'received', receivedAt: '2026-12-22', message: '這次真的收到了' });
    expect((await recv()).results).toEqual(['sent']);
    expect((await recv()).results).toEqual(['duplicate']);
    expect(db.notices('amy')).toHaveLength(2);
  });

  it('關掉某類推播：不推，但站內通知還在', async () => {
    db.store.set('privates/host', { notify: { signup: false } });
    expect((await handleNotify('amy', { type: 'signup', planId: 'p1' }, deps)).results).toEqual(['sent']);
    expect(pushed).toHaveLength(0);
    expect(db.notices('host')).toHaveLength(1);
  });

  it('某台裝置推播失敗不影響通知', async () => {
    deps.push = async () => { throw new Error('boom'); };
    expect((await handleNotify('amy', { type: 'signup', planId: 'p1' }, deps)).results).toEqual(['sent']);
    expect(db.notices('host')).toHaveLength(1);
  });

  it('刪除計畫：通知每一位報名的片友，重按不會重複；只有主揪能送，而且要先截止', async () => {
    db.store.set('plans/p1/entries/bob', { picks: ['A3'], createdAt: 6 });
    await expect(handleNotify('host', { type: 'deleted', planId: 'p1' }, deps)).rejects.toThrow('not-closed');
    db.store.set('plans/p1', { title: '聖誕換片', hostUid: 'host', closed: true });
    await expect(handleNotify('amy', { type: 'deleted', planId: 'p1' }, deps)).rejects.toThrow('not-yours');
    expect(db.notices('amy')).toHaveLength(0);
    const mails = [];
    const mdeps = { ...deps, mail: async (m) => { mails.push(m); }, emailOf: async (uid) => `${uid}@example.com` };
    expect((await handleNotify('host', { type: 'deleted', planId: 'p1' }, mdeps)).results).toEqual(['sent', 'sent']);
    expect(db.notices('amy')[0]).toEqual(expect.objectContaining({ title: '「聖誕換片」已經被主揪刪除', url: '#/mine' }));
    expect(db.notices('amy')[0].body).toContain('A1、B2');
    expect(db.notices('bob')[0].body).toContain('A3');
    expect(db.notices('host')).toHaveLength(0);
    expect(pushed.map((p) => p.to)).toEqual(['amy-phone']);
    expect(mails.map((m) => m.to)).toEqual(['amy@example.com', 'bob@example.com']);
    expect((await handleNotify('host', { type: 'deleted', planId: 'p1' }, mdeps)).results).toEqual(['duplicate', 'duplicate']);
    expect(mails).toHaveLength(2);
  });

  it('改寄出期限：通知還有片沒寄完的片友；重送不重複，再改一次會再通知；只有主揪能送', async () => {
    const set = (sendBy) => db.store.set('plans/p1', { title: '聖誕換片', hostUid: 'host', sendBy });
    const send = (uid) => handleNotify(uid, { type: 'sendby', planId: 'p1' }, deps);
    db.store.set('plans/p1/entries/bob', { picks: ['A3'], createdAt: 6 });
    db.store.set('plans/p1/cards/A3-m2h', { slot: 'A3', dir: 'm2h', from: 'bob', to: 'host', status: 'sent' }); // bob 雙方都寄了
    set('2027-01-10');
    await expect(send('amy')).rejects.toThrow('not-yours');
    expect((await send('host')).results).toEqual(['sent']);
    expect(db.notices('amy')[0]).toEqual(expect.objectContaining({ type: 'sendby', title: '「聖誕換片」的寄出期限改成 1/10', url: '#/p/p1' }));
    expect(db.notices('bob')).toHaveLength(0);
    expect((await send('host')).results).toEqual(['duplicate']);
    set('2027-01-20');
    await send('host');
    set('2027-01-10'); // 改回舊日期也要通知
    await send('host');
    expect(db.notices('amy')).toHaveLength(3);
  });

  it('擋掉奇怪的輸入', async () => {
    await expect(handleNotify('amy', { type: 'hack', planId: 'p1' }, deps)).rejects.toThrow('bad-type');
    await expect(handleNotify('amy', { type: 'signup', planId: '../x' }, deps)).rejects.toThrow('bad-plan');
    await expect(handleNotify('host', { type: 'sent', planId: 'p1', cards: ['../../x'] }, deps)).rejects.toThrow('bad-cards');
  });

  it('通知內容與預設推播全開', () => {
    const n = buildNotice('received', { plan: { title: '換片' }, planId: 'p9', who: 'a', slots: ['A1'], date: '2026-12-01', message: '' });
    expect(n).toEqual({ title: 'a 收到你的片了', body: '「換片」的 A1，在 12/1 收到。', url: '#/p/p9' });
    expect(wantsPush(null, 'sent')).toBe(true);
    expect(wantsPush({ notify: { sent: false } }, 'sent')).toBe(false);
  });
});

describe('Email 通知', () => {
  let mails, mdeps;
  const EMAILS = { host: 'host@example.com', amy: 'amy@example.com' }; // bob 沒有驗證過的信箱
  beforeEach(() => {
    mails = [];
    mdeps = { ...deps, site: 'https://huanpian.tw', mail: async (m) => { mails.push(m); }, emailOf: async (uid) => EMAILS[uid] || null };
  });

  it('寄出：收件人除了站內通知也收到信，連結指向計畫', async () => {
    await handleNotify('host', { type: 'sent', planId: 'p1', cards: ['A1-h2m', 'A3-h2m'] }, mdeps);
    expect(mails).toHaveLength(1); // bob 沒有信箱就不寄
    expect(mails[0]).toEqual(expect.objectContaining({ to: 'amy@example.com', subject: '【幻片】hostie 已經寄出給你了' }));
    expect(mails[0].text).toContain('收到了，去回報：https://huanpian.tw/#/p/p1?recv=A1-h2m');
    expect(mails[0].html).toContain('>收到了，去回報</a>');
    expect(db.notices('amy')[0].url).toBe('#/p/p1?recv=A1-h2m');
    expect(db.notices('bob')).toHaveLength(1);
  });

  it('關掉某類 Email：不寄信，但推播與站內通知照舊', async () => {
    db.store.set('privates/host', { mail: { signup: false } });
    await handleNotify('amy', { type: 'signup', planId: 'p1' }, mdeps);
    expect(mails).toHaveLength(0);
    expect(pushed).toHaveLength(1);
    expect(db.notices('host')).toHaveLength(1);
  });

  it('關掉推播不影響 Email', async () => {
    db.store.set('privates/host', { notify: { signup: false } });
    await handleNotify('amy', { type: 'signup', planId: 'p1' }, mdeps);
    expect(pushed).toHaveLength(0);
    expect(mails.map((m) => m.to)).toEqual(['host@example.com']);
  });

  it('信寄不出去也不影響通知，而且不會重送', async () => {
    mdeps.mail = async () => { throw new Error('resend-429'); };
    expect((await handleNotify('amy', { type: 'signup', planId: 'p1' }, mdeps)).results).toEqual(['sent']);
    expect(db.notices('host')).toHaveLength(1);
    expect((await handleNotify('amy', { type: 'signup', planId: 'p1' }, mdeps)).results).toEqual(['duplicate']);
  });

  it('站長公告不寄信；沒設定寄信時完全不寄', async () => {
    const r = await deliverNotice(mdeps, 'amy', 'news', { title: '新功能', body: '說明', url: '#/notices' });
    expect(r.mail).toBe(0);
    await handleNotify('amy', { type: 'signup', planId: 'p1' }, deps);
    expect(mails).toHaveLength(0);
  });

  it('預設全開；信的內容會跳脫 HTML、每行一段', () => {
    expect(wantsMail(null, 'remind')).toBe(true);
    expect(wantsMail(null, 'news')).toBe(false);
    expect(wantsMail({ mail: { sent: false } }, 'sent')).toBe(false);
    const m = buildMail({ title: '<b>x</b>', body: '第一行\n第二行', url: '#/notices' }, 'https://huanpian.tw/');
    expect(m.html).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(m.html).toContain('<p style="margin:0 0 10px;line-height:1.7">第二行</p>');
    expect(m.text).toContain('https://huanpian.tw/#/notices');
  });
});
