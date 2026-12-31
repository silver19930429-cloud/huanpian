// 計畫頁：額滿的款式要一眼看得出來，也不能再勾
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const IMG = fileURLToPath(new URL('./fixtures/postcard.jpg', import.meta.url));
const SHOTS = process.env.SHOTS_DIR;
const shot = async (target, page, name) => {
  if (!SHOTS) return;
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: '.hp-signup-bar, .hp-nav, .hp-toast { display: none !important }' }); // 固定在下方的東西不要擋到
  await target.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png` });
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
/** 開一個 A、B 各 1 張、C 有 3 張的計畫，回傳網址 */
async function newPlan(page, kind) {
  await page.goto('/?demo=1#/new');
  await page.getByLabel('計畫名稱').fill('澎湖明信片');
  await page.locator('.hp-kind').filter({ hasText: kind }).click();
  for (let i = 1; i < 3; i += 1) await page.getByRole('button', { name: '＋ 再加一款' }).click();
  for (let i = 0; i < 3; i += 1) await page.locator('input[type=file]').nth(i).setInputFiles(IMG);
  await expect(page.locator('.hp-style__img img')).toHaveCount(3);
  for (const [i, n] of ['夕陽下的雙心石滬', '七美', '黑白雙心石滬'].entries()) await page.getByLabel('款式名稱').nth(i).fill(n);
  for (const [i, n] of ['1', '1', '3'].entries()) await page.getByLabel('數量').nth(i).fill(n);
  await page.getByRole('button', { name: '送出計畫' }).click();
  await expect(page.getByRole('heading', { name: '澎湖明信片' })).toBeVisible();
  return page.url();
}

for (const [kind, word] of [['指定款式', '已額滿'], ['贈片', '已額滿']]) {
  test(`${kind}${word}的款式：圖片變淡、貼標籤，報名表沒有勾選框`, async ({ page }) => {
    await setup(page, 'hostie');
    const url = await newPlan(page, kind);
    await setup(page, 'penpal');
    await page.goto(url);
    await expect(page.getByText(word)).toHaveCount(0);
    await page.getByLabel(/^B 款/).check();
    await page.getByRole('button', { name: '確認報名' }).click();
    await expect(page.getByRole('heading', { name: /你已報名/ })).toBeVisible();

    await setup(page, 'late');
    await page.goto(url);
    const cards = page.locator('.hp-postcard');
    await expect(cards.nth(1)).toContainText(word);
    await expect(cards.nth(1)).toContainText('共 1 張');
    await expect(cards.nth(1).locator('img')).toHaveCSS('opacity', '0.4');
    await expect(cards.nth(0)).toContainText('剩 1 / 1 張');
    await expect(cards.nth(0).locator('img')).toHaveCSS('opacity', '1');
    const form = page.locator('.hp-action fieldset');
    await expect(form.locator('.hp-check--gone')).toHaveText(`B 款 七美${word}`);
    await expect(form.getByRole('checkbox')).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await shot(page.locator('.hp-gallery'), page, `${kind}-${word}-款式圖`);
    await shot(page.locator('.hp-action'), page, `${kind}-${word}-報名表`);

    // 其他款照樣可以報名
    await page.getByLabel(/^A 款/).check();
    await page.getByLabel(/^C 款/).check();
    await page.getByRole('button', { name: '確認報名' }).click();
    await expect(page.getByRole('heading', { name: '你已報名：A1、C1' })).toBeVisible();
  });
}
