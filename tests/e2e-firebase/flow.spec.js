// 真正的 Firebase 版本（Auth + Firestore 模擬器 + 正式權限規則）
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const IMG = fileURLToPath(new URL('../e2e/fixtures/postcard.jpg', import.meta.url));
const IMG2 = fileURLToPath(new URL('../../public/icon-192-v2.png', import.meta.url));
const AUTH = 'http://127.0.0.1:9099';
const PROJECT = 'demo-huanpian';

async function verifyAllEmails() {
  const res = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:query`, {
    method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: '{}',
  });
  const { userInfo = [] } = await res.json();
  for (const u of userInfo) {
    await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:update`, {
      method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ localId: u.localId, emailVerified: true }),
    });
  }
}

/** 從模擬器讀出所有站內通知（不經過權限規則） */
async function readNotices() {
  const res = await fetch(`http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents:runQuery`, {
    method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'notices', allDescendants: true }] } }),
  });
  return (await res.json()).filter((r) => r.document).map((r) => ({
    uid: r.document.name.split('/users/')[1].split('/')[0],
    title: r.document.fields.title.stringValue,
    body: r.document.fields.body.stringValue,
  }));
}
/** 等某則通知出現 */
async function expectNotice(match) {
  await expect.poll(async () => (await readNotices()).filter(match).length, { timeout: 10_000 }).toBeGreaterThan(0);
  return (await readNotices()).filter(match).at(-1);
}

async function register(page, email, handle, addressLine) {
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
  await page.getByLabel('收件人姓名').fill(`${handle} 本人`);
  await page.getByLabel('郵遞區號').fill('100');
  await page.getByLabel('地址', { exact: true }).fill(addressLine);
  await page.getByRole('button', { name: '儲存收件資料' }).click();
  await expect(page.getByText('已儲存')).toBeVisible();
}

