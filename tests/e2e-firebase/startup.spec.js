// 打開網站時：手機不用等 Google 登入的隱藏頁面（gapi），只有剛從 Google 登入跳回來時才載入
import { test, expect } from '@playwright/test';

test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });

test('手機平常打開不載入 Google 登入元件，登入跳回來時才載入', async ({ page }) => {
  const gapi = [];
  await page.route('https://apis.google.com/**', (route) => { gapi.push(route.request().url()); return route.abort(); });

  await page.goto('/#/explore');
  await expect(page.getByRole('heading', { name: '公開計畫', level: 1 })).toBeVisible();
  expect(gapi).toHaveLength(0);

  await page.evaluate(() => sessionStorage.setItem('hp-google-redirect', '1'));
  await page.reload();
  await expect.poll(() => gapi.length).toBeGreaterThan(0);
  expect(await page.evaluate(() => sessionStorage.getItem('hp-google-redirect'))).toBeNull();
});
