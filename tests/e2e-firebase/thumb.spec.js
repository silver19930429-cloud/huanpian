// 公開計畫列表用小縮圖：開團就有、換圖跟著換、舊計畫先用原圖，主揪打開時補上
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const IMG = fileURLToPath(new URL('../../public/icon-512.png', import.meta.url));
const IMG2 = fileURLToPath(new URL('../e2e/fixtures/postcard.jpg', import.meta.url));
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-huanpian/accounts';
const DB = 'http://127.0.0.1:8080/v1/projects/demo-huanpian/databases/(default)/documents';
const admin = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };

/** 某計畫存的圖 { A: dataUrl, 'A-thumb': dataUrl } */
async function images(planId) {
  const { documents = [] } = await (await fetch(`${DB}/plans/${planId}/images`, { headers: admin })).json();
  return Object.fromEntries(documents.map((d) => [d.name.split('/').pop(), d.fields.dataUrl.stringValue]));
}

test('小縮圖：開團、換圖、換第一款、舊計畫補上', async ({ page, browser }) => {
  const run = Date.now().toString(36);
  const title = `縮圖${run}`;
  await page.goto('/#/login?next=%2Fme');
  await page.getByRole('button', { name: '還沒有帳號？註冊' }).click();
  await page.getByLabel('Email').fill(`thumb-${run}@example.com`);
  await page.getByLabel('密碼').fill('secret123');
  await page.locator('form').getByRole('button', { name: '註冊' }).click();
  await expect(page.getByRole('heading', { name: '請驗證你的 Email' })).toBeVisible();
  const { userInfo } = await (await fetch(`${AUTH}:query`, { method: 'POST', headers: admin, body: '{}' })).json();
  const { localId } = userInfo.find((u) => u.email === `thumb-${run}@example.com`);
  await fetch(`${AUTH}:update`, { method: 'POST', headers: admin, body: JSON.stringify({ localId, emailVerified: true }) });
  await page.getByRole('button', { name: '我已經點了驗證連結' }).click();
  await page.getByLabel('ID', { exact: true }).fill(`th_${run}`);
  await page.getByRole('button', { name: '設定 ID' }).click();
  await expect(page.locator('.hp-id')).toHaveText(`th_${run}`);
  await page.getByLabel('收件人姓名').fill('縮圖');
  await page.getByLabel('郵遞區號').fill('100');
  await page.getByLabel('地址', { exact: true }).fill('台北市');
  await page.getByRole('button', { name: '儲存收件資料' }).click();
  await expect(page.getByText('已儲存')).toBeVisible();

  // 開團：小縮圖一起存，比原圖小
  await page.getByRole('link', { name: '開新計畫' }).click();
  await page.getByLabel('計畫名稱').fill(title);
  await page.getByRole('radio', { name: /^公開/ }).check();
  await page.locator('input[type=file]').setInputFiles(IMG);
  await expect(page.locator('.hp-style__img img')).toBeVisible();
  await page.getByRole('button', { name: '送出計畫' }).click();
  await expect(page.locator('.hp-postcard img')).toBeVisible();
  const id = page.url().split('/p/')[1];
  const first = await images(id);
  expect(Object.keys(first).sort()).toEqual(['A', 'A-thumb']);
  expect(first['A-thumb'].length).toBeLessThan(first.A.length);
  // 計畫頁用原圖
  await expect(page.locator('.hp-postcard img')).toHaveAttribute('src', first.A);

  // 訪客在公開計畫看到的是小縮圖
  const visitor = async () => {
    const ctx = await browser.newContext();
    const p = await ctx.newPage();
    await p.goto('/#/explore');
    const src = await p.locator('.hp-plan-card', { hasText: title }).locator('img').getAttribute('src');
    await ctx.close();
    return src;
  };
  expect(await visitor()).toBe(first['A-thumb']);

  // 換圖：小縮圖跟著換
  await page.getByRole('button', { name: '編輯計畫內容' }).click();
  await page.getByLabel('換 A 款的圖').setInputFiles(IMG2);
  await expect(page.getByAltText('A 款新的圖')).toBeVisible();
  await page.getByRole('button', { name: '＋ 再加一款' }).click();
  await page.getByLabel('選 B 款的圖').setInputFiles(IMG);
  await expect(page.getByAltText('B 款新的圖')).toBeVisible();
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.locator('.hp-postcard img')).toHaveCount(2);
  const second = await images(id);
  expect(Object.keys(second).sort()).toEqual(['A', 'A-thumb', 'B']);
  expect(second['A-thumb']).not.toBe(first['A-thumb']);

  // 刪掉 A：換 B 當第一款，A 的小縮圖刪掉、B 的補上
  await page.getByRole('button', { name: '編輯計畫內容' }).click();
  await page.getByRole('button', { name: '刪除這款' }).first().click();
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.locator('.hp-postcard img')).toHaveCount(1);
  await expect.poll(async () => Object.keys(await images(id)).sort()).toEqual(['B', 'B-thumb']);

  // 舊計畫（沒有小縮圖）：訪客看到原圖，不會是空的；主揪打開公開計畫就補上
  await fetch(`${DB}/plans/${id}/images/B-thumb`, { method: 'DELETE', headers: admin });
  expect(await visitor()).toBe(second.B);
  expect(Object.keys(await images(id))).toEqual(['B']);
  await page.goto('/#/explore');
  await page.reload();
  await expect(page.locator('.hp-plan-card', { hasText: title }).locator('img')).toBeVisible();
  await expect.poll(async () => Object.keys(await images(id)).sort()).toEqual(['B', 'B-thumb']);
});
