import { describe, it, expect, beforeEach } from 'vitest';
import { handleNotify } from '../../api/_lib/notify.js';
import { buildMail, wantsMail } from '../../src/logic/mail.js';

// 假的 Firestore（只做 doc().get/create/delete）
function fakeDb(data) {
  const store = new Map(Object.entries(data));
  return {
    store,
    doc(path) {
      return {
        async get() { const v = store.get(path); return { exists: v !== undefined, data: () => v }; },
        async create(v) { if (store.has(path)) throw new Error('exists'); store.set(path, v); },
        async delete() { store.delete(path); },
      };
    },
  };
}
const auth = { async getUser(uid) { return { email: `${uid}@example.com`, emailVerified: uid !== 'unverified' }; } };

let db, sent, deps;
beforeEach(() => {
  db = fakeDb({
    'plans/p1': { title: '聖誕換片', hostUid: 'host' },
    'profiles/host': { handle: 'hostie' },
    'profiles/amy': { handle: 'amy' },
    'profiles/bob': { handle: 'bob' },
    'plans/p1/entries/amy': { picks: ['A1', 'B2'], createdAt: 5 },
    'plans/p1/cards/A1-h2m': { slot: 'A1', dir: 'h2m', from: 'host', to: 'amy', status: 'sent', sentAt: '2026-12-09' },
    'plans/p1/cards/B2-h2m': { slot: 'B2', dir: 'h2m', from: 'host', to: 'amy', status: 'sent', sentAt: '2026-12-09' },
    'plans/p1/cards/A3-h2m': { slot: 'A3', dir: 'h2m', from: 'host', to: 'bob', status: 'sent', sentAt: '2026-12-09' },
    'plans/p1/cards/A1-m2h': { slot: 'A1', dir: 'm2h', from: 'amy', to: 'host', status: 'received', receivedAt: '2026-12-14', receivedPhotoId: 'ph1', message: '好可愛' },
    'plans/p1/photos/ph1': { dataUrl: 'data:image/jpeg;base64,QUJD' },
  });
  sent = [];
  deps = { db, auth, send: async (m) => { sent.push(m); }, baseUrl: 'https://example.test' };
});

describe('email 通知', () => {
  it('報名：寄給主揪，同一次報名只寄一次', async () => {
    expect((await handleNotify('amy', { type: 'signup', planId: 'p1' }, deps)).results).toEqual(['sent']);
    expect(sent[0].to).toBe('host@example.com');
    expect(sent[0].subject).toBe('【幻片】amy 報名了「聖誕換片」：A1、B2');
    expect(sent[0].text).toContain('https://example.test/#/p/p1');
    expect((await handleNotify('amy', { type: 'signup', planId: 'p1' }, deps)).results).toEqual(['duplicate']);
    expect(sent).toHaveLength(1);
  });

  it('沒報名的人不能叫伺服器寄報名信', async () => {
    await expect(handleNotify('bob', { type: 'signup', planId: 'p1' }, deps)).rejects.toThrow('no-entry');
  });

  it('批次寄出：同一位收件人合成一封，不同人各一封', async () => {
    const r = await handleNotify('host', { type: 'sent', planId: 'p1', cards: ['A1-h2m', 'B2-h2m', 'A3-h2m'] }, deps);
    expect(r.results).toEqual(['sent', 'sent']);
    expect(sent.map((m) => m.to).sort()).toEqual(['amy@example.com', 'bob@example.com']);
    expect(sent.find((m) => m.to === 'amy@example.com').subject).toBe('【幻片】hostie 已經寄出給你了（A1、B2）');
  });

  it('不能替別人回報寄出', async () => {
    await expect(handleNotify('amy', { type: 'sent', planId: 'p1', cards: ['A1-h2m'] }, deps)).rejects.toThrow('not-yours');
  });

  it('收到：寄給寄件人，附照片和留言', async () => {
    await handleNotify('host', { type: 'received', planId: 'p1', card: 'A1-m2h' }, deps);
    expect(sent[0].to).toBe('amy@example.com');
    expect(sent[0].text).toContain('對方說：「好可愛」');
    expect(sent[0].attachments).toEqual([{ filename: 'A1.jpg', content: 'QUJD' }]);
  });

  it('關掉通知就不寄', async () => {
    db.store.set('privates/host', { notify: { signup: false } });
    expect((await handleNotify('amy', { type: 'signup', planId: 'p1' }, deps)).results).toEqual(['opted-out']);
    expect(sent).toHaveLength(0);
  });

  it('寄信失敗時可以重寄', async () => {
    deps.send = async () => { throw new Error('boom'); };
    await expect(handleNotify('amy', { type: 'signup', planId: 'p1' }, deps)).rejects.toThrow('boom');
    deps.send = async (m) => { sent.push(m); };
    expect((await handleNotify('amy', { type: 'signup', planId: 'p1' }, deps)).results).toEqual(['sent']);
  });

  it('擋掉奇怪的輸入', async () => {
    await expect(handleNotify('amy', { type: 'hack', planId: 'p1' }, deps)).rejects.toThrow('bad-type');
    await expect(handleNotify('amy', { type: 'signup', planId: '../x' }, deps)).rejects.toThrow('bad-plan');
    await expect(handleNotify('host', { type: 'sent', planId: 'p1', cards: ['../../x'] }, deps)).rejects.toThrow('bad-cards');
  });

  it('信件內容會跳脫 HTML、預設通知全開', () => {
    const m = buildMail('received', { plan: { title: '<b>x</b>' }, who: 'a', slots: ['A1'], date: '2026-12-01', message: '<script>' }, 'https://e.test');
    expect(m.html).not.toContain('<script>');
    expect(m.html).toContain('&lt;b&gt;');
    expect(wantsMail(null, 'sent')).toBe(true);
    expect(wantsMail({ notify: { sent: false } }, 'sent')).toBe(false);
  });
});
