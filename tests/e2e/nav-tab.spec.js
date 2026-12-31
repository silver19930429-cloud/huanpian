// 選單標出現在在哪裡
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

test('別人的公開計畫亮「公開計畫」，自己的和參加的亮「我的計畫」，私人的都不亮', async ({ page }) => {
  const now = page.locator('.hp-nav [aria-current="page"]');
  const back = page.getByRole('link', { name: '← 公開計畫' });
  await setup(page, 'hostie');
  const priv = await newPlan(page, { title: '私人的', priv: true });
  const url = await newPlan(page, { title: '公開的' });
  await expect(now).toHaveText('我的計畫');
  await expect(back).toHaveCount(0);

  await setup(page, 'amy');
  await page.goto(priv);
  await expect(page.getByRole('heading', { name: '私人的' })).toBeVisible();
  await expect(now).toHaveCount(0);
  await expect(back).toHaveCount(0);
  await page.goto(url);
  await expect(now).toHaveText('公開計畫');
  await shot(page, '別人的公開計畫');
  await back.click();
  await expect(page.getByRole('heading', { name: '公開計畫' })).toBeVisible();
  await page.goBack();
  await page.getByLabel(/^A 款/).check();
  await page.getByRole('button', { name: '確認報名' }).click();
  await expect(page.getByRole('heading', { name: '你已報名：A1' })).toBeVisible();
  await expect(now).toHaveText('我的計畫');
  await page.getByRole('link', { name: /收片相簿/ }).click();
  await expect(page.getByRole('heading', { name: '收片相簿' })).toBeVisible();
  await expect(now).toHaveText('我的計畫');

  // 沒登入
  await page.getByRole('button', { name: '換一個身分' }).click();
  await page.goto(url);
  await expect(back).toBeVisible();
});
