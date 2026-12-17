// 加到裝置主畫面：依瀏覽器顯示不同步驟（做法同教練點點名）
import { test, expect } from '@playwright/test';

const SHOTS = process.env.SHOTS_DIR;
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

test('有 manifest 和圖示', async ({ request }) => {
  const res = await request.get('/manifest.webmanifest');
  expect(res.ok()).toBeTruthy();
  const m = await res.json();
  expect(m.short_name).toBe('幻片');
  expect(m.display).toBe('standalone');
  for (const icon of m.icons) expect((await request.get(`/${icon.src}`)).ok()).toBeTruthy();
});

test.describe('iPhone Safari', () => {
  test.use({ userAgent: IPHONE });
  test('首頁按鈕 → iPhone 步驟', async ({ page }) => {
    await page.goto('/?demo=1#/');
    await page.getByRole('button', { name: '加到裝置主畫面' }).click();
    const dlg = page.getByRole('dialog');
    await expect(dlg.getByRole('heading', { name: '加到 iPhone 主畫面' })).toBeVisible();
    await expect(dlg.locator('.hp-a2h__steps li')).toHaveCount(3);
    await expect(dlg.locator('.hp-a2h__app img')).toHaveJSProperty('naturalWidth', 192);
    if (SHOTS) { await page.evaluate(() => document.fonts.ready); await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-a2h-ios.png` }); }
    await dlg.getByRole('button', { name: '知道了' }).click();
    await expect(dlg).toHaveCount(0);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe('LINE 內建瀏覽器', () => {
  test.use({ userAgent: `${IPHONE} Line/14.0.0` });
  test('先請使用者改用瀏覽器打開', async ({ page }) => {
    await page.goto('/?demo=1#/');
    await page.getByRole('button', { name: '加到裝置主畫面' }).click();
    const link = page.getByRole('dialog').getByRole('link', { name: '用瀏覽器打開' });
    await expect(link).toHaveAttribute('href', /openExternalBrowser=1/);
    await expect(link).toHaveAttribute('href', /addhome=1/);
    if (SHOTS) { await page.evaluate(() => document.fonts.ready); await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-a2h-line.png` }); }
  });
});

test.describe('從 LINE 跳出來之後', () => {
  test.use({ userAgent: IPHONE });
  test('網址帶 addhome=1 會自動打開步驟，並把參數拿掉', async ({ page }) => {
    await page.goto('/?demo=1&openExternalBrowser=1&addhome=1#/');
    await expect(page.getByRole('dialog').getByRole('heading', { name: '加到 iPhone 主畫面' })).toBeVisible();
    expect(page.url()).not.toContain('addhome');
    expect(page.url()).toContain('demo=1');
  });
});

test('電腦版步驟', async ({ page }) => {
  await page.goto('/?demo=1#/');
  await page.getByRole('button', { name: '加到裝置主畫面' }).click();
  // Chrome 可能已經給了一鍵安裝，也可能顯示圖解步驟，兩種都可以
  await expect(page.getByRole('dialog').getByRole('heading', { name: /做成電腦上的小工具|加到裝置主畫面/ })).toBeVisible();
});
