// 「已收到」按錯可以撤回
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const IMG = fileURLToPath(new URL('./fixtures/postcard.jpg', import.meta.url));
const SHOTS = process.env.SHOTS_DIR;
const shot = async (page, name) => {
  if (!SHOTS) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png` });
};

/** 登入並設定好 ID 和收件資料（展示模式） */
async function login(page, handle) {
  const swap = page.getByRole('button', { name: '換一個身分' });
  if (await swap.count()) await swap.click();
  else await page.goto('/?demo=1#/login');
  await page.getByLabel('Email').fill(`${handle}@example.com`);
  await page.getByLabel('密碼').fill('secret123');
  await page.locator('form').getByRole('button', { name: '登入' }).click();
  await expect(page.getByRole('link', { name: '開新計畫' }).first()).toBeVisible();
}
async function setup(page, handle) {
  await login(page, handle);
  await page.getByLabel('ID', { exact: true }).fill(handle);
  await page.getByRole('button', { name: '設定 ID' }).click();
  await page.getByLabel('收件人姓名').fill(handle);
  await page.getByLabel('郵遞區號').fill('100');
  await page.getByLabel('地址', { exact: true }).fill(`${handle} 路 1 號`);
  await page.getByRole('button', { name: '儲存收件資料' }).click();
  await expect(page.getByText('已儲存')).toBeVisible();
}
/** 開一個計畫，回傳網址 */
async function newPlan(page, { title = '測試計畫', styles = 1, priv = false, write = false } = {}) {
  await page.goto('/?demo=1#/new');
  await page.getByLabel('計畫名稱').fill(title);
  if (priv) await page.getByLabel(/^私人/).check();
  if (write) await page.getByText('代寫片', { exact: true }).first().click();
  for (let i = 1; i < styles; i += 1) await page.getByRole('button', { name: '＋ 再加一款' }).click();
  for (let i = 0; i < styles; i += 1) await page.locator('input[type=file]').nth(i).setInputFiles(IMG);
  await expect(page.locator('.hp-style__img img')).toHaveCount(styles);
  for (let i = 0; i < styles; i += 1) await page.getByLabel('數量').nth(i).fill('3');
  await page.getByRole('button', { name: '送出計畫' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  return page.url();
}
async function join(page, url, handle, codes = ['A']) {
  await setup(page, handle);
  await page.goto(url);
  for (const c of codes) await page.getByLabel(new RegExp(`^${c} 款`)).check();
  await page.getByRole('button', { name: '確認報名' }).click();
  await expect(page.getByRole('heading', { name: /你已報名/ })).toBeVisible();
}

async function receive(page, slot, message = '') {
  const row = page.locator('.hp-donelist li', { hasText: `${slot} 來自` });
  await row.getByRole('button', { name: '收到了' }).click();
  await row.getByLabel(/拍一張收到的明信片/).setInputFiles(IMG);
  await expect(row.locator('.hp-photo-pick__preview img')).toBeVisible();
  if (message) await row.getByLabel('留言').fill(message);
  await row.getByRole('button', { name: '確認收到' }).click();
  await expect(row).toContainText('已收到');
}
const undo = async (page, slot) => {
  await page.locator('.hp-donelist li', { hasText: `${slot} 來自` }).getByRole('button', { name: '撤回' }).click();
  await expect(page.getByRole('dialog')).toContainText('照片和留言會一起拿掉');
  await page.getByRole('dialog').getByRole('button', { name: '撤回' }).click();
  await expect(page.getByText('已撤回')).toBeVisible();
};
const send = async (page, slot) => {
  await page.getByLabel(new RegExp(`^${slot} 寄給`)).check();
  await page.getByLabel(/附一張寄出的照片/).setInputFiles(IMG);
  await page.getByRole('button', { name: '回報寄出（1 張）' }).click();
  await expect(page.locator('.hp-donelist li', { hasText: `${slot} 寄給` })).toBeVisible();
};

test('撤回後退回原本的狀態：對方寄過就是已寄出，沒寄過就是待寄出', async ({ page }) => {
  await setup(page, 'hostie');
  const url = await newPlan(page, { styles: 2 });
  await join(page, url, 'amy', ['A', 'B']);
  await login(page, 'hostie');
  await page.goto(url);
  await send(page, 'A1');

  await login(page, 'amy');
  await page.goto(url);
  await receive(page, 'A1', '按錯了');
  await receive(page, 'B1'); // 對方還沒回報寄出就先按
  await page.locator('.hp-donelist li', { hasText: 'B1 來自' }).scrollIntoViewIfNeeded();
  await shot(page, '已收到可以撤回');
  await undo(page, 'A1');
  await expect(page.locator('.hp-donelist li', { hasText: 'A1 來自' })).toContainText(/對方 \d+\/\d+ 寄出/);
  await undo(page, 'B1');
  await expect(page.locator('.hp-donelist li', { hasText: 'B1 來自' })).toContainText('對方還沒寄');
  await expect(page.getByText('「按錯了」')).toHaveCount(0);
  await expect(page.getByTestId('progress')).toHaveText('整個計畫共 4 張：已寄出 1 張、已收到 0 張');
  await receive(page, 'A1'); // 之後可以再回報一次
});
