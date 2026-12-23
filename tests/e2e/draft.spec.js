// 開新計畫的草稿：邊填邊存、接著寫、重新開始、送出後清掉
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const IMG = fileURLToPath(new URL('./fixtures/postcard.jpg', import.meta.url));
const SHOTS = process.env.SHOTS_DIR;
const shot = async (page, name) => {
  if (!SHOTS) return;
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: '.hp-toast { display: none !important; }' });
  await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png` });
};
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };

async function login(page, email, handle) {
  await page.goto('/?demo=1#/login?next=%2Fme');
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
  await page.getByRole('link', { name: '開新計畫' }).click();
}
const resumeHeading = (page) => page.getByRole('heading', { name: '你有一份還沒送出的草稿' });
const status = (page) => page.locator('.hp-draft-status');

test('草稿自動儲存：重新整理後可以接著寫，圖片也在；送出後草稿就清掉', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await login(page, 'host@example.com', 'hostie');

  // 只是打開看看，不會留下草稿
  await expect(page.getByLabel('計畫名稱')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('計畫名稱')).toBeVisible();

  await page.getByLabel('計畫名稱').fill('貓貓主題換片');
  await expect(status(page)).toHaveText('草稿已儲存');
  await page.getByLabel('說明').fill('寫到一半');
  await page.getByLabel('卡片', { exact: true }).check();
  await page.getByLabel(/^私人/).check();
  await page.getByText('更多設定（選填）').click();
  await page.getByLabel('婉拒的片').fill('ibon 片');
  await page.getByLabel('片友可以要求「穿雨衣」').check();
  await page.getByLabel('寄出期限').fill(day(20));
  await page.locator('input[type=file]').setInputFiles(IMG);
  await page.getByRole('button', { name: '＋ 再加一款' }).click();
  await page.getByLabel('款式名稱').nth(1).fill('第二款');
  await page.getByLabel('數量').nth(1).fill('5');
  await page.locator('input[type=file]').nth(1).setInputFiles(IMG);
  await expect(page.locator('.hp-style__img img')).toHaveCount(2);
  await expect.poll(() => page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open('hp-drafts', 1);
    r.onsuccess = () => { const q = r.result.transaction('images').objectStore('images').count(); q.onsuccess = () => { r.result.close(); res(q.result); }; };
  }))).toBe(2);
  await page.getByRole('button', { name: '送出計畫' }).scrollIntoViewIfNeeded();
  await shot(page, '草稿已儲存');

  await page.reload();
  await expect(resumeHeading(page)).toBeVisible();
  await expect(page.getByText('貓貓主題換片')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await shot(page, '繼續填寫或重新開始');
  await page.getByRole('button', { name: '繼續填寫' }).click();
  await expect(page.getByLabel('計畫名稱')).toHaveValue('貓貓主題換片');
  await expect(page.getByLabel('說明')).toHaveValue('寫到一半');
  await expect(page.getByLabel('卡片', { exact: true })).toBeChecked();
  await expect(page.getByRole('heading', { name: '你提供的卡片' })).toBeVisible();
  await expect(page.getByLabel(/^私人/)).toBeChecked();
  await expect(page.getByLabel('寄出期限')).toHaveValue(day(20));
  await expect(page.locator('.hp-style__img img')).toHaveCount(2);
  await expect(page.getByLabel('款式名稱').nth(1)).toHaveValue('第二款');
  await expect(page.getByLabel('數量').nth(1)).toHaveValue('5');
  await page.getByText('更多設定（選填）').click();
  await expect(page.getByLabel('婉拒的片')).toHaveValue('ibon 片');
  await expect(page.getByLabel('片友可以要求「穿雨衣」')).toBeChecked();

  await page.getByRole('button', { name: '送出計畫' }).click();
  await expect(page.getByRole('heading', { name: '貓貓主題換片' })).toBeVisible();
  await expect(page.locator('.hp-postcard img')).toHaveCount(2);
  await page.getByRole('link', { name: '開新計畫' }).click();
  await expect(page.getByLabel('計畫名稱')).toHaveValue('');
  await expect(resumeHeading(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('草稿可以重新開始；同一台裝置換人登入看不到別人的草稿', async ({ page }) => {
  await login(page, 'host@example.com', 'hostie');
  await page.getByLabel('計畫名稱').fill('不想要的草稿');

  await page.getByRole('button', { name: '換一個身分' }).click();
  await login(page, 'amy@example.com', 'amy');
  await expect(page.getByLabel('計畫名稱')).toHaveValue('');

  await page.getByRole('button', { name: '換一個身分' }).click();
  await page.getByLabel('Email').fill('host@example.com');
  await page.getByLabel('密碼').fill('secret123');
  await page.locator('form').getByRole('button', { name: '登入' }).click();
  await page.locator('.hp-nav').getByRole('link', { name: '開新計畫' }).click();
  await page.getByRole('button', { name: '重新開始' }).click();
  await page.locator('.hp-dialog').getByRole('button', { name: '取消' }).click();
  await expect(resumeHeading(page)).toBeVisible();
  await page.getByRole('button', { name: '重新開始' }).click();
  await page.getByRole('button', { name: '刪掉，重新開始' }).click();
  await expect(page.getByLabel('計畫名稱')).toHaveValue('');
  await page.reload();
  await expect(page.getByLabel('計畫名稱')).toBeVisible();
  await expect(resumeHeading(page)).toHaveCount(0);
});

test('草稿放太久、日期已過：自動換成新的日期並提醒；存不了草稿時說清楚', async ({ page }) => {
  await login(page, 'host@example.com', 'hostie');
  await page.getByLabel('計畫名稱').fill('放很久的草稿');
  await page.evaluate((past) => {
    const k = Object.keys(localStorage).find((x) => x.startsWith('hp-draft-'));
    localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k)), sendBy: past, closeDate: past }));
  }, day(-3));
  await page.reload();
  await page.getByRole('button', { name: '繼續填寫' }).click();
  await expect(page.getByLabel('寄出期限')).toHaveValue(day(7));
  await expect(page.getByText(/草稿裡的日期已經過了/)).toContainText('報名截止日已清空');

  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('full'); }; });
  await page.getByLabel('計畫名稱').fill('存不進去');
  await expect(status(page)).toHaveText('這個瀏覽器不能存草稿，請一次填完再送出');
});
