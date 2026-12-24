// 下拉重新整理：只在從主畫面打開（PWA）時出現
import { test, expect } from '@playwright/test';

const SHOTS = process.env.SHOTS_DIR;

/** 打開網站，等畫面出來（下拉功能這時才掛上去） */
async function open(page, path = '/') {
  await page.goto(`/?demo=1#${path}`);
  await expect(page.locator('.hp-main > *').first()).toBeVisible();
}

/** 在頁面頂端用手指往下拉 dy px（不放開） */
async function drag(page, dy) {
  await page.evaluate((dy) => {
    const t = (y) => new Touch({ identifier: 1, target: document.body, clientX: 180, clientY: y });
    document.body.dispatchEvent(new TouchEvent('touchstart', { touches: [t(100)], bubbles: true, cancelable: true }));
    for (let y = 100; y <= 100 + dy; y += 20) document.body.dispatchEvent(new TouchEvent('touchmove', { touches: [t(y)], bubbles: true, cancelable: true }));
  }, dy);
}
const release = (page) => page.evaluate(() => document.body.dispatchEvent(new TouchEvent('touchend', { touches: [], bubbles: true, cancelable: true })));

test.describe('從主畫面打開', () => {
  test.use({ deviceScaleFactor: 2 }); // 截圖清楚一點
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', '手機才有手指拉');
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true }));
  });

  test('拉不夠：放開就收回，不會重新整理', async ({ page }) => {
    await open(page);
    await page.evaluate(() => { window.__notReloaded = true; });
    await drag(page, 80);
    await expect(page.locator('.hp-ptr')).toHaveAttribute('data-state', 'pull');
    await expect(page.locator('.hp-ptr')).toHaveText('往下拉重新整理');
    await release(page);
    await expect(page.locator('.hp-ptr')).toHaveAttribute('data-state', 'idle');
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => window.__notReloaded)).toBe(true);
  });

  test('拉夠了放開 → 重新整理', async ({ page }) => {
    await open(page, '/explore');
    await page.evaluate(() => { window.__notReloaded = true; });
    await drag(page, 160);
    await expect(page.locator('.hp-ptr')).toHaveText('放開重新整理');
    if (SHOTS) { await page.evaluate(() => document.fonts.ready); await page.screenshot({ path: `${SHOTS}/mobile-下拉-放開重新整理.png` }); }
    await release(page);
    await expect(page.locator('.hp-ptr')).toHaveText('重新整理中…');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/mobile-下拉-重新整理中.png` });
    await page.waitForFunction(() => !window.__notReloaded);
    await expect(page).toHaveURL(/#\/explore/); // 還在同一頁
  });

  test('畫面往下捲了就不會觸發', async ({ page }) => {
    await open(page);
    await page.evaluate(() => window.scrollTo(0, 200));
    await drag(page, 160);
    await expect(page.locator('.hp-ptr')).not.toHaveAttribute('data-state', /pull|ready/);
  });
});

test('一般瀏覽器不加（瀏覽器自己就有）', async ({ page }) => {
  await page.goto('/?demo=1#/');
  await expect(page.locator('#app')).not.toBeEmpty();
  await expect(page.locator('.hp-ptr')).toHaveCount(0);
});
