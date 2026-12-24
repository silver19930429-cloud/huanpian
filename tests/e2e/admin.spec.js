// 意見回饋 → 站長收到 → 站長發公告給所有人（展示模式；站長 = admin@example.com）
import { test, expect } from '@playwright/test';

const SHOTS = process.env.SHOTS_DIR;
test.use(SHOTS ? { deviceScaleFactor: 2 } : {});
const shot = async (page, name) => {
  if (SHOTS) await page.evaluate(() => { document.getElementById('hp-toast')?.remove(); return document.fonts.ready; });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png`, fullPage: true });
};

async function loginAs(page, email) {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('密碼').fill('secret123');
  await page.locator('form').getByRole('button', { name: '登入' }).click();
}
async function setHandle(page, handle) {
  await page.getByLabel('ID', { exact: true }).fill(handle);
  await page.getByRole('button', { name: '設定 ID' }).click();
  await expect(page.locator('.hp-id')).toHaveText(handle);
}
const switchUser = async (page, email) => {
  await page.getByRole('button', { name: '換一個身分' }).click();
  await loginAs(page, email);
};

test('意見回饋、站長頁、全站公告', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // 沒登入的首頁也有頁尾：意見回饋、贊助（另開新分頁）
  await page.goto('/?demo=1#/');
  const sponsor = page.locator('.hp-footer').getByRole('link', { name: '贊助幻片' });
  await expect(sponsor).toHaveAttribute('href', 'https://portaly.cc/Duoduo0429/support');
  await expect(sponsor).toHaveAttribute('target', '_blank');
  await shot(page, '23-home-footer');

  // 沒登入也能送意見回饋，不會被帶去登入頁
  await page.locator('.hp-footer').getByRole('link', { name: '意見回饋' }).click();
  await page.getByLabel('你的意見').fill('找不到報名按鈕');
  await expect(page.getByText('不用登入')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await shot(page, '20b-feedback-guest');
  await page.getByRole('button', { name: '送出' }).click();
  await expect(page.getByRole('heading', { name: '謝謝你！' })).toBeVisible();
  await expect(page).toHaveURL(/#\/feedback/);
  await shot(page, '20c-feedback-guest-done');

  // 站長先設定 ID
  await page.goto('/?demo=1#/login');
  await loginAs(page, 'admin@example.com');
  await setHandle(page, 'eden');
  await expect(page.locator('.hp-footer').getByRole('link', { name: '站長頁' })).toBeVisible();

  // 片友：頁尾有「意見回饋」，沒有「站長頁」
  await switchUser(page, 'amy@example.com');
  await setHandle(page, 'amy');
  const footer = page.locator('.hp-footer');
  await expect(footer.getByRole('link', { name: '站長頁' })).toHaveCount(0);
  await footer.getByRole('link', { name: '意見回饋' }).click();
  await expect(page.getByRole('heading', { name: '意見回饋' })).toBeVisible();
  await page.getByRole('button', { name: '送出' }).click();
  await expect(page.getByRole('heading', { name: '謝謝你！' })).toHaveCount(0); // 空白送不出去
  await page.getByLabel('你的意見').fill('希望 A 款、B 款可以自己改名稱！');
  await expect(page.locator('.hp-feedback-count')).toHaveText(/^[1-9]\d* \/ 1000$/);
  await shot(page, '20-feedback');
  await page.getByRole('button', { name: '送出' }).click();
  await expect(page.getByRole('heading', { name: '謝謝你！' })).toBeVisible();

  // 不是站長進不了站長頁
  await page.goto('/?demo=1#/admin');
  await expect(page.getByText('這一頁只有站長能看。')).toBeVisible();

  // 站長：收到通知、在站長頁看到回饋
  await switchUser(page, 'admin@example.com');
  await page.goto('/?demo=1#/notices');
  await expect(page.getByText('amy 送來一則意見回饋')).toBeVisible();
  await page.getByText('amy 送來一則意見回饋').click();
  await expect(page.getByRole('heading', { name: '站長頁' })).toBeVisible();
  await expect(page.getByText('還沒發過公告。')).toBeVisible();
  const item = page.locator('.hp-feedback').filter({ hasText: '希望 A 款' });
  await expect(item.getByText('amy', { exact: true })).toBeVisible();
  await expect(item.getByRole('link', { name: '個人資料' })).toBeVisible(); // 從哪一頁送的
  await expect(page.locator('.hp-feedback').filter({ hasText: '找不到報名按鈕' }).getByText('沒登入的訪客')).toBeVisible();
  await expect(page.getByText('共 2 則，2 則還沒處理。')).toBeVisible();
  const newsForm = page.locator('form').filter({ has: page.getByRole('heading', { name: '發通知給所有人', exact: true }) });
  await newsForm.getByLabel('標題').fill('新功能：意見回饋');
  await newsForm.getByLabel('內容').fill('每頁最下面多了「意見回饋」，想到什麼都可以告訴我！');
  await shot(page, '21-admin');
  await item.getByRole('button', { name: '標記處理好' }).click();
  await expect(page.getByText('共 2 則，1 則還沒處理。')).toBeVisible();

  // 發公告（要先確認）
  await newsForm.getByLabel('標題').fill('新功能：意見回饋');
  await newsForm.getByLabel('內容').fill('每頁最下面多了「意見回饋」，想到什麼都可以告訴我！');
  await page.getByRole('button', { name: '發送給所有人' }).click();
  await expect(page.getByText('要把「新功能：意見回饋」發給所有使用者嗎？')).toBeVisible();
  await page.locator('dialog').getByRole('button', { name: '發送' }).click();
  await expect(page.getByText('已發給 2 位使用者')).toBeVisible();
  await expect(page.locator('.hp-feedback').filter({ hasText: '發給 2 人' })).toBeVisible();

  // 修改發過的公告：片友通知頁裡的那一則也跟著改
  const sent = page.locator('section').filter({ has: page.getByRole('heading', { name: '發過的公告' }) }).locator('.hp-feedback');
  await sent.getByRole('button', { name: '修改' }).click();
  await sent.getByLabel('標題').fill('新功能：意見回饋上線');
  await shot(page, '21b-admin-edit-news');
  await sent.getByRole('button', { name: '儲存修改' }).click();
  await expect(page.getByText('已經改好了，2 則通知一起更新')).toBeVisible();
  await expect(page.locator('.hp-feedback').filter({ hasText: '改過' })).toContainText('新功能：意見回饋上線');

  // 片友收到公告
  await switchUser(page, 'amy@example.com');
  await page.goto('/?demo=1#/notices');
  await expect(page.getByText('站長公告：新功能：意見回饋上線')).toBeVisible();
  await shot(page, '22-notice-news');

  // 375px 不能橫向捲動
  for (const p of ['#/feedback', '#/notices']) {
    await page.goto(`/?demo=1${p}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  expect(errors).toEqual([]);
});
