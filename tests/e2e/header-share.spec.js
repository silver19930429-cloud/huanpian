// 頁首和底部選單的大小、計畫頁的「分享」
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
const shared = (page) => page.evaluate(() => window.shared);

test('計畫頁右上角可以分享；私人計畫只有主揪看得到；離開計畫頁就不見', async ({ page }) => {
  await page.addInitScript(() => { navigator.share = async (x) => { window.shared = x; }; });
  const btn = page.getByRole('button', { name: '分享', exact: true });
  await setup(page, 'hostie');
  const priv = await newPlan(page, { title: '私人的', priv: true });
  await expect(btn).toBeVisible();
  const url = await newPlan(page, { title: '秋天的明信片' });
  await btn.click();
  expect(await shared(page)).toEqual({ title: '秋天的明信片', url: url.replace('?demo=1', '') });
  await shot(page, '計畫頁-分享');
  // 重畫之後還是只有一顆
  await page.getByRole('button', { name: '提早截止報名' }).click();
  await expect(page.getByRole('button', { name: '重新開放報名' })).toBeVisible();
  await expect(btn).toHaveCount(1);
  await page.getByRole('link', { name: '我的計畫' }).click();
  await expect(page.getByRole('heading', { name: '我的計畫' })).toBeVisible();
  await expect(btn).toHaveCount(0);

  await setup(page, 'amy');
  await page.goto(priv);
  await expect(page.getByRole('heading', { name: '私人的' })).toBeVisible();
  await expect(btn).toHaveCount(0);
  await page.goto(url);
  await expect(btn).toBeVisible();
  // 沒登入：選單和分享都在頁首，要放得下
  await page.getByRole('button', { name: '換一個身分' }).click();
  await page.goto(url);
  await expect(btn).toBeVisible();
  await shot(page, '沒登入-分享');
  expect(await page.evaluate(() => document.querySelector('.hp-header').offsetHeight)).toBeLessThanOrEqual(54);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('不能用系統分享時改成複製連結', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.share = undefined;
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (x) => { window.shared = x; } } });
  });
  await setup(page, 'hostie');
  const url = await newPlan(page);
  await page.getByRole('button', { name: '分享', exact: true }).click();
  await expect(page.getByText('已複製連結')).toBeVisible();
  expect(await shared(page)).toBe(url.replace('?demo=1', ''));
});

test('底部選單避開 iPhone、安卓最下面的橫條', async ({ page }) => {
  test.skip(test.info().project.name !== 'mobile', '底部選單只有手機有');
  await setup(page, 'hostie');
  const gap = () => page.evaluate(() => window.innerHeight - document.querySelector('.hp-nav__label').getBoundingClientRect().bottom);
  expect(await gap()).toBeGreaterThanOrEqual(10);
  await shot(page, '底部選單-沒有橫條');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: 34, bottomMax: 34 } });
  await expect.poll(gap).toBeGreaterThanOrEqual(34);
  await shot(page, '底部選單-有橫條');
  // 安卓手勢橫條約 24px；網址列出現時 inset 會變 0，選單高度要不變
  const height = () => page.evaluate(() => document.querySelector('.hp-nav').offsetHeight);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: 24, bottomMax: 24 } });
  await expect.poll(height).toBe(77);
  expect(await gap()).toBeGreaterThanOrEqual(24);
  await shot(page, '底部選單-安卓');
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: 0, bottomMax: 24 } });
  await page.waitForTimeout(200);
  expect(await height()).toBe(77);
});
