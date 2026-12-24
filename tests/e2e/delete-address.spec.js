// 個人資料：刪除收件資料，連同已經用不到的計畫裡那一份
import { test, expect } from '@playwright/test';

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


test('刪除收件資料：交換中的先留著，用不到的一起刪；重新開放報名要先填回來', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await setup(page, 'hostie');
  await page.goto('/?demo=1#/new');
  await page.getByLabel('計畫名稱').fill('刪址換片');
  await page.getByLabel(/盲片交換/).check();
  await page.getByRole('button', { name: '送出計畫' }).click();
  await expect(page.getByRole('heading', { name: '刪址換片' })).toBeVisible();
  const url = page.url();
  const addresses = () => page.evaluate(() => Object.keys(Object.values(JSON.parse(localStorage.getItem('hp-demo-db')).plans)[0].addresses));
  const remove = page.getByRole('button', { name: '刪除收件資料' });
  const dialog = page.locator('dialog');

  // 還在開放報名：預設地址刪掉，計畫裡的先留著
  await page.goto('/?demo=1#/me');
  await remove.click();
  await expect(dialog).toContainText('「刪址換片」還在交換');
  await dialog.getByRole('button', { name: '取消' }).click();
  await expect(page.locator('.hp-address')).toContainText('hostie 路 1 號'); // 取消就什麼都沒變
  await remove.scrollIntoViewIfNeeded();
  await shot(page, '個人資料-刪除收件資料');
  await remove.click();
  await shot(page, '刪除收件資料-確認');
  await dialog.getByRole('button', { name: '刪除' }).click();
  await expect(page.getByText('已刪除收件資料')).toBeVisible();
  await expect(page.getByLabel('地址', { exact: true })).toHaveValue('');
  expect(await addresses()).toHaveLength(1);
  await remove.click();
  await expect(page.getByText('收到片後才能刪')).toBeVisible();

  // 截止、沒有人報名：用不到了，可以刪乾淨
  await page.goto(url);
  await page.getByRole('button', { name: '截止報名' }).click();
  await expect(page.getByRole('button', { name: '重新開放' })).toBeVisible();
  await page.goto('/?demo=1#/me');
  await remove.click();
  await expect(dialog).toContainText('也會一起刪掉：「刪址換片」');
  await dialog.getByRole('button', { name: '刪除' }).click();
  await expect.poll(addresses).toHaveLength(0);

  // 重新開放：沒有地址會擋下來，填好就可以
  await page.goto(url);
  await page.getByRole('button', { name: '重新開放' }).click();
  await expect(page.getByText('收件資料已經刪除')).toBeVisible();
  await page.goto('/?demo=1#/me');
  await page.getByLabel('收件人姓名').fill('hostie');
  await page.getByLabel('郵遞區號').fill('100');
  await page.getByLabel('地址', { exact: true }).fill('新家 2 號');
  await page.getByRole('button', { name: '儲存收件資料' }).click();
  await expect(page.locator('.hp-address')).toContainText('新家 2 號');
  await page.goto(url);
  await page.getByRole('button', { name: '重新開放' }).click();
  await expect(page.getByRole('button', { name: '截止報名' })).toBeVisible();
  expect(await addresses()).toHaveLength(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test('刪除帳號：交換沒完成會擋下來；刪掉後名字改匿名，不能再用原本的資料', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await setup(page, 'hostie');
  await page.goto('/?demo=1#/new');
  await page.getByLabel('計畫名稱').fill('告別換片');
  await page.getByLabel(/盲片交換/).check();
  await page.getByRole('button', { name: '送出計畫' }).click();
  await expect(page.getByRole('heading', { name: '告別換片' })).toBeVisible();
  const url = page.url();
  await page.getByRole('button', { name: '換一個身分' }).click();
  await setup(page, 'amy');
  await page.goto(url);
  await page.getByLabel(/A 款/).check();
  await page.getByRole('button', { name: '確認報名' }).click();
  await expect(page.getByRole('heading', { name: '你已報名：A1' })).toBeVisible();

  const box = page.locator('.hp-delete-account');
  const go = page.getByRole('button', { name: '永久刪除帳號' });
  await page.goto('/?demo=1#/me');
  await box.locator('summary').click();
  await expect(go).toBeDisabled(); // 沒打「刪除」不能按
  await page.getByLabel('輸入「刪除」確認').fill('刪除');
  await go.scrollIntoViewIfNeeded();
  await shot(box, '刪除帳號');
  await go.click();
  await expect(box.getByRole('link', { name: '告別換片' })).toBeVisible();
  await expect(box).toContainText('完成後才能刪除帳號');
  await shot(box, '刪除帳號-還有交換');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // 雙方都收到了
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('hp-demo-db'));
    const p = Object.values(db.plans)[0];
    const [amy] = Object.keys(p.entries);
    const card = (dir, from, to) => ({ slot: 'A1', dir, from, to, status: 'received', sentAt: '2026-01-01', receivedAt: '2026-01-05', message: '' });
    p.cards = { 'A1-h2m': card('h2m', p.hostUid, amy), 'A1-m2h': card('m2h', amy, p.hostUid) };
    localStorage.setItem('hp-demo-db', JSON.stringify(db));
  });
  await go.click();
  await expect(page.getByText('帳號已刪除')).toBeVisible();
  await expect(page.locator('.hp-hero')).toBeVisible(); // 已經登出，回到入口頁
  await page.goto(url);
  await expect(page.locator('.hp-overview__row')).toContainText('已離開的片友');
  await expect(page.locator('.hp-overview__row')).not.toContainText('amy');
  await page.locator('.hp-overview').scrollIntoViewIfNeeded();
  await shot(page.locator('.hp-overview'), '刪除帳號-對方看到');

  // 同一個 Email 再登入就是全新的帳號，ID 也可以再用
  await setup(page, 'amy');
  expect(errors).toEqual([]);
});
