// 真正的 Firebase 版本：意見回饋 → 站長收到 → 站長發公告（正式權限規則＋開發伺服器上的 /api）
import { test, expect } from '@playwright/test';

const AUTH = 'http://127.0.0.1:9099';
const FS = 'http://127.0.0.1:8080';
const PROJECT = 'demo-huanpian';
const OWNER = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };

async function accounts() {
  const res = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:query`, { method: 'POST', headers: OWNER, body: '{}' });
  return (await res.json()).userInfo || [];
}
async function verifyAllEmails() {
  for (const u of await accounts()) {
    await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:update`, {
      method: 'POST', headers: OWNER, body: JSON.stringify({ localId: u.localId, emailVerified: true }),
    });
  }
}
/** 像在 Firebase console 手動加站長一樣：直接寫 admins/{uid}（不經過權限規則） */
async function makeAdmin(email) {
  const u = (await accounts()).find((a) => a.email === email);
  await fetch(`${FS}/v1/projects/${PROJECT}/databases/(default)/documents/admins/${u.localId}`, { method: 'PATCH', headers: OWNER, body: '{"fields":{}}' });
}

async function register(page, email, handle) {
  await page.goto('/#/login?next=%2Fme');
  await page.getByRole('button', { name: '註冊' }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('密碼').fill('secret123');
  await page.locator('form').getByRole('button', { name: '註冊' }).click();
  await expect(page.getByRole('heading', { name: '請驗證你的 Email' })).toBeVisible();
  await verifyAllEmails();
  await page.getByRole('button', { name: '我已經點了驗證連結' }).click();
  await page.getByLabel('ID', { exact: true }).fill(handle);
  await page.getByRole('button', { name: '設定 ID' }).click();
  await expect(page.locator('.hp-id')).toHaveText(handle);
}

test('Firebase：意見回饋、站長頁、全站公告', async ({ browser }) => {
  const run = Date.now().toString(36);
  const errors = [];
  const open = async () => {
    const page = await (await browser.newContext()).newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    return page;
  };

  const boss = await open();
  const bossEmail = `boss-${run}@example.com`;
  await register(boss, bossEmail, `boss_${run}`);
  await expect(boss.locator('.hp-footer').getByRole('link', { name: '站長頁' })).toHaveCount(0);
  await makeAdmin(bossEmail);

  const amy = await open();
  await register(amy, `amy-${run}@example.com`, `amy_${run}`);
  await amy.locator('.hp-footer').getByRole('link', { name: '意見回饋' }).click();
  await amy.getByLabel('你的意見').fill(`模擬器測試回饋 ${run}`);
  await amy.getByRole('button', { name: '送出' }).click();
  await expect(amy.getByRole('heading', { name: '謝謝你！' })).toBeVisible();
  // 沒登入的訪客也能送（由伺服器代寫）
  const visitor = await open();
  await visitor.goto('/#/feedback');
  await visitor.getByLabel('你的意見').fill(`訪客回饋 ${run}`);
  await visitor.getByRole('button', { name: '送出' }).click();
  await expect(visitor.getByRole('heading', { name: '謝謝你！' })).toBeVisible();
  // 註冊了但還沒驗證 email 的人也能送
  await visitor.goto('/#/login');
  await visitor.getByRole('button', { name: '註冊' }).click();
  await visitor.getByLabel('Email').fill(`new-${run}@example.com`);
  await visitor.getByLabel('密碼').fill('secret123');
  await visitor.locator('form').getByRole('button', { name: '註冊' }).click();
  await expect(visitor.getByRole('heading', { name: '請驗證你的 Email' })).toBeVisible();
  await visitor.locator('.hp-footer').getByRole('link', { name: '意見回饋' }).click();
  await visitor.getByLabel('你的意見').fill(`沒收到驗證信 ${run}`);
  await visitor.getByRole('button', { name: '送出' }).click();
  await expect(visitor.getByRole('heading', { name: '謝謝你！' })).toBeVisible();
  // 一般人進站長頁看不到東西
  await amy.goto('/#/admin');
  await expect(amy.getByText('這一頁只有站長能看。')).toBeVisible();

  // 站長重新整理後頁尾出現「站長頁」，也收到回饋通知
  await boss.reload();
  await boss.locator('.hp-footer').getByRole('link', { name: '站長頁' }).click();
  const item = boss.locator('.hp-feedback').filter({ hasText: `模擬器測試回饋 ${run}` });
  await expect(item.getByText(`amy_${run}`)).toBeVisible();
  for (const t of [`訪客回饋 ${run}`, `沒收到驗證信 ${run}`]) {
    await expect(boss.locator('.hp-feedback').filter({ hasText: t }).getByText('沒登入的訪客')).toBeVisible();
  }
  await item.getByRole('button', { name: '標記處理好' }).click();
  await expect(boss.locator('.hp-feedback').filter({ hasText: `模擬器測試回饋 ${run}` }).getByText('處理好了')).toBeVisible();
  await boss.goto('/#/notices');
  await expect(boss.getByText(`amy_${run} 送來一則意見回饋`)).toBeVisible();
  await expect(boss.getByText('沒登入的訪客 送來一則意見回饋').first()).toBeVisible();

  // 發公告
  await boss.goto('/#/admin');
  const newsForm = boss.locator('form').filter({ has: boss.getByRole('heading', { name: '發通知給所有人', exact: true }) });
  await newsForm.getByLabel('標題').fill(`測試公告 ${run}`);
  await newsForm.getByLabel('內容').fill('這是一則模擬器公告');
  await boss.getByRole('button', { name: '發送給所有人' }).click();
  await boss.locator('dialog').getByRole('button', { name: '發送' }).click();
  await expect(boss.getByText(/已發給 \d+ 位使用者/)).toBeVisible();

  // 修改發過的公告：amy 通知頁裡的那一則也跟著改
  const sent = boss.locator('section').filter({ has: boss.getByRole('heading', { name: '發過的公告' }) })
    .locator('.hp-feedback').filter({ hasText: `測試公告 ${run}` });
  await sent.getByRole('button', { name: '修改' }).click();
  await boss.locator('section').filter({ has: boss.getByRole('heading', { name: '發過的公告' }) }).getByLabel('標題').fill(`改過的公告 ${run}`);
  await boss.getByRole('button', { name: '儲存修改' }).click();
  await expect(boss.getByText(/已經改好了，\d+ 則通知一起更新/)).toBeVisible();

  await amy.goto('/#/notices');
  await expect(amy.getByText(`站長公告：改過的公告 ${run}`)).toBeVisible();

  // 站長寫更新紀錄，大家（沒登入也可以）在更新紀錄頁看得到；一般人不能寫
  await boss.goto('/#/admin');
  const logForm = boss.locator('.hp-changelog-admin form');
  await logForm.getByLabel('標題', { exact: true }).fill(`模擬器更新 ${run}`);
  await logForm.getByLabel('內容', { exact: true }).fill('第一點\n第二點');
  await logForm.getByRole('button', { name: '發佈更新紀錄' }).click();
  await expect(boss.getByText('已經發佈到更新紀錄')).toBeVisible();
  const guest = await open();
  await guest.goto('/#/changelog');
  await expect(guest.locator('.hp-changelog__day').filter({ hasText: `模擬器更新 ${run}` }).locator('li')).toHaveText(['第一點', '第二點']);
  expect(errors).toEqual([]);
});
