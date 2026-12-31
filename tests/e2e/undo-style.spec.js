// 開新計畫：刪掉的款式可以復原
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

test('刪除款式後按「復原」：回到原本的位置，圖片、名稱、數量和草稿都在', async ({ page }) => {
  await setup(page, 'hostie');
  await page.goto('/?demo=1#/new');
  await page.getByLabel('計畫名稱').fill('復原測試');
  for (let i = 0; i < 2; i += 1) await page.getByRole('button', { name: '＋ 再加一款' }).click();
  for (let i = 0; i < 3; i += 1) {
    await page.locator('input[type=file]').nth(i).setInputFiles(IMG);
    await page.getByLabel('款式名稱').nth(i).fill(`第 ${i + 1} 款`);
  }
  await page.getByLabel('數量').nth(1).fill('7');
  await expect(page.locator('.hp-style__img img')).toHaveCount(3);

  await page.getByRole('button', { name: '刪除這款' }).nth(1).click();
  await expect(page.locator('.hp-style')).toHaveCount(2);
  await expect(page.locator('.hp-toast')).toContainText('已刪除 B 款');
  await shot(page, '刪除款式可復原');
  await page.getByRole('button', { name: '復原' }).click();
  await expect(page.locator('.hp-style')).toHaveCount(3);
  await expect(page.locator('.hp-toast')).not.toHaveClass(/is-shown/);

  const check = async () => {
    await expect(page.locator('.hp-style__code')).toHaveText(['A 款', 'B 款', 'C 款']);
    await expect(page.getByLabel('款式名稱').nth(1)).toHaveValue('第 2 款');
    await expect(page.getByLabel('數量').nth(1)).toHaveValue('7');
    await expect(page.locator('.hp-style__img img')).toHaveCount(3);
  };
  await check();
  // 草稿也復原了（圖片存回這台裝置）
  await expect(page.locator('.hp-draft-status')).toHaveText('草稿已儲存');
  await page.waitForTimeout(300);
  await page.reload();
  await page.getByRole('button', { name: '繼續填寫' }).click();
  await check();
});

test('刪除後沒按復原：提示自己消失，一般提示不會有按鈕', async ({ page }) => {
  await setup(page, 'hostie');
  await page.goto('/?demo=1#/new');
  await page.getByRole('button', { name: '＋ 再加一款' }).click();
  await page.getByRole('button', { name: '刪除這款' }).nth(1).click();
  await expect(page.getByRole('button', { name: '復原' })).toBeVisible();
  await page.getByRole('button', { name: '刪除這款' }).click();
  await expect(page.locator('.hp-toast')).toHaveText('至少要一款');
  await expect(page.getByRole('button', { name: '復原' })).toHaveCount(0);
  await expect(page.locator('.hp-style')).toHaveCount(1);
});
