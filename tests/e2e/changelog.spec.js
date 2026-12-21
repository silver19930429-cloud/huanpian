// 頁尾「更新紀錄」：沒登入也能看，頁尾順序是 意見回饋／更新紀錄／贊助幻片
import { test, expect } from '@playwright/test';

const SHOTS = process.env.SHOTS_DIR;
test.use(SHOTS ? { deviceScaleFactor: 2 } : {});

test('頁尾更新紀錄頁', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?demo=1#/');
  const footer = page.locator('.hp-footer');
  await expect(footer.getByRole('link')).toHaveText(['意見回饋', '更新紀錄', '贊助幻片']);
  if (SHOTS) await footer.screenshot({ path: `${SHOTS}/${test.info().project.name}-footer.png` });

  await footer.getByRole('link', { name: '更新紀錄' }).click();
  await expect(page).toHaveURL(/#\/changelog$/);
  await expect(page.getByRole('heading', { name: '更新紀錄', level: 1 })).toBeVisible();
  const days = page.locator('.hp-changelog__day');
  expect(await days.count()).toBeGreaterThan(0);
  await expect(days.first().locator('li').first()).toBeVisible();
  // 手機 375px 不可以橫向捲動
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  if (SHOTS) { await page.evaluate(() => document.fonts.ready); await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-changelog.png`, fullPage: true }); }
  expect(errors).toEqual([]);
});
