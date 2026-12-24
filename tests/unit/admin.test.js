import { describe, it, expect, beforeEach } from 'vitest';
import { checkFeedback, checkNews, feedbackNotice, newsNotice } from '../../src/logic/admin.js';
import { handleBroadcast } from '../../api/_lib/broadcast.js';
import { handleNotify } from '../../api/_lib/notify.js';
import { handleGuestFeedback } from '../../api/_lib/feedback.js';
import { fakeDb } from './fakeDb.js';

const SUB = (id) => ({ endpoint: `https://push.example.com/${id}`, keys: { p256dh: 'k', auth: 'a' } });

describe('意見回饋與公告的內容檢查', () => {
  it('意見回饋去掉前後空白、不能空白、不能超過 1000 字', () => {
    expect(checkFeedback('  好用！ ')).toBe('好用！');
    expect(() => checkFeedback('   ')).toThrow('請先寫下你的意見');
    expect(() => checkFeedback('字'.repeat(1001))).toThrow('最多 1000 個字');
  });
  it('公告要有標題和內容', () => {
    expect(checkNews({ title: ' 新功能 ', body: ' 可以回饋了 ' })).toEqual({ title: '新功能', body: '可以回饋了' });
    expect(() => checkNews({ title: '', body: 'x' })).toThrow('標題');
    expect(() => checkNews({ title: 'x', body: '' })).toThrow('內容');
    expect(() => checkNews({ title: 'x'.repeat(41), body: 'x' })).toThrow('最多 40');
  });
  it('通知文字', () => {
    expect(feedbackNotice({ who: 'amy', text: '好' })).toEqual({ title: 'amy 送來一則意見回饋', body: '好', url: '#/admin' });
    expect(feedbackNotice({ who: 'amy', text: 'x'.repeat(100) }).body).toHaveLength(81);
    expect(newsNotice({ title: '維修', body: '今晚 10 點' })).toEqual({ title: '站長公告：維修', body: '今晚 10 點', url: '#/notices' });
  });
});

let db, pushed, deps;
beforeEach(() => {
  db = fakeDb({
    'admins/eden': {},
    'profiles/eden': { handle: 'eden' },
    'profiles/amy': { handle: 'amy' },
    'profiles/bob': { handle: 'bob' },
    'users/eden/pushSubs/s1': SUB('eden-phone'),
    'users/amy/pushSubs/s1': SUB('amy-phone'),
    'users/bob/pushSubs/s1': SUB('bob-phone'),
    'privates/bob': { notify: { news: false } }, // bob 關掉公告推播
    'feedback/f1': { uid: 'amy', text: '希望可以改名稱', page: '/p/x', at: 1 },
  });
  pushed = [];
  deps = { db, now: () => 1000, push: async (sub, payload) => { pushed.push({ to: sub.endpoint.split('/').pop(), ...payload }); return 'ok'; } };
});

describe('站長發公告', () => {
  it('每個有 ID 的人都收到站內通知；關掉公告推播的人不推', async () => {
    const r = await handleBroadcast('eden', { title: '新功能', body: '可以送意見回饋了' }, deps);
    expect(r).toEqual({ users: 3, pushed: 2, failed: 0 });
    for (const u of ['eden', 'amy', 'bob']) {
      expect(db.notices(u)).toEqual([expect.objectContaining({ type: 'news', title: '站長公告：新功能', body: '可以送意見回饋了', url: '#/notices' })]);
    }
    expect(pushed.map((p) => p.to).sort()).toEqual(['amy-phone', 'eden-phone']);
    expect([...db.store].filter(([k]) => k.startsWith('announcements/')).map(([, v]) => v))
      .toEqual([expect.objectContaining({ title: '新功能', by: 'eden', users: 3 })]);
  });
  it('不是站長不能發', async () => {
    await expect(handleBroadcast('amy', { title: 'x', body: 'y' }, deps)).rejects.toThrow('not-admin');
    expect(db.notices('bob')).toEqual([]);
  });
  it('內容空白會被擋', async () => {
    await expect(handleBroadcast('eden', { title: ' ', body: 'y' }, deps)).rejects.toThrow('請填公告標題');
  });
});

