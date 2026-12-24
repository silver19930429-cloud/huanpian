// 沒登入的首頁：直接看得到能報名的計畫、主按鈕不用先登入
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const IMG = fileURLToPath(new URL('./fixtures/postcard.jpg', import.meta.url));

async function seed(page, open) {
  const img = 'data:image/jpeg;base64,' + readFileSync(IMG).toString('base64');
  await page.goto('/?demo=1#/changelog');
  await page.evaluate(({ img, open }) => {
    const plans = {};
    const mk = (id, title, n, extra = {}) => {
      plans[id] = {
        id, title, hostUid: 'u_h', hostHandle: 'hostie', visibility: 'public', closed: false, createdAt: n,
        sendBy: '2099-12-31', signupCloseDate: null, styles: [{ code: 'A', name: '', quantity: 3 }],
        images: { A: img }, slots: {}, entries: {}, addresses: {}, cards: {}, ...extra,
      };
    };
    for (let i = 1; i <= open; i++) mk(`o${i}`, `公開計畫${i}`, i);
    mk('full', '額滿的團', 90, { styles: [{ code: 'A', name: '', quantity: 1 }], slots: { A1: 'u_m' } });
    mk('closed', '截止的團', 91, { closed: true });
    mk('priv', '私人的團', 92, { visibility: 'private' });
    localStorage.setItem('hp-demo-db', JSON.stringify({ users: {}, session: null, profiles: {}, handles: {}, privates: {}, plans, notices: {} }));
  }, { img, open });
  await page.goto('/?demo=1#/');
}

test('沒登入的首頁：能報名的計畫橫向輪播，點進去就是計畫頁', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await seed(page, 12);
  const box = page.locator('.hp-open-now');
  const track = box.locator('.hp-carousel');
  await expect(box.locator('.hp-product')).toHaveCount(10);
  await expect(box.locator('.hp-product img')).toHaveCount(10);
  for (const t of ['額滿的團', '截止的團', '私人的團', '載入中']) await expect(box).not.toContainText(t);
  await expect(box.getByRole('link', { name: '看全部 12 個' })).toBeVisible();
  await expect(page.locator('.hp-hero__note')).toHaveText('※地址只有寄件雙方看得到，若有隱私需求建議改使用郵政信箱');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // 看得到時會自己往前
  const left = () => track.evaluate((el) => el.scrollLeft);
  await track.scrollIntoViewIfNeeded();
  await expect.poll(left, { timeout: 10_000 }).toBeGreaterThan(50);
  // 按過箭頭後不再自動動；在開頭往回按會到最後面
  await box.getByRole('button', { name: '下一個' }).click();
  await page.waitForTimeout(1000);
  const stopped = await left();
  await page.waitForTimeout(4500);
  expect(await left()).toBe(stopped);
  await track.evaluate((el) => el.scrollTo({ left: 0, behavior: 'instant' }));
  await box.getByRole('button', { name: '上一個' }).click();
  await expect(box.locator('.hp-product').last()).toBeInViewport({ ratio: 0.9 });

  await box.locator('.hp-product').last().click();
  await expect(page.locator('.hp-plan-head')).toBeVisible();
  expect(errors).toEqual([]);
});

test('沒登入的首頁：計畫放得下時不輪播、沒有箭頭', async ({ page }) => {
  await seed(page, 2);
  await expect(page.locator('.hp-product')).toHaveCount(2);
  await expect(page.locator('.hp-carousel__arrows')).toBeHidden();
});

test('沒登入的首頁：主按鈕直接看公開計畫，開團才要登入；沒有計畫時有空狀態', async ({ page }) => {
  await seed(page, 0);
  await expect(page.locator('.hp-open-now')).toContainText('現在沒有能報名的計畫');
  await page.getByRole('link', { name: '看進行中的公開計畫' }).click();
  await expect(page.getByRole('heading', { name: '公開計畫', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: '已完成' })).toHaveCount(0); // 沒有完成的就不顯示這區
  await page.goto('/?demo=1#/');
  await page.getByRole('link', { name: '我要開團' }).click();
  await expect(page).toHaveURL(/#\/login\?next=%2Fnew/);
});
