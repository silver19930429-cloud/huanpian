import { describe, it, expect } from 'vitest';
import { fakeDb } from './fakeDb.js';
import { shareDesc, shareHtml, readPlan, readImage, baseUrl } from '../../api/_lib/share.js';

const plan = {
  title: '澎湖手繪換片', hostHandle: 'hostie', hostUid: 'u1', visibility: 'public', sendBy: '2027-01-31',
  signupCloseDate: null, styles: [{ code: 'A', quantity: 3 }],
};
const jpg = 'data:image/jpeg;base64,' + Buffer.from('big').toString('base64');
const small = 'data:image/jpeg;base64,' + Buffer.from('small').toString('base64');

describe('分享連結預覽', () => {
  it('說明寫類別、玩法、主揪、期限', () => {
    expect(shareDesc(plan)).toBe('明信片交換・主揪 hostie・額滿為止・1/31 前寄出');
    expect(shareDesc({ ...plan, kind: 'blind', signupCloseDate: '2027-01-10' })).toBe('明信片交換（盲片交換）・主揪 hostie・報名到 1/10・1/31 前寄出');
    expect(shareDesc({ ...plan, kind: 'gift', category: 'card' })).toBe('卡片贈送・主揪 hostie・額滿為止・1/31 前寄出');
  });

  it('頁面有計畫自己的名稱、圖片，並轉到計畫頁', () => {
    const html = shareHtml('abc', plan, 'https://huanpian.tw');
    expect(html).toContain('property="og:title" content="澎湖手繪換片"');
    expect(html).toContain('content="https://huanpian.tw/api/share-image?id=abc"');
    expect(html).toContain('property="og:url" content="https://huanpian.tw/p/abc"');
    expect(html).toContain("'#/p/abc'");
    expect(html).not.toContain('noindex');
  });

  it('私人計畫不給搜尋引擎收錄', () => {
    expect(shareHtml('abc', { ...plan, visibility: 'private' }, 'https://x')).toContain('noindex');
  });

  it('計畫名稱裡的 HTML 會變成一般文字', () => {
    const html = shareHtml('abc', { ...plan, title: '"><script>alert(1)</script>' }, 'https://x');
    expect(html).not.toContain('<script>alert');
    expect(html.match(/<script>/g)).toHaveLength(1);
  });

  it('找不到計畫、代號不合法：用網站介紹，代號不會寫進頁面', async () => {
    const db = fakeDb({ 'plans/abc': plan });
    expect(await readPlan(db, 'abc')).toEqual(plan);
    expect(await readPlan(db, 'nope')).toBeNull();
    expect(await readPlan(db, "a'/b")).toBeNull();
    const html = shareHtml("a';alert(1)//", null, 'https://x');
    expect(html).toContain('https://x/og.jpg');
    expect(html).not.toContain('alert(1)');
  });

  it('圖片用第一款原圖，沒有才用小縮圖；盲片和奇怪的格式不給', async () => {
    const read = async (d) => (await readImage(fakeDb(d), 'abc'))?.body.toString() ?? null;
    expect(await read({ 'plans/abc': plan, 'plans/abc/images/A': { dataUrl: jpg }, 'plans/abc/images/A-thumb': { dataUrl: small } })).toBe('big');
    expect(await read({ 'plans/abc': plan, 'plans/abc/images/A-thumb': { dataUrl: small } })).toBe('small');
    expect(await read({ 'plans/abc': { ...plan, kind: 'blind' }, 'plans/abc/images/A': { dataUrl: jpg } })).toBeNull();
    expect(await read({ 'plans/abc': plan, 'plans/abc/images/A': { dataUrl: 'data:text/html;base64,AAAA' } })).toBeNull();
    expect(await read({})).toBeNull();
  });

  it('網址：測試用目前主機，主機怪怪的就用正式網域', () => {
    expect(baseUrl({ headers: { host: '127.0.0.1:5198' } }, 'https://huanpian.tw')).toBe('http://127.0.0.1:5198');
    expect(baseUrl({ headers: { host: 'x"y' } }, 'https://huanpian.tw')).toBe('https://huanpian.tw');
  });
});
