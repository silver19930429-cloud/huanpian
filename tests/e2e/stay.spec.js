// 按完按鈕後畫面留在原位，不跳回頁首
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

const top = (loc) => loc.evaluate((el) => el.getBoundingClientRect().top);

test('延期、確認收到、公開／私人：做完後那一塊還在畫面上，不會跳回頁首', async ({ page }) => {
  await setup(page, 'hostie');
  const url = await newPlan(page, { styles: 2 });
  await join(page, url, 'amy', ['A', 'B']);

  const row = page.locator('[data-card="B1-m2h"]');
  await row.getByRole('button', { name: '延期 2 週' }).scrollIntoViewIfNeeded();
  await row.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 300));
  const before = await top(row);
  await row.getByRole('button', { name: '延期 2 週' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '延期' }).click();
  await expect(page.getByText('已延期 2 週')).toBeVisible();
  await expect.poll(async () => Math.abs((await top(row)) - before)).toBeLessThan(3);
  await shot(page, '延期後');

  // 確認收到：表單很長，收起來後那一列還看得到，已經變成「已收到」
  const got = page.locator('[data-card="A1-h2m"]');
  await got.getByRole('button', { name: '收到了' }).click();
  await got.getByRole('button', { name: '確認收到' }).click();
  await expect(got).toContainText('已收到');
  await expect(got).toBeInViewport();

  // 主揪改公開／私人
  await login(page, 'hostie');
  await page.goto(url);
  const btn = page.getByRole('button', { name: '改成私人' });
  await btn.scrollIntoViewIfNeeded();
  const y = await page.evaluate(() => window.scrollY);
  await btn.click();
  await expect(page.getByRole('button', { name: '改成公開' })).toBeInViewport();
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - y)).toBeLessThan(60);
});

test('重畫到一半換頁：不會把舊的那頁蓋上去', async ({ page }) => {
  await setup(page, 'hostie');
  await newPlan(page);
  await page.evaluate(() => {
    [...document.querySelectorAll('button')].find((b) => b.textContent === '改成私人').click();
    window.location.hash = '#/notices';
  });
  await expect(page.getByRole('heading', { name: '通知' })).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.getByRole('heading', { name: '通知' })).toBeVisible();
  await expect(page.locator('main')).toHaveCount(1);
});
