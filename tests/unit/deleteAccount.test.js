import { describe, it, expect, beforeEach } from 'vitest';
import { handleDeleteAccount, hideHandle } from '../../api/_lib/deleteAccount.js';
import { fakeDb } from './fakeDb.js';

const got = { status: 'received' };
let db, gone, run;
beforeEach(() => {
  db = fakeDb({
    'admins/eden': {},
    'profiles/amy': { handle: 'Amy' }, 'handles/amy': { uid: 'amy' }, 'privates/amy': { address: { line: 'x' } },
    'profiles/bob': { handle: 'bob' }, 'handles/bob': { uid: 'bob' }, 'privates/bob': { address: { line: 'y' } },
    'users/amy/joined/p1': {}, 'users/amy/joined/removed': {}, 'users/amy/notices/n1': { title: 'x', body: 'y' }, 'users/amy/pushSubs/s1': {},
    'plans/p1': { hostUid: 'bob', hostHandle: 'bob', title: '一', closed: false },
    'plans/p1/entries/amy': { uid: 'amy', handle: 'Amy', picks: ['A1'] },
    'plans/p1/cards/A1-h2m': got, 'plans/p1/cards/A1-m2h': got,
    'plans/p1/addresses/amy': { line: 'x' }, 'plans/p1/addresses/bob': { line: 'y' },
    'plans/removed': { hostUid: 'bob', title: '被移除的' },
    'plans/empty': { hostUid: 'amy', hostHandle: 'Amy', title: '沒人', closed: false }, 'plans/empty/images/A': {},
    'users/bob/notices/n1': { title: 'Amy 報名了「一」', body: 'Amy_2 不是同一個人', read: true },
    'feedback/f1': { uid: 'amy', text: '好用' },
  });
  gone = [];
  run = (uid) => handleDeleteAccount(uid, { db, deleteUser: async (u) => { gone.push(u); } });
});
const get = (p) => db.store.get(p);

describe('刪除帳號', () => {
  it('片友：個人資料全刪，已完成的計畫留著、名字改匿名', async () => {
    expect(await run('amy')).toEqual({ ok: true });
    expect(gone).toEqual(['amy']);
    for (const k of ['profiles/amy', 'handles/amy', 'privates/amy', 'plans/p1/addresses/amy', 'plans/empty', 'plans/empty/images/A']) expect(get(k), k).toBeUndefined();
    expect([...db.store.keys()].filter((k) => k.startsWith('users/amy'))).toEqual([]);
    expect(get('plans/p1/entries/amy')).toEqual({ uid: 'amy', handle: '已離開的片友', picks: ['A1'] });
    expect(get('plans/p1/cards/A1-h2m')).toEqual(got);
    expect(get('plans/p1/addresses/bob')).toEqual({ line: 'y' }); // 別人的不動
    expect(get('plans/p1').closed).toBe(false);
    expect(get('users/bob/notices/n1')).toEqual({ title: '已離開的片友 報名了「一」', body: 'Amy_2 不是同一個人', read: true });
    expect(get('feedback/f1')).toEqual({ uid: null, left: true, text: '好用' });
  });
  it('主揪：已完成的計畫截止、改匿名，片友的紀錄不動', async () => {
    expect(await run('bob')).toEqual({ ok: true });
    expect(get('plans/p1')).toMatchObject({ hostHandle: '已離開的片友', closed: true });
    expect(get('plans/p1/entries/amy').handle).toBe('Amy');
    expect(get('plans/p1/addresses/bob')).toBeUndefined();
  });
  it('還有片沒收到：雙方都不能刪，什麼都沒動', async () => {
    db.store.set('plans/p1/cards/A1-m2h', { status: 'sent' });
    const before = new Map(db.store);
    for (const u of ['amy', 'bob']) expect(await run(u)).toEqual({ ok: false, plans: [{ id: 'p1', title: '一' }] });
    expect(db.store).toEqual(before);
    expect(gone).toEqual([]);
    db.store.set('plans/p1/cards/A1-m2h', { status: 'sent', lost: true }); // 標記遺失就不用再等
    expect(await run('amy')).toEqual({ ok: true });
  });
  it('截止的瞬間剛好有人報名：不刪，報名打開回來', async () => {
    const collection = db.collection;
    db.collection = (p) => {
      if (p === 'plans/p1/entries' && get('plans/p1').closed) db.store.set('plans/p1/entries/new', { uid: 'new', handle: 'new', picks: ['A2'] });
      return collection(p);
    };
    expect(await run('bob')).toEqual({ ok: false, plans: [{ id: 'p1', title: '一' }] });
    expect(get('plans/p1').closed).toBe(false);
    expect(get('profiles/bob')).toBeDefined();
  });
  it('刪到一半失敗可以再按一次', async () => {
    const fail = handleDeleteAccount('amy', { db, deleteUser: async () => { throw new Error('網路'); } });
    await expect(fail).rejects.toThrow('網路');
    expect(await run('amy')).toEqual({ ok: true });
  });
  it('站長不能刪；沒設定 ID 的人可以刪', async () => {
    await expect(run('eden')).rejects.toMatchObject({ code: 'is-admin' });
    expect(await run('nobody')).toEqual({ ok: true });
  });
  it('只換完整的 ID', () => {
    expect(hideHandle('amy、amy_1、xamy', 'amy')).toBe('已離開的片友、amy_1、xamy');
  });
});