test('Firebase：註冊驗證、開團、報名、地址權限', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const run = Date.now().toString(36);

  await page.goto('/#/login?next=%2Fme');
  await register(page, `host-${run}@example.com`, `host_${run}`, '台北市主揪路 1 號');

  await page.getByRole('link', { name: '開新計畫' }).click();
  await page.getByLabel('計畫名稱').fill('模擬器換片');
  await page.locator('input[type=file]').setInputFiles(IMG);
  await expect(page.locator('.hp-style__img img')).toBeVisible();
  await page.getByLabel('數量').fill('1');
  await page.getByRole('button', { name: '送出計畫' }).click();
  await expect(page.getByRole('heading', { name: '模擬器換片' })).toBeVisible();
  await expect(page.locator('.hp-postcard img')).toBeVisible();
  const planUrl = page.url();
  await expect(page.locator('.hp-ptt')).toHaveValue(new RegExp(`:5198/p/${planUrl.split('/p/')[1]}`)); // 分享文字用有預覽的網址
  // 主揪事後補充說明、幫款式取名（真的寫進 Firestore，重新整理後還在）
  await page.getByRole('button', { name: '編輯計畫內容' }).click();
  await page.getByLabel('說明').fill('補充：請寫上你的城市');
  await page.getByLabel('寄出期限').fill('2099-01-20');
  await page.getByLabel('A 款名稱').fill('聖誕樹款');
  await page.getByLabel('A 款數量').fill('3');
  const oldImg = await page.locator('.hp-postcard img').getAttribute('src');
  await page.getByLabel('換 A 款的圖').setInputFiles(IMG2);
  await expect(page.getByAltText('A 款新的圖')).toBeVisible();
  await page.getByLabel('卡片', { exact: true }).check();
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.getByText('已更新計畫內容')).toBeVisible();
  await page.reload();
  await expect(page.getByText('補充：請寫上你的城市')).toBeVisible();
  await expect(page.locator('.hp-plan-head')).toContainText('1/20 前寄出');
  await expect(page.locator('.hp-postcard figcaption')).toContainText('聖誕樹款');
  await expect(page.locator('.hp-remain')).toHaveText('剩 3 / 3 張');
  expect(await page.locator('.hp-postcard img').getAttribute('src')).not.toBe(oldImg);
  // 再改回 1 張（還沒有人報名，可以變少）
  await page.getByRole('button', { name: '編輯計畫內容' }).click();
  await page.getByLabel('A 款數量').fill('1');
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.locator('.hp-remain')).toHaveText('剩 1 / 1 張');
  await expect(page.locator('.hp-plan-head .hp-cat--card')).toHaveText('卡片');
  // 新增 B、C 兩款（圖和款式真的寫進 Firestore）
  await page.getByRole('button', { name: '編輯計畫內容' }).click();
  for (const code of ['B', 'C']) {
    await page.getByRole('button', { name: '＋ 再加一款' }).click();
    await page.getByLabel(`選 ${code} 款的圖`).setInputFiles(IMG2);
    await expect(page.getByAltText(`${code} 款新的圖`)).toBeVisible();
    await page.getByLabel(`${code} 款數量`).fill('1');
  }
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.locator('.hp-postcard img')).toHaveCount(3);
  // 刪掉中間的 B
  await page.getByRole('button', { name: '編輯計畫內容' }).click();
  await page.locator('.hp-rules .hp-style').nth(1).getByRole('button', { name: '刪除這款' }).click();
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.locator('.hp-postcard strong')).toHaveText(['A 款', 'C 款']);
  await page.reload();
  await expect(page.locator('.hp-postcard strong')).toHaveText(['A 款', 'C 款']);
  await expect(page.locator('.hp-postcard img')).toHaveCount(2);

  // 片友
  await page.getByRole('link', { name: `host_${run}` }).click();
  await page.getByRole('button', { name: '登出' }).click();
  await expect(page.getByRole('heading', { name: '寫信、卡片、明信片交換，不用再翻留言' })).toBeVisible();
  // 沒登入也能在公開計畫頁看到（新計畫預設公開）
  await page.locator('.hp-hero').getByRole('link', { name: '看公開中的計畫' }).click();
  await expect(page.locator('.hp-plan-card', { hasText: '模擬器換片' })).toBeVisible();
  await page.goto(`/#/login?next=${encodeURIComponent('/p/' + planUrl.split('/p/')[1])}`);
  await register(page, `amy-${run}@example.com`, `amy_${run}`, '新北市片友街 2 號');
  // 社群帳號（Firebase 權限：只能改 socials）
  await page.getByRole('link', { name: `amy_${run}` }).click();
  await page.getByRole('button', { name: '＋ 新增社群帳號' }).click();
  await page.getByLabel('平台').selectOption('threads');
  await page.getByLabel('帳號', { exact: true }).fill('@amy.cards');
  await page.getByRole('button', { name: '儲存社群帳號' }).click();
  await expect(page.getByRole('link', { name: 'Threads：amy.cards' })).toBeVisible();

  await page.goto(planUrl);
  await page.getByLabel(/A 款/).check();
  await page.getByLabel(/C 款/).check(); // B 刪掉後，C 款一樣要報得了名
  await page.getByRole('button', { name: '確認報名' }).click();
  await expect(page.getByRole('heading', { name: '你已報名：A1、C1' })).toBeVisible();
  await expect(page.getByText('台北市主揪路 1 號')).toBeVisible();
  // 通知：主揪收到報名通知
  const signupNotice = await expectNotice((n) => n.title === `amy_${run} 報名了「模擬器換片」`);
  expect(signupNotice.body).toContain('A1');
  await expect(page.locator('.hp-badge')).toHaveText('額滿');
  await expect(page.locator('.hp-overview__row').getByRole('link', { name: 'Threads：amy.cards' })).toBeVisible();

  await page.getByRole('link', { name: '我的計畫' }).click();
  await expect(page.getByText('我參加的（1）')).toBeVisible();

  // 取消報名 → 名額回來
  await page.goto(planUrl);
  await page.getByRole('button', { name: '取消報名' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '取消報名' }).click();
  await expect(page.locator('.hp-badge')).toHaveText('報名中');

  // 第 2 階段：重新報名 → 片友回報寄出（附照片）→ 不能再自己取消
  await page.getByLabel(/A 款/).check();
  await page.getByRole('button', { name: '確認報名' }).click();
  await expect(page.getByRole('heading', { name: '你已報名：A1' })).toBeVisible();
  // 延期一次（Firebase 權限：只有寄件人、寄出前）
  await page.getByRole('button', { name: '延期 2 週' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '延期' }).click();
  await expect(page.getByText('已延期 2 週')).toBeVisible();
  await page.getByLabel(/A1 寄給主揪/).check();
  await page.getByLabel(/附一張寄出的照片/).setInputFiles(IMG);
  await expect(page.locator('.hp-photo-pick__preview img')).toBeVisible();
  await page.getByRole('button', { name: '回報寄出（1 張）' }).click();
  await expect(page.getByText('都寄出了，辛苦了！')).toBeVisible();
  await expect(page.getByRole('button', { name: '取消報名' })).toHaveCount(0);
  // 通知：主揪收到「已經寄出」
  const sentToHost = (n) => n.title === `amy_${run} 已經寄出給你了` && n.body.includes('A1');
  await expectNotice(sentToHost);
  // 撤回後同一張再寄一次：主揪要再收到一次通知
  await page.getByRole('button', { name: '撤回' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '撤回' }).click();
  await page.getByLabel(/A1 寄給主揪/).check();
  await page.getByLabel(/附一張寄出的照片/).setInputFiles(IMG);
  await page.getByRole('button', { name: '回報寄出（1 張）' }).click();
  await expect(page.getByText('都寄出了，辛苦了！')).toBeVisible();
  await expect.poll(async () => (await readNotices()).filter(sentToHost).length, { timeout: 10_000 }).toBe(2);

  // 主揪：回報收到（留言）、回報寄出；看得到片友的寄出照片
  await page.getByRole('link', { name: `amy_${run}` }).click();
  await page.getByRole('button', { name: '登出' }).click();
  await expect(page.getByRole('heading', { name: '寫信、卡片、明信片交換，不用再翻留言' })).toBeVisible();
  await page.goto(`/#/login?next=${encodeURIComponent('/p/' + planUrl.split('/p/')[1])}`);
  await page.getByLabel('Email').fill(`host-${run}@example.com`);
  await page.getByLabel('密碼').fill('secret123');
  await page.locator('form').getByRole('button', { name: '登入' }).click();
  await expect(page.getByRole('heading', { name: '模擬器換片' })).toBeVisible();
  // 站內通知：標頭有紅點，通知頁看得到報名和寄出，看過後紅點消失
  await expect(page.locator('.hp-nav__notices .hp-dot')).toBeVisible();
  await page.getByRole('link', { name: '通知' }).click();
  await expect(page.getByText(`amy_${run} 報名了「模擬器換片」`).first()).toBeVisible();
  await expect(page.getByText(`amy_${run} 已經寄出給你了`)).toHaveCount(2);
  await page.getByText(`amy_${run} 已經寄出給你了`).first().click();
  await expect(page.getByRole('heading', { name: '模擬器換片' })).toBeVisible();
  await expect(page.locator('.hp-nav__notices .hp-dot')).toBeHidden();
  // 從通知點進來，「確認收到」表單已經打開
  await expect(page.locator('.hp-donelist__focus').getByRole('button', { name: '確認收到' })).toBeVisible();
  await page.getByLabel('留言').fill('收到囉');
  await page.getByRole('button', { name: '確認收到' }).click();
  await expect(page.getByText('全部收到了！')).toBeVisible();
  // 通知：片友收到「主揪收到了」，帶留言
  const recvNotice = await expectNotice((n) => n.title === `host_${run} 收到你的片了`);
  expect(recvNotice.body).toContain('對方說：「收到囉」');
  // 按錯了：撤回「已收到」（通過正式權限規則），再回報一次，片友會再收到通知
  const gotRow = page.locator('.hp-donelist li', { hasText: '已收到' });
  await gotRow.getByRole('button', { name: '撤回' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '撤回' }).click();
  await expect(page.getByRole('heading', { name: '我要收的（1 張還沒收到）' })).toBeVisible();
  if (!(await page.getByRole('button', { name: '確認收到' }).isVisible())) await page.getByRole('button', { name: '收到了', exact: true }).click();
  await page.getByLabel('留言').fill('這次真的收到了');
  await page.getByRole('button', { name: '確認收到' }).click();
  await expect(page.getByText('全部收到了！')).toBeVisible();
  await expectNotice((n) => n.title === `host_${run} 收到你的片了` && n.body.includes('這次真的收到了'));
  // 主揪還沒寄，先改寄出期限：片友收到通知（真的經過伺服器）
  await page.getByRole('button', { name: '編輯計畫內容' }).click();
  await page.getByLabel('寄出期限').fill('2099-02-15');
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.getByText('已更新，也通知片友了')).toBeVisible();
  await expect(page.locator('.hp-plan-head')).toContainText('2/15 前寄出');
  await expectNotice((n) => n.title === '「模擬器換片」的寄出期限改成 2/15');
  await page.getByLabel(/A1 寄給 amy/).check();
  await page.getByLabel(/附一張寄出的照片/).setInputFiles(IMG);
  await page.getByRole('button', { name: '回報寄出（1 張）' }).click();
  await expect(page.getByTestId('progress')).toHaveText('整個計畫共 2 張：已寄出 2 張、已收到 1 張');
  await page.getByRole('button', { name: '寄出照片' }).first().click();
  await expect(page.locator('img.hp-photo').first()).toBeVisible();
  // 通知：片友收到「主揪寄出了」
  await expectNotice((n) => n.title === `host_${run} 已經寄出給你了`);

  // 主揪刪除整個計畫：底下的報名、地址、照片都要真的刪掉
  await page.getByRole('button', { name: '刪除整個計畫' }).click();
  await expect(page.getByRole('dialog')).toContainText('已經有 1 位片友報名');
  await page.getByRole('dialog').getByRole('button', { name: '刪除計畫' }).click();
  await expect(page.getByText('已刪除計畫')).toBeVisible();
  // 報名的片友收到通知
  const delNotice = await expectNotice((n) => n.title === '「模擬器換片」已經被主揪刪除');
  expect(delNotice.body).toContain('A1');
  const planId = planUrl.split('/p/')[1];
  for (const name of ['entries', 'slots', 'cards', 'delays', 'photos', 'addresses', 'images']) {
    const res = await fetch(`http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents/plans/${planId}/${name}`, { headers: { Authorization: 'Bearer owner' } });
    expect((await res.json()).documents || [], name).toEqual([]);
  }
  await page.goto(planUrl);
  await expect(page.getByText('找不到這個計畫')).toBeVisible();

  expect(errors).toEqual([]);
});

