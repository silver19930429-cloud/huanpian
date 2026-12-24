// 登入頁「忘記密碼？」（展示模式）
import { test, expect } from '@playwright/test';

const SHOTS = process.env.SHOTS_DIR;
const shot = async (page, name) => {
  if (!SHOTS) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png`, fullPage: true });
};

test('忘記密碼：只填 Email 就能寄，寄完要等一下才能再寄，回到登入照常能登入', async ({ page }) => {
  await page.goto('/?demo=1#/login');
  const form = page.locator('form');
  await expect(form.getByRole('button', { name: '忘記密碼？' })).toBeVisible();
  await shot(page, '登入頁');

  await page.getByLabel('Email').fill('friend@example.com'); // 先打好的 Email 要留著
  await form.getByRole('button', { name: '忘記密碼？' }).click();
  await expect(page.getByRole('heading', { name: '忘記密碼' })).toBeVisible();
  await expect(page.getByLabel('Email')).toHaveValue('friend@example.com');
  await expect(page.getByLabel('密碼')).toBeHidden();
  await expect(form.getByRole('button', { name: '忘記密碼？' })).toBeHidden();
  await shot(page, '忘記密碼');

  await form.getByRole('button', { name: '寄重設密碼信' }).click();
  await expect(page.getByText('如果 friend@example.com 註冊過')).toBeVisible();
  await expect(form.getByRole('button', { name: /再寄一次/ })).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await shot(page, '忘記密碼-已寄出');

  await form.getByRole('button', { name: '回到登入' }).click();
  await expect(page.getByText('如果 friend@example.com 註冊過')).toBeHidden();
  await page.getByLabel('密碼').fill('secret123');
  await form.getByRole('button', { name: '登入', exact: true }).click();
  await expect(page.getByRole('heading', { name: '登入幻片' })).toBeHidden();
});

test('註冊畫面沒有「忘記密碼？」', async ({ page }) => {
  await page.goto('/?demo=1#/login');
  await page.getByRole('button', { name: '註冊' }).click();
  await expect(page.getByRole('button', { name: '忘記密碼？' })).toBeHidden();
  await expect(page.getByLabel('密碼')).toBeVisible();
});