describe('修改發過的公告', () => {
  it('公告紀錄和每個人通知頁裡的那一則都改掉，不會再推播', async () => {
    await handleBroadcast('eden', { title: '新功能', body: '可以送意見回饋了' }, deps);
    // 舊版發的公告：通知裡沒有記公告 id，用原本的文字找
    db.store.set('announcements/old', { title: '舊公告', body: '舊內容', by: 'eden', at: 1, users: 1 });
    db.store.set('users/amy/notices/legacy', { type: 'news', title: '站長公告：舊公告', body: '舊內容', url: '#/notices', read: true, at: 1 });
    pushed = [];
    const annId = [...db.store.keys()].find((k) => k.startsWith('announcements/n')).split('/')[1];
    expect(await handleBroadcast('eden', { action: 'edit', id: annId, title: '新功能上線', body: '改過' }, deps)).toEqual({ updated: 3 });
    expect(db.notices('bob')[0]).toMatchObject({ title: '站長公告：新功能上線', body: '改過' });
    expect(db.store.get(`announcements/${annId}`)).toMatchObject({ title: '新功能上線', body: '改過', users: 3, editedAt: 1000 });
    expect(await handleBroadcast('eden', { action: 'edit', id: 'old', title: '舊公告改', body: '新內容' }, deps)).toEqual({ updated: 1 });
    expect(db.store.get('users/amy/notices/legacy')).toMatchObject({ title: '站長公告：舊公告改', body: '新內容', read: true });
    expect(pushed).toEqual([]);
  });
  it('不是站長不能改；找不到的公告會回錯誤', async () => {
    await expect(handleBroadcast('amy', { action: 'edit', id: 'x', title: 'a', body: 'b' }, deps)).rejects.toThrow('not-admin');
    await expect(handleBroadcast('eden', { action: 'edit', id: 'nope', title: 'a', body: 'b' }, deps)).rejects.toThrow('not-found');
  });
});

describe('意見回饋通知站長', () => {
  it('送出的人可以通知站長，同一則只通知一次', async () => {
    expect(await handleNotify('amy', { type: 'feedback', feedback: 'f1' }, deps)).toEqual({ results: ['sent'] });
    expect(db.notices('eden')).toEqual([expect.objectContaining({ type: 'feedback', title: 'amy 送來一則意見回饋', body: '希望可以改名稱', url: '#/admin' })]);
    expect(pushed).toEqual([expect.objectContaining({ to: 'eden-phone' })]);
    expect(await handleNotify('amy', { type: 'feedback', feedback: 'f1' }, deps)).toEqual({ results: ['duplicate'] });
    expect(db.notices('eden')).toHaveLength(1);
  });
  it('不能用別人的回饋叫伺服器通知', async () => {
    await expect(handleNotify('bob', { type: 'feedback', feedback: 'f1' }, deps)).rejects.toThrow('not-yours');
    await expect(handleNotify('bob', { type: 'feedback', feedback: 'nope' }, deps)).rejects.toThrow('no-feedback');
  });
  it('沒登入的人也能送：存成訪客並通知站長', async () => {
    await handleGuestFeedback({ text: ' 找不到報名按鈕 ', page: '/p/x', uid: 'amy', done: true }, deps);
    const saved = [...db.store].filter(([k]) => /^feedback\/n/.test(k)).map(([, v]) => v);
    expect(saved).toEqual([{ uid: null, text: '找不到報名按鈕', page: '/p/x', at: 1000 }]); // 不能冒用別人、不能塞別的欄位
    expect(db.notices('eden')).toEqual([expect.objectContaining({ title: '沒登入的訪客 送來一則意見回饋', body: '找不到報名按鈕' })]);
  });
  it('沒登入的內容一樣要檢查，也不能是奇怪的格式', async () => {
    for (const body of [null, {}, { text: '  ' }, { text: 'x'.repeat(1001) }, { text: { a: 1 } }]) {
      await expect(handleGuestFeedback(body, deps)).rejects.toMatchObject({ status: 400 });
    }
    expect(db.notices('eden')).toHaveLength(0);
  });
  it('沒登入的一天最多 50 則，隔天重新算', async () => {
    for (let i = 0; i < 50; i += 1) await handleGuestFeedback({ text: `第 ${i}` }, deps);
    await expect(handleGuestFeedback({ text: '第 51' }, deps)).rejects.toMatchObject({ status: 429 });
    expect(db.notices('eden')).toHaveLength(50);
    await handleGuestFeedback({ text: '隔天' }, { ...deps, now: () => 1000 + 86400_000 });
    expect(db.notices('eden')).toHaveLength(51);
  });
  it('通知站長失敗時，回饋還是有存到', async () => {
    const broken = { ...deps, db: { ...db, collection: (p) => { if (p === 'admins') throw new Error('down'); return db.collection(p); } } };
    await handleGuestFeedback({ text: '還在' }, broken);
    expect([...db.store.values()]).toContainEqual(expect.objectContaining({ uid: null, text: '還在' }));
  });
  it('一般通知不能冒用公告類型', async () => {
    await expect(handleNotify('eden', { type: 'news', planId: 'p1' }, deps)).rejects.toThrow('bad-type');
  });
});