test('Firebase：在別的分頁點驗證連結後，重新整理就能用（不會出現權限錯誤）', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const run = Date.now().toString(36);
  await page.goto('/#/login?next=%2Fme');
  await page.getByRole('button', { name: '註冊' }).click();
  await page.getByLabel('Email').fill(`late-${run}@example.com`);
  await page.getByLabel('密碼').fill('secret123');
  await page.locator('form').getByRole('button', { name: '註冊' }).click();
  await expect(page.getByRole('heading', { name: '請驗證你的 Email' })).toBeVisible();
  await verifyAllEmails();
  await page.goto('/#/me');
  await page.reload();
  await expect(page.getByLabel('ID', { exact: true })).toBeVisible();
  await expect(page.getByText('Missing or insufficient permissions')).toHaveCount(0);
  await expect(page.getByLabel('收件人姓名')).toBeVisible();
  await expect(page.locator('main')).not.toContainText('null'); // 新帳號的個人資料頁不能印出 null
  expect(errors).toEqual([]);
});

test('Firebase：斷線時按「送出計畫」會說明，網路恢復後不會自己冒出計畫', async ({ page }) => {
  const run = Date.now().toString(36);
  const title = `斷線換片${run}`;
  const count = async () => {
    const res = await fetch(`http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents:runQuery`, {
      method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'plans' }], where: { fieldFilter: { field: { fieldPath: 'title' }, op: 'EQUAL', value: { stringValue: title } } } } }),
    });
    return (await res.json()).filter((r) => r.document).length;
  };
  await page.goto('/#/login?next=%2Fme');
  await register(page, `off-${run}@example.com`, `off_${run}`, '台北市斷線路 1 號');
  await page.getByRole('link', { name: '開新計畫' }).click();
  await page.getByLabel('計畫名稱').fill(title);
  await page.getByLabel(/盲片交換/).check();

  // 手機顯示有網路、其實送不出去
  const writes = /127\.0\.0\.1:8080.*(Write|:commit|:batchGet)/;
  await page.route(writes, (r) => r.abort());
  const btn = page.locator('form.hp-form button.hp-btn--block');
  const label = await btn.textContent();
  await btn.click();
  await expect(btn).toHaveText('建立中…');
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/mobile-建立中.png` });
  await expect(page.locator('#hp-toast')).toHaveText('網路不穩，請稍後', { timeout: 45_000 });
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/mobile-沒網路提醒.png` });
  await expect(btn).toHaveText(label);
  await expect(page.getByLabel('計畫名稱')).toHaveValue(title); // 填的東西還在

  await page.unroute(writes);
  await page.waitForTimeout(5000);
  expect(await count()).toBe(0); // 沒有偷偷排隊
  await btn.click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  expect(await count()).toBe(1);
});

