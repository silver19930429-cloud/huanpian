// 主揪改寄出期限：片友看到新日期、收到通知
import { test, expect } from '@playwright/test';
import { addDays, fmtDate, todayTaipei } from '../../src/logic/date.js';

const SHOTS = process.env.SHOTS_DIR;
const shot = async (target, name) => {
  if (!SHOTS) return;
  const page = target.page?.() ?? target;
  const style = await page.addStyleTag({ content: '.hp-toast { display: none !important; } header { position: static !important; }' }); // 截圖不要被擋住
  await target.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png` });
  await style.evaluate((el) => el.remove());
};

async function login(page, email, next) {
  await page.goto(`/?demo=1#/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('密碼').fill('secret123');
  await page.locator('form').getByRole('button', { name: '登入' }).click();
}

async function setup(page, handle) {
  await login(page, `${handle}@example.com`, '/me');
  // 登入後頁面會再畫一次，剛填的字可能被清掉，所以整段重試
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

test('主揪可以改寄出期限，已報名的片友會收到通知', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const today = todayTaipei();
  const later = addDays(today, 20);

  await setup(page, 'hostie');
  await page.goto('/?demo=1#/new');
  await page.getByLabel('計畫名稱').fill('改期換片');
  await page.getByLabel(/盲片交換/).check();
  await page.getByRole('button', { name: '送出計畫' }).click();
  await expect(page.getByRole('heading', { name: '改期換片' })).toBeVisible();
  const url = page.url();

  // 還沒有人報名：改了不用通知
  const edit = () => page.getByRole('button', { name: '編輯計畫內容' }).click();
  await edit();
  await expect(page.getByText('改了會通知片友')).toHaveCount(0);
  await page.getByLabel('寄出期限').fill(addDays(today, 10));
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.locator('.hp-plan-head')).toContainText(`${fmtDate(addDays(today, 10))} 前寄出`);

  await page.getByRole('button', { name: '換一個身分' }).click();
  await setup(page, 'amy');
  await page.goto(url);
  await page.getByLabel(/A 款/).check();
  await page.getByRole('button', { name: '確認報名' }).click();
  await expect(page.getByRole('heading', { name: '你已報名：A1' })).toBeVisible();

  await page.getByRole('button', { name: '換一個身分' }).click();
  await login(page, 'hostie@example.com', '/mine');
  await expect(page.getByText('改期換片')).toBeVisible();
  await page.goto(url);
  await edit();
  await expect(page.getByText('改了會通知片友')).toBeVisible();
  const save = page.getByRole('button', { name: '儲存' });
  await page.getByLabel('寄出期限').fill(addDays(today, -1)); // 過去的日期存不了
  await save.click();
  await expect(page.getByRole('heading', { name: '編輯計畫內容' })).toBeVisible();
  await page.getByLabel('寄出期限').fill(later);
  await shot(page.locator('.hp-rules'), '編輯寄出期限');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await save.click();
  await expect(page.getByText('已更新，也通知片友了')).toBeVisible();
  await expect(page.locator('.hp-plan-head')).toContainText(`${fmtDate(later)} 前寄出`);

  await page.getByRole('button', { name: '換一個身分' }).click();
  await login(page, 'amy@example.com', '/notices');
  const notice = page.getByText(`「改期換片」的寄出期限改成 ${fmtDate(later)}`);
  await expect(notice).toBeVisible();
  await shot(page, '片友收到改期通知');
  await notice.click();
  await expect(page.getByText(`請在 ${fmtDate(later)} 前寄 1 張給主揪 hostie。`)).toBeVisible();
  expect(errors).toEqual([]);
});
