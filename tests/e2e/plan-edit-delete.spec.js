// 主揪編輯各款的圖和數量、刪除整個計畫
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const IMG = fileURLToPath(new URL('./fixtures/postcard.jpg', import.meta.url));
const IMG2 = fileURLToPath(new URL('../../public/icon-192-v2.png', import.meta.url));
const SHOTS = process.env.SHOTS_DIR;
const shot = async (target, name) => {
  if (!SHOTS) return;
  const page = target.page?.() ?? target;
  const style = await page.addStyleTag({ content: '.hp-toast { display: none !important; } header { position: static !important; }' }); // 截圖不要被擋住
  await target.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png` });
  await style.evaluate((el) => el.remove()); // 還原，後面還要檢查提示文字
};

async function login(page, email, next, handle) {
  await page.goto(`/?demo=1#/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('密碼').fill('secret123');
  await page.locator('form').getByRole('button', { name: '登入' }).click();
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

async function newPlan(page, title, { blind = false } = {}) {
  await page.goto('/?demo=1#/new');
  await page.getByLabel('計畫名稱').fill(title);
  if (blind) await page.getByLabel(/盲片交換/).check();
  else {
    await page.locator('input[type=file]').setInputFiles(IMG);
    await expect(page.locator('.hp-style__img img')).toBeVisible();
  }
  await page.getByLabel('數量').fill('3');
  await page.getByRole('button', { name: '送出計畫' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  return page.url();
}

test('主揪可以換圖、改數量；數量不能少於已發出的號碼；可以刪除整個計畫', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await login(page, 'host@example.com', '/me', 'hostie');
  const url = await newPlan(page, '貓貓換片');
  const oldImg = await page.locator('.hp-postcard img').getAttribute('src');

  // 片友報名拿到 A1
  await page.getByRole('button', { name: '換一個身分' }).click();
  await login(page, 'amy@example.com', '/me', 'amy');
  await page.goto(url);
  await page.getByLabel(/A 款/).check();
  await page.getByRole('button', { name: '確認報名' }).click();
  await expect(page.getByRole('heading', { name: '你已報名：A1' })).toBeVisible();
  await expect(page.getByRole('button', { name: '編輯計畫內容' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '刪除整個計畫' })).toHaveCount(0);

  // 主揪換圖、改數量
  await page.getByRole('button', { name: '換一個身分' }).click();
  await page.goto('/?demo=1#/login?next=%2Fmine');
  await page.getByLabel('Email').fill('host@example.com');
  await page.getByLabel('密碼').fill('secret123');
  await page.locator('form').getByRole('button', { name: '登入' }).click();
  await expect(page.getByText('貓貓換片')).toBeVisible();
  await page.goto(url);
  await page.getByRole('button', { name: '編輯計畫內容' }).click();
  await expect(page.getByText('已經發到 A1，最少 1 張')).toBeVisible();
  await page.getByLabel('換 A 款的圖').setInputFiles(IMG2);
  await expect(page.getByAltText('A 款新的圖')).toBeVisible();
  await page.getByLabel('A 款數量').fill('0');
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.getByRole('heading', { name: '編輯計畫內容' })).toBeVisible(); // 0 張存不了
  await page.getByLabel('A 款數量').fill('8');
  await shot(page.locator('.hp-rules'), '編輯照片與數量');
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.locator('.hp-remain')).toHaveText('剩 7 / 8 張');
  expect(await page.locator('.hp-postcard img').getAttribute('src')).not.toBe(oldImg);
  await expect(page.locator('.hp-overview__row td').first()).toHaveText('A1');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // 刪除：先跳確認視窗，按取消不會刪
  await shot(page.locator('.hp-action'), '刪除按鈕位置');
  await page.getByRole('button', { name: '刪除整個計畫' }).click();
  await expect(page.getByRole('dialog')).toContainText('已經有 1 位片友報名');
  await shot(page, '刪除確認彈窗');
  await page.getByRole('dialog').getByRole('button', { name: '取消' }).click();
  await expect(page.getByRole('heading', { name: '貓貓換片' })).toBeVisible();
  await page.getByRole('button', { name: '刪除整個計畫' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '刪除計畫' }).click();
  await expect(page).toHaveURL(/#\/mine$/);
  await expect(page.getByText('已刪除計畫')).toBeVisible();
  await expect(page.getByText('貓貓換片')).toHaveCount(0);
  await page.goto(url);
  await expect(page.getByText('可能已經被主揪刪除')).toBeVisible();

  // 片友收到通知，點了到「我的計畫」
  await page.getByRole('button', { name: '換一個身分' }).click();
  await page.goto('/?demo=1#/login?next=%2Fnotices');
  await page.getByLabel('Email').fill('amy@example.com');
  await page.getByLabel('密碼').fill('secret123');
  await page.locator('form').getByRole('button', { name: '登入' }).click();
  await expect(page.getByText('「貓貓換片」已經被主揪刪除')).toBeVisible();
  await shot(page, '片友收到的通知');
  await page.getByText('「貓貓換片」已經被主揪刪除').click();
  await expect(page).toHaveURL(/#\/mine$/);
  expect(errors).toEqual([]);
});

test('盲片計畫沒有圖可以換，但可以改數量', async ({ page }) => {
  await login(page, 'host@example.com', '/me', 'hostie');
  await newPlan(page, '盲片換換', { blind: true });
  await page.getByRole('button', { name: '編輯計畫內容' }).click();
  await expect(page.getByText('換一張圖')).toHaveCount(0);
  await page.getByLabel('A 款數量').fill('5');
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.locator('.hp-remain')).toHaveText('剩 5 / 5 張');
});

test('主揪可以新增、刪除款式；有人報名的不能刪', async ({ page }) => {
  await login(page, 'host@example.com', '/me', 'hostie');
  const url = await newPlan(page, '加款換片');
  const row = (code) => page.locator('.hp-rules .hp-style', { has: page.getByText(`${code} 款`, { exact: true }) });
  const edit = () => page.getByRole('button', { name: '編輯計畫內容' }).click();
  const saveBtn = page.getByRole('button', { name: '儲存' });

  // 只剩一款不能刪；新款式沒放圖不能存
  await edit();
  await row('A').getByRole('button', { name: '刪除這款' }).click();
  await expect(page.getByText('至少要一款')).toBeVisible();
  const add = page.getByRole('button', { name: '＋ 再加一款' });
  await add.click();
  await saveBtn.click();
  await expect(page.getByText('新增的款式要放一張明信片圖')).toBeVisible();
  await page.getByLabel('選 B 款的圖').setInputFiles(IMG2);
  await expect(page.getByAltText('B 款新的圖')).toBeVisible();
  await page.getByLabel('B 款名稱').fill('小貓款');
  await add.click();
  await page.getByLabel('選 C 款的圖').setInputFiles(IMG);
  await expect(page.getByAltText('C 款新的圖')).toBeVisible();
  await expect(page.getByLabel('C 款數量')).toHaveValue('1'); // 新款式也預填 1 張
  await page.getByLabel('C 款數量').fill('2');
  await shot(page.locator('.hp-rules'), '新增款式');
  await saveBtn.click();
  await expect(page.locator('.hp-postcard strong')).toHaveText(['A 款', 'B 款', 'C 款']);
  await expect(page.locator('.hp-postcard').nth(1)).toContainText('小貓款');

  // 片友報名 C 款
  await page.getByRole('button', { name: '換一個身分' }).click();
  await login(page, 'amy@example.com', '/me', 'amy');
  await page.goto(url);
  await page.getByLabel(/C 款/).check();
  await page.getByRole('button', { name: '確認報名' }).click();
  await expect(page.getByRole('heading', { name: '你已報名：C1' })).toBeVisible();

  // 主揪刪掉 B：可以復原；C 有人報名沒有刪除鈕；再加的是 D
  await page.getByRole('button', { name: '換一個身分' }).click();
  await page.goto('/?demo=1#/login?next=%2Fmine');
  await page.getByLabel('Email').fill('host@example.com');
  await page.getByLabel('密碼').fill('secret123');
  await page.locator('form').getByRole('button', { name: '登入' }).click();
  await expect(page.getByText('加款換片')).toBeVisible();
  await page.goto(url);
  await edit();
  await expect(row('C').getByRole('button', { name: '刪除這款' })).toHaveCount(0);
  await row('B').getByRole('button', { name: '刪除這款' }).click();
  await expect(page.getByLabel('B 款名稱')).toBeHidden();
  await row('B').getByRole('button', { name: '復原' }).click();
  await expect(page.getByLabel('B 款名稱')).toHaveValue('小貓款');
  await row('B').getByRole('button', { name: '刪除這款' }).click();
  await add.click();
  await page.getByLabel('選 D 款的圖').setInputFiles(IMG2);
  await expect(page.getByAltText('D 款新的圖')).toBeVisible();
  await shot(page.locator('.hp-rules'), '刪除款式');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await saveBtn.click();
  await expect(page.locator('.hp-postcard strong')).toHaveText(['A 款', 'C 款', 'D 款']);
  await expect(page.locator('.hp-postcard img')).toHaveCount(3);
  await expect(page.locator('.hp-overview__row td').first()).toHaveText('C1');
  await shot(page.locator('.hp-gallery'), '計畫頁款式');
});

test('最多 10 款：開新計畫和編輯計畫都一樣', async ({ page }) => {
  await login(page, 'host@example.com', '/me', 'hostie');
  const add = page.getByRole('button', { name: '＋ 再加一款' });
  await page.goto('/?demo=1#/new');
  await page.getByLabel('計畫名稱').fill('十款盲片');
  await page.getByLabel(/盲片交換/).check();
  for (let i = 0; i < 8; i++) await add.click();
  await page.getByRole('button', { name: '送出計畫' }).click();
  await expect(page.getByRole('heading', { name: '十款盲片' })).toBeVisible();
  await expect(page.locator('.hp-postcard')).toHaveCount(9);
  await page.getByRole('button', { name: '編輯計畫內容' }).click();
  await add.click();
  await add.click(); // 第 11 款加不進去
  await expect(page.getByText('最多 10 款')).toBeVisible();
  await expect(page.locator('.hp-rules .hp-style')).toHaveCount(10);
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.locator('.hp-postcard strong').last()).toHaveText('J 款');
  await expect(page.locator('.hp-postcard')).toHaveCount(10);
  await shot(page.locator('.hp-gallery'), '十款計畫');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
