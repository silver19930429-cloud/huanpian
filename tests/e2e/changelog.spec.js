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

test('站長在站長頁寫、改、刪更新紀錄', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name) => { if (SHOTS) { await page.evaluate(() => { document.getElementById('hp-toast')?.remove(); return document.fonts.ready; }); await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png`, fullPage: true }); } };
  await page.goto('/?demo=1#/login?next=%2Fadmin');
  await page.getByLabel('Email').fill('admin@example.com');
  await page.getByLabel('密碼').fill('secret123');
  await page.locator('form').getByRole('button', { name: '登入' }).click();
  await expect(page.getByRole('heading', { name: '站長頁' })).toBeVisible();

  const section = page.locator('.hp-changelog-admin');
  const form = section.locator('form');
  await expect(form.getByRole('heading', { name: '寫更新紀錄' })).toBeVisible();
  await expect(section.locator('.hp-changelog__day')).toHaveCount(1); // 內建的 12/21
  await form.getByLabel('標題', { exact: true }).fill('幻片小更新｜站長頁可以寫更新紀錄了');
  await form.getByLabel('內容', { exact: true }).fill('站長頁直接寫更新紀錄，手機也能用。\n\n其他小修正：按鈕更好按了。');
  await shot('admin-changelog');
  await form.getByRole('button', { name: '發佈更新紀錄' }).click();
  await expect(page.getByText('已經發佈到更新紀錄')).toBeVisible();
  await expect(section.locator('.hp-changelog__day')).toHaveCount(2);

  // 修改內建那一筆
  const builtin = section.locator('.hp-changelog__day').filter({ hasText: '搬新家了' });
  await builtin.getByRole('button', { name: '修改' }).click();
  await expect(form.getByRole('heading', { name: '修改更新紀錄' })).toBeVisible();
  await expect(form.getByLabel('同時發通知給所有人', { exact: false })).toBeHidden();
  await form.getByLabel('標題', { exact: true }).fill('幻片小更新｜搬新家囉');
  await form.getByRole('button', { name: '儲存修改' }).click();
  await expect(page.getByText('已經改好了')).toBeVisible();

  // 大家看到的更新紀錄頁
  await page.goto('/?demo=1#/changelog');
  await expect(page.locator('.hp-changelog__day h2')).toHaveText(['幻片小更新｜站長頁可以寫更新紀錄了', '幻片小更新｜搬新家囉']);
  await expect(page.locator('.hp-changelog__day').first().locator('li')).toHaveText(['站長頁直接寫更新紀錄，手機也能用。', '其他小修正：按鈕更好按了。']);

  // 刪除內建那一筆
  await page.goto('/?demo=1#/admin');
  await section.locator('.hp-changelog__day').filter({ hasText: '搬新家囉' }).getByRole('button', { name: '刪除' }).click();
  await page.locator('dialog').getByRole('button', { name: '刪除' }).click();
  await expect(page.getByText('已經刪除')).toBeVisible();
  await expect(section.locator('.hp-changelog__day')).toHaveCount(1);
  await shot('admin-changelog-after');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
