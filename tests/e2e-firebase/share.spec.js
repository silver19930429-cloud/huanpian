// 分享連結 /p/代號：社群抓得到計畫名稱和圖片，人點開會到計畫頁
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const IMG = fileURLToPath(new URL('../e2e/fixtures/postcard.jpg', import.meta.url));
const DOCS = 'http://127.0.0.1:8080/v1/projects/demo-huanpian/databases/(default)/documents';
const str = (stringValue) => ({ stringValue });

test('分享連結：預覽有計畫名稱和圖片，點開到計畫頁', async ({ page, request }) => {
  const id = `share${Date.now().toString(36)}`;
  const jpg = readFileSync(IMG);
  const put = (path, fields) => request.patch(`${DOCS}/${path}`, { headers: { Authorization: 'Bearer owner' }, data: { fields } });
  expect((await put(`plans/${id}`, {
    title: str('分享預覽換片'), hostUid: str('u_x'), hostHandle: str('hostie'), visibility: str('public'), description: str(''),
    closed: { booleanValue: false }, sendBy: str('2099-01-31'), signupCloseDate: { nullValue: null }, createdAt: { integerValue: '1' },
    styles: { arrayValue: { values: [{ mapValue: { fields: { code: str('A'), name: str(''), quantity: { integerValue: '3' } } } }] } },
  })).ok()).toBe(true);
  expect((await put(`plans/${id}/images/A`, { dataUrl: str(`data:image/jpeg;base64,${jpg.toString('base64')}`) })).ok()).toBe(true);

  const html = await (await request.get(`/p/${id}`)).text();
  expect(html).toContain('property="og:title" content="分享預覽換片"');
  const url = /property="og:image" content="([^"]+)"/.exec(html)[1];
  const img = await request.get(url);
  expect(img.headers()['content-type']).toBe('image/jpeg');
  expect((await img.body()).equals(jpg)).toBe(true);

  await page.goto(`/p/${id}`);
  await expect(page).toHaveURL(new RegExp(`/#/p/${id}$`));
  await expect(page.getByRole('heading', { name: '分享預覽換片' })).toBeVisible();

  // 找不到的計畫：預設圖，一樣會進網站
  const none = await (await request.get('/p/nope')).text();
  expect(none).toContain('/og.jpg');
});
