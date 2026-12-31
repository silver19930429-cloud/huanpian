// 計畫頁：「我要報名」固定在畫面下方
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

test('表單還在下面時出現，按了捲到表單；主揪和已報名的人看不到', async ({ page }) => {
  await setup(page, 'hostie');
  const url = await newPlan(page, { styles: 8 });
  const bar = page.locator('.hp-signup-bar');
  await expect(bar).toHaveCount(0);

  await setup(page, 'amy');
  await page.goto(url);
  await expect(bar).toBeVisible();
  // 提示訊息在按鈕上面，不疊在一起
  await expect.poll(() => page.evaluate(() => document.querySelector('.hp-signup-bar').getBoundingClientRect().top
    - document.querySelector('.hp-toast').getBoundingClientRect().bottom)).toBeGreaterThanOrEqual(0);
  await shot(page, '固定報名按鈕');
  await bar.getByRole('button', { name: '我要報名' }).click();
  await expect(page.getByRole('heading', { name: '報名', exact: true })).toBeInViewport();
  await expect(bar).toBeHidden();
  // 捲過表單、看頁尾時也不擋
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(bar).toBeHidden();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  await page.getByLabel(/^A 款/).check();
  await page.getByRole('button', { name: '確認報名' }).click();
  await expect(page.getByRole('heading', { name: '你已報名：A1' })).toBeVisible();
  await expect(bar).toHaveCount(0);

  // 沒登入也有，捲到「登入後報名」；截止後就沒有
  await page.getByRole('button', { name: '換一個身分' }).click();
  await page.goto(url);
  await bar.getByRole('button', { name: '我要報名' }).click();
  await expect(page.getByRole('link', { name: '登入後報名' })).toBeInViewport();
  await login(page, 'hostie');
  await page.goto(url);
  await page.getByRole('button', { name: '提早截止報名' }).click();
  await login(page, 'amy');
  await page.getByRole('button', { name: '換一個身分' }).click();
  await page.goto(url);
  await expect(page.getByText('報名已截止。')).toBeVisible();
  await expect(bar).toHaveCount(0);
});
