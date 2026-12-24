// 忘記密碼：真的從 Firebase（模擬器）寄出重設信，改完用新密碼登入
import { test, expect } from '@playwright/test';

const AUTH = 'http://127.0.0.1:9099';
const PROJECT = 'demo-huanpian';
const resetCodes = async (email) => {
  const { oobCodes = [] } = await (await fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/oobCodes`)).json();
  return oobCodes.filter((c) => c.requestType === 'PASSWORD_RESET' && c.email === email);
};
async function askReset(page, email) {
  await page.goto('/#/login');
  await page.reload(); // 重來一次，不受 60 秒限制影響
  await page.getByRole('button', { name: '忘記密碼？' }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: '寄重設密碼信' }).click();
  await expect(page.getByText(`如果 ${email} 註冊過`)).toBeVisible();
}

test('Firebase：寄重設密碼信，改完用新密碼登入', async ({ page }) => {
  const email = `forgot-${Date.now().toString(36)}@example.com`;
  await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'old-secret', returnSecureToken: true }),
  });

  await askReset(page, email);
  const [code] = await resetCodes(email);
  expect(code).toBeTruthy();
  const link = new URL(code.oobLink);
  expect(link.searchParams.get('continueUrl')).toBe('http://127.0.0.1:5198/#/login');
  expect(link.searchParams.get('lang')).toBeTruthy();

  // 等於點信裡的連結、輸入新密碼
  link.searchParams.set('newPassword', 'new-secret');
  expect((await fetch(link)).ok).toBe(true);

  await page.goto('/#/login');
  await page.reload();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('密碼').fill('old-secret');
  await page.locator('form').getByRole('button', { name: '登入', exact: true }).click();
  await expect(page.getByText('email 或密碼不對')).toBeVisible();
  await page.getByLabel('密碼').fill('new-secret');
  await page.locator('form').getByRole('button', { name: '登入', exact: true }).click();
  await expect(page.getByRole('heading', { name: '登入幻片' })).toBeHidden();
});

test('Firebase：沒註冊過的 Email 看到一樣的訊息，也不會寄信', async ({ page }) => {
  const email = `nobody-${Date.now().toString(36)}@example.com`;
  await askReset(page, email);
  expect(await resetCodes(email)).toHaveLength(0);
});
