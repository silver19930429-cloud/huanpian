// 手指按得到：文字按鈕、勾選列、頁尾連結至少 44px 高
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

test('計畫頁和開新計畫，可以按的東西都有 44px 高（小按鈕 40px）', async ({ page }) => {
  const small = () => page.evaluate(() => [...document.querySelectorAll('.hp-linkbtn, .hp-check, .hp-footer a, .hp-segment__btn')]
    .filter((e) => e.offsetParent && !e.closest('.hp-demo'))
    .map((e) => [e.textContent.trim().slice(0, 12), Math.round(e.getBoundingClientRect().height)]).filter(([, ht]) => ht < 44));
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await setup(page, 'hostie');
  await page.goto('/?demo=1#/new');
  await page.getByText('更多設定（選填）').click();
  expect(await small()).toEqual([]);
  const url = await newPlan(page, { styles: 2 });
  await join(page, url, 'amy', ['A', 'B']);
  await page.locator('.hp-donelist li', { hasText: 'A1' }).getByRole('button', { name: '收到了' }).click();
  await page.getByLabel(/拍一張收到的明信片/).setInputFiles(IMG);
  await expect(page.locator('.hp-photo-pick__preview img')).toBeVisible();
  await page.getByRole('button', { name: '確認收到' }).click();
  await expect(page.getByRole('button', { name: '看照片' })).toBeVisible();
  expect(await small()).toEqual([]);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: '看照片' }).scrollIntoViewIfNeeded();
  await shot(page, '看照片');
  await page.locator('.hp-overview').scrollIntoViewIfNeeded();
  await shot(page, '總表和頁尾');
  await login(page, 'hostie');
  await page.goto(url);
  expect(await small()).toEqual([]);
  expect(await overflow()).toBeLessThanOrEqual(0);
});