test('Firebase：代寫片從開團、寄空白片、收到、寄回到完成', async ({ page, browser }) => {
  const run = Date.now().toString(36);
  await page.goto('/#/login?next=%2Fme');
  await register(page, `wh-${run}@example.com`, `wh_${run}`, '台北市主揪路 1 號');
  await page.getByRole('link', { name: '開新計畫' }).click();
  await page.getByLabel('計畫名稱').fill(`代寫${run}`);
  await page.getByLabel(/^代寫片/).check();
  await page.getByLabel('想請片友寫什麼').fill('寫一段旅行回憶');
  await page.locator('input[type=file]').setInputFiles(IMG);
  await expect(page.locator('.hp-style__img img')).toBeVisible();
  await page.getByRole('button', { name: '送出計畫' }).click();
  await expect(page.getByRole('heading', { name: `代寫${run}` })).toBeVisible();
  const url = page.url();
  await page.getByRole('button', { name: '編輯計畫內容' }).click();
  await page.getByLabel('想請片友寫什麼').fill('推薦一首歌');
  await page.getByLabel('片友收到後，幾天內要寄回').fill('7');
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.locator('.hp-rules')).toContainText('推薦一首歌');

  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true });
  const amy = await ctx.newPage();
  await amy.goto(`/#/login?next=${encodeURIComponent('/p/' + url.split('/p/')[1])}`);
  await register(amy, `wa-${run}@example.com`, `wa_${run}`, '新北市片友街 2 號');
  await amy.goto(url);
  await amy.getByRole('button', { name: '確認報名' }).click();
  await expect(amy.locator('.hp-mycards')).toContainText('A1 要等空白片寄到');

  const send = async (p) => {
    const mine = p.locator('.hp-mycards');
    await mine.getByRole('checkbox').first().check();
    await mine.locator('input[type=file]').first().setInputFiles(IMG);
    await mine.getByRole('button', { name: '回報寄出（1 張）' }).click();
    await expect(mine).toContainText('都寄出了');
  };
  const receive = async (p) => {
    await p.locator('.hp-mycards').getByRole('button', { name: '收到了', exact: true }).click();
    await p.getByRole('button', { name: '確認收到' }).click();
    await expect(p.locator('.hp-mycards')).toContainText('全部收到了');
  };
  await page.reload();
  await page.getByRole('button', { name: '編輯計畫內容' }).click();
  await page.getByLabel('片友收到後，幾天內要寄回').fill('14'); // 有人報名後可以加長
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.locator('.hp-rules')).toContainText('14 天內寫好寄回');
  await send(page);
  const n = await expectNotice((x) => x.title === `wh_${run} 已經寄出給你了`);
  expect(n.body).toContain('14 天內寫好寄回');
  await amy.reload();
  await receive(amy);
  await expect(amy.locator('.hp-mycards')).toContainText('主揪想請你寫：推薦一首歌');
  await amy.getByRole('button', { name: '延期 2 週' }).click(); // 收到後才能延期
  await amy.getByRole('button', { name: '延期', exact: true }).click();
  await expect(amy.getByText('已延期 2 週')).toBeVisible();
  await send(amy);
  await page.reload();
  await receive(page);
  await expect(page.locator('.hp-plan-head .hp-badge')).toHaveText('已完成');

  // 都收到了：雙方刪除收件資料，計畫裡的那一份也真的刪掉（通過正式權限規則）
  const planAddresses = async () => {
    const res = await fetch(`http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents/plans/${url.split('/p/')[1]}/addresses`, { headers: { Authorization: 'Bearer owner' } });
    return ((await res.json()).documents || []).length;
  };
  expect(await planAddresses()).toBe(2);
  for (const p of [page, amy]) {
    await p.goto('/#/me');
    await p.getByRole('button', { name: '刪除收件資料' }).click();
    await expect(p.getByRole('dialog')).toContainText(`也會一起刪掉：「代寫${run}」`);
    await p.getByRole('dialog').getByRole('button', { name: '刪除' }).click();
    await expect(p.getByText('已刪除收件資料')).toBeVisible();
    await p.reload();
    await expect(p.getByLabel('地址', { exact: true })).toHaveValue('');
  }
  expect(await planAddresses()).toBe(0);

  // 片友刪除帳號：登入帳號和個人資料真的不見，計畫裡的名字改成匿名
  const doc = async (path) => (await fetch(`http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents/${path}`, { headers: { Authorization: 'Bearer owner' } })).status;
  expect(await doc(`handles/wa_${run}`)).toBe(200);
  await amy.locator('.hp-delete-account summary').click();
  await amy.getByLabel('輸入「刪除」確認').fill('刪除');
  await amy.getByRole('button', { name: '永久刪除帳號' }).click();
  await expect(amy.getByText('帳號已刪除')).toBeVisible();
  expect(await doc(`handles/wa_${run}`)).toBe(404);
  await amy.goto('/#/login');
  await amy.getByLabel('Email').fill(`wa-${run}@example.com`);
  await amy.getByLabel('密碼').fill('secret123');
  await amy.locator('form').getByRole('button', { name: '登入' }).click();
  await expect(amy.getByText('email 或密碼不對')).toBeVisible();
  await page.goto(url);
  await expect(page.locator('.hp-overview__row')).toContainText('已離開的片友');
  expect((await readNotices()).filter((n) => `${n.title}${n.body}`.includes(`wa_${run}`))).toEqual([]);
  await ctx.close();
});

