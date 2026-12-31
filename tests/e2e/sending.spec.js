// 送出時按鈕顯示「傳送中…」
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const IMG = fileURLToPath(new URL('./fixtures/postcard.jpg', import.meta.url));
const SHOTS = process.env.SHOTS_DIR;
const shot = async (page, name) => {
  if (!SHOTS) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png` });
};

/** 登入並設定好 ID 和收件資料（展示模式） */
async function login(page, handle) {
  const swap = page.getByRole('button', { name: '換一個身分' });
  if (await swap.count()) await swap.click();
  else await page.goto('/?demo=1#/login');
  await page.getByLabel('Email').fill(`${handle}@example.com`);
  await page.getByLabel('密碼').fill('secret123');
  await page.locator('form').getByRole('button', { name: '登入' }).click();
  await expect(page.getByRole('link', { name: '開新計畫' }).first()).toBeVisible();
}
async function setup(page, handle) {
  await login(page, handle);
  await page.getByLabel('ID', { exact: true }).fill(handle);
  await page.getByRole('button', { name: '設定 ID' }).click();
  await page.getByLabel('收件人姓名').fill(handle);
  await page.getByLabel('郵遞區號').fill('100');
  await page.getByLabel('地址', { exact: true }).fill(`${handle} 路 1 號`);
  await page.getByRole('button', { name: '儲存收件資料' }).click();
  await expect(page.getByText('已儲存')).toBeVisible();
}
/** 開一個計畫，回傳網址 */
async function newPlan(page, { title = '測試計畫', styles = 1, priv = false, write = false } = {}) {
  await page.goto('/?demo=1#/new');
  await page.getByLabel('計畫名稱').fill(title);
  if (priv) await page.getByLabel(/^私人/).check();
  if (write) await page.getByText('代寫片', { exact: true }).first().click();
  for (let i = 1; i < styles; i += 1) await page.getByRole('button', { name: '＋ 再加一款' }).click();
  for (let i = 0; i < styles; i += 1) await page.locator('input[type=file]').nth(i).setInputFiles(IMG);
  await expect(page.locator('.hp-style__img img')).toHaveCount(styles);
  for (let i = 0; i < styles; i += 1) await page.getByLabel('數量').nth(i).fill('3');
  await page.getByRole('button', { name: '送出計畫' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  return page.url();
}
async function join(page, url, handle, codes = ['A']) {
  await setup(page, handle);
  await page.goto(url);
  for (const c of codes) await page.getByLabel(new RegExp(`^${c} 款`)).check();
  await page.getByRole('button', { name: '確認報名' }).click();
  await expect(page.getByRole('heading', { name: /你已報名/ })).toBeVisible();
}

/** 讓下一次讀資料失敗一次（會變成「請先登入」），用來看失敗後按鈕有沒有變回來 */
const failOnce = (page) => page.evaluate(() => {
  const real = Storage.prototype.getItem;
  Storage.prototype.getItem = function fail() { Storage.prototype.getItem = real; throw new Error('讀不到'); };
});
/** 記下按鈕按下去之後出現過的文字 */
const watch = (button) => button.evaluate((el) => {
  window.seen = [];
  new MutationObserver(() => window.seen.push([el.textContent, el.disabled])).observe(el, { childList: true, characterData: true, subtree: true });
});
const seen = (page) => page.evaluate(() => window.seen);

test('報名、回報寄出、確認收到：傳送時換文字，失敗會變回來', async ({ page }) => {
  await setup(page, 'hostie');
  const url = await newPlan(page);
  await setup(page, 'amy');
  await page.goto(url);
  for (const [name, prepare] of [
    ['確認報名', async () => {}],
    ['回報寄出（1 張）', async () => {
      await page.getByLabel(/^A1 寄給/).check();
      await page.getByLabel(/附一張寄出的照片/).setInputFiles(IMG);
      await expect(page.locator('.hp-photo-pick__preview img')).toBeVisible();
    }],
    ['確認收到', async () => { await page.getByRole('button', { name: '收到了' }).click(); }],
  ]) {
    await prepare();
    const btn = page.getByRole('button', { name });
    await expect(btn).toBeEnabled();
    await watch(btn);
    await failOnce(page);
    await btn.click();
    await expect(page.locator('.hp-toast--error')).toBeVisible();
    expect((await seen(page))[0][0]).toBe('傳送中…');
    await expect(btn).toBeEnabled();
    await btn.click();
    await expect(btn).toHaveCount(0);
  }
});
