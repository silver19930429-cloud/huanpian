// 沒按按鈕就不能送出：在輸入框按 Enter（手機鍵盤的「前往／完成」）不可以開計畫、改計畫、報名、回報寄出或收到
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const IMG = fileURLToPath(new URL('./fixtures/postcard.jpg', import.meta.url));

/** 展示模式的資料裡現在有幾個計畫 */
const planCount = (page) => page.evaluate(() => {
  for (const k of Object.keys(localStorage)) {
    try { const v = JSON.parse(localStorage[k]); if (v?.plans) return Object.keys(v.plans).length; } catch { /* 不是資料 */ }
  }
  return 0;
});

async function login(page, email, handle) {
  await page.goto(`/?demo=1#/login?next=${encodeURIComponent('/me')}`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('密碼').fill('secret123');
  await page.locator('form').getByRole('button', { name: '登入' }).click();
  await expect(async () => {
    await page.getByLabel('ID', { exact: true }).fill(handle, { timeout: 1000 });
    await page.getByRole('button', { name: '設定 ID' }).click({ timeout: 1000 });
    await expect(page.locator('.hp-id')).toHaveText(handle, { timeout: 1000 });
  }).toPass();
  await page.getByLabel('收件人姓名').fill(handle);
  await page.getByLabel('郵遞區號').fill('100');
  await page.getByLabel('地址', { exact: true }).fill(`${handle} 路 1 號`);
  await page.getByRole('button', { name: '儲存收件資料' }).click();
  await expect(page.getByText('已儲存')).toBeVisible();
}

async function fillPlan(page, { blind }) {
  await page.goto('/?demo=1#/new');
  await page.getByLabel('計畫名稱').fill('還沒寫完');
  if (blind) await page.getByLabel(/盲片交換/).check();
  else {
    await page.locator('input[type=file]').setInputFiles(IMG);
    await expect(page.locator('.hp-style__img img')).toBeVisible();
  }
}

for (const blind of [true, false]) {
  for (const label of ['計畫名稱', '款式名稱', '數量', '寄出期限']) {
    test(`開新計畫（${blind ? '盲片' : '指定款式'}）：在「${label}」按 Enter 不會開計畫`, async ({ page }) => {
      await login(page, 'host@example.com', 'hostie');
      await fillPlan(page, { blind });
      await page.getByLabel(label, { exact: true }).press('Enter');
      await page.waitForTimeout(400);
      expect(await planCount(page)).toBe(0);
      await expect(page.getByRole('heading', { name: '開新計畫' })).toBeVisible();
      await expect(page.getByLabel('計畫名稱')).toHaveValue('還沒寫完');
    });
  }
}

test('連點「建立計畫」只會開一個；必填沒填按了也不會開', async ({ page }) => {
  await login(page, 'host@example.com', 'hostie');
  await fillPlan(page, { blind: true });
  const btn = page.getByRole('button', { name: '建立計畫' });
  await page.getByLabel('計畫名稱').fill('');
  await btn.click();
  expect(await planCount(page)).toBe(0);
  await page.getByLabel('計畫名稱').fill('連點');
  await btn.evaluate((el) => { el.click(); el.click(); el.click(); });
  await expect(page.getByRole('heading', { name: '連點' })).toBeVisible();
  expect(await planCount(page)).toBe(1);
});

test('編輯計畫、報名、回報寄出、確認收到：按 Enter 不會送出，按按鈕才會', async ({ page }) => {
  await login(page, 'host@example.com', 'hostie');
  await fillPlan(page, { blind: true });
  await page.getByRole('button', { name: '建立計畫' }).click();
  await expect(page.getByRole('heading', { name: '還沒寫完' })).toBeVisible();
  const url = page.url();
  await page.getByRole('button', { name: '編輯計畫內容' }).click();
  await page.getByLabel('計畫名稱').press('Enter');
  await page.waitForTimeout(400);
  await expect(page.getByRole('button', { name: '儲存' })).toBeVisible(); // 還在編輯
  await page.getByRole('button', { name: '取消' }).click();

  await page.getByRole('button', { name: '換一個身分' }).click();
  await login(page, 'amy@example.com', 'amy');
  await page.goto(url);
  await expect(page.getByLabel(/A 款/)).toBeChecked();
  await page.locator('summary', { hasText: '寄到：' }).click();
  await page.getByLabel('郵遞區號').press('Enter');
  await page.waitForTimeout(400);
  await expect(page.getByRole('button', { name: '確認報名' })).toBeVisible();
  await page.getByRole('button', { name: '確認報名' }).click();
  await expect(page.getByText('你已報名：A1')).toBeVisible();

  const send = page.locator('form', { has: page.getByRole('button', { name: /回報寄出/ }) });
  await send.locator('.hp-checklist input[type=checkbox]').first().check();
  await send.locator('input[type=file]').setInputFiles(IMG);
  await expect(send.getByRole('button', { name: /回報寄出/ })).toBeEnabled();
  await send.getByLabel('寄出日期').press('Enter');
  await page.waitForTimeout(400);
  await expect(send.getByRole('button', { name: /回報寄出/ })).toBeVisible();

  await page.getByRole('button', { name: '收到了' }).click();
  await page.getByLabel('收到日期').press('Enter');
  await page.waitForTimeout(400);
  await expect(page.getByRole('button', { name: '確認收到' })).toBeVisible();
  await page.getByRole('button', { name: '確認收到' }).click();
  await expect(page.getByText('已回報收到')).toBeVisible();
});