test('Firebase：贈片從開團、寄出到片友收到就完成；片友看不到主揪地址', async ({ page, browser }) => {
  const run = Date.now().toString(36);
  await page.goto('/#/login?next=%2Fme');
  await register(page, `gh-${run}@example.com`, `gh_${run}`, '台北市主揪路 1 號');
  await page.getByRole('link', { name: '開新計畫' }).click();
  await page.getByLabel('計畫名稱').fill(`贈片${run}`);
  await page.getByLabel(/^贈片/).check();
  await page.locator('input[type=file]').setInputFiles(IMG);
  await expect(page.locator('.hp-style__img img')).toBeVisible();
  await page.getByRole('button', { name: '送出計畫' }).click();
  await expect(page.getByRole('heading', { name: `贈片${run}` })).toBeVisible();
  const url = page.url();

  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true });
  const amy = await ctx.newPage();
  await amy.goto(`/#/login?next=${encodeURIComponent('/p/' + url.split('/p/')[1])}`);
  await register(amy, `ga-${run}@example.com`, `ga_${run}`, '新北市片友街 2 號');
  await amy.goto(url);
  await amy.getByRole('button', { name: '確認報名' }).click();
  await expect(amy.locator('.hp-action')).toContainText('不用回寄');
  await expect(amy.getByText('台北市主揪路 1 號')).toHaveCount(0);
  await expect(amy.locator('.hp-mycards')).not.toContainText('我要寄的');

  await page.reload();
  const mine = page.locator('.hp-mycards');
  await mine.getByRole('checkbox').first().check();
  await mine.locator('input[type=file]').first().setInputFiles(IMG);
  await mine.getByRole('button', { name: '回報寄出（1 張）' }).click();
  await expect(mine).toContainText('都寄出了');
  await amy.reload();
  await amy.locator('.hp-mycards').getByRole('button', { name: '收到了', exact: true }).click();
  await amy.getByRole('button', { name: '確認收到' }).click();
  await expect(amy.locator('.hp-plan-head .hp-badge')).toHaveText('已完成');
  await page.reload();
  await expect(page.locator('.hp-plan-head .hp-badge')).toHaveText('已完成');
  await ctx.close();
});
