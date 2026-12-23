// 玩法五選一：同片交換、代寫片、贈片，以及公開計畫的玩法標籤與篩選
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const IMG = fileURLToPath(new URL('./fixtures/postcard.jpg', import.meta.url));
const SHOTS = process.env.SHOTS_DIR;
const shot = async (page, name, target) => {
  if (!SHOTS) return;
  await page.evaluate(() => { document.getElementById('hp-toast')?.remove(); document.activeElement?.blur(); return document.fonts.ready; });
  await (target || page).screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png`, ...(target ? {} : { fullPage: true }) });
};
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

async function enter(page, name) {
  await page.getByLabel('Email').fill(`${name}@example.com`);
  await page.getByLabel('密碼').fill('secret123');
  await page.locator('form').getByRole('button', { name: '登入' }).click();
}
async function setup(page, name) {
  await page.getByLabel('ID', { exact: true }).fill(name);
  await page.getByRole('button', { name: '設定 ID' }).click();
  await expect(page.locator('.hp-id')).toHaveText(name);
  await page.getByLabel('收件人姓名').fill(name);
  await page.getByLabel('郵遞區號').fill('100');
  await page.getByLabel('地址', { exact: true }).fill('台北市中正區範例路 1 號');
  await page.getByRole('button', { name: '儲存收件資料' }).click();
}
async function switchTo(page, name, url) {
  await page.getByRole('button', { name: '換一個身分' }).click();
  await enter(page, name);
  await expect(page.locator('.hp-nav__me')).toBeVisible();
  if (url) await page.goto(url);
}
async function newPlan(page, title, kind, more = async () => {}) {
  await page.getByRole('link', { name: '開新計畫' }).first().click();
  await page.getByLabel('計畫名稱').fill(title);
  await page.getByRole('radio', { name: new RegExp(`^${kind}`) }).check();
  if (kind !== '盲片交換') {
    await page.locator('input[type=file]').setInputFiles(IMG);
    await expect(page.locator('.hp-style__img img')).toBeVisible();
  }
  await more();
  await page.getByRole('button', { name: '送出計畫' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  return page.url();
}

test('玩法按鈕：選了才出現各自的欄位；卡片只有三種；草稿記得', async ({ page }) => {
  await page.goto('/?demo=1#/login?next=%2Fnew');
  await enter(page, 'hostie');
  await setup(page, 'hostie');
  await page.getByRole('link', { name: '開新計畫' }).first().click();
  const kinds = page.locator('.hp-kind');
  const prompt = page.getByLabel('想請片友寫什麼');
  await expect(kinds.filter({ visible: true })).toHaveCount(5);
  await expect(page.getByRole('radio', { name: /^指定款式/ })).toBeChecked();
  await expect(prompt).toBeHidden();
  await shot(page, '玩法選單', page.locator('.hp-card', { has: page.locator('.hp-kind-pick') }));

  await kinds.filter({ hasText: '同片交換' }).click();
  await expect(page.getByText('片友手上要有同一款才能換')).toBeVisible();
  await kinds.filter({ hasText: '代寫片' }).click();
  await expect(page.getByText('片友手上要有同一款才能換')).toBeHidden();
  await expect(page.getByText('你要在這天前寄出空白片')).toBeVisible();
  await expect(page.getByLabel('片友收到後，幾天內要寄回')).toHaveValue('14');
  await prompt.fill('推薦一首歌');
  await page.getByLabel('片友收到後，幾天內要寄回').fill('21');
  await shot(page, '選代寫片', page.locator('.hp-card', { has: page.locator('.hp-kind-pick') }));
  await noOverflow(page);

  await page.reload();
  await page.getByRole('button', { name: '繼續填寫' }).click();
  await expect(page.getByRole('radio', { name: /^代寫片/ })).toBeChecked();
  await expect(prompt).toHaveValue('推薦一首歌');
  await expect(page.getByLabel('片友收到後，幾天內要寄回')).toHaveValue('21');

  // 換成卡片：沒有代寫片，改回指定款式
  await page.getByLabel('卡片', { exact: true }).check();
  await expect(kinds.filter({ visible: true })).toHaveCount(3);
  await expect(page.getByRole('radio', { name: /^指定款式/ })).toBeChecked();
  await expect(prompt).toBeHidden();
});

test('代寫片：片友先收到空白片，才能寄回；期限從收到那天起算', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?demo=1#/login?next=%2Fnew');
  await enter(page, 'hostie');
  await setup(page, 'hostie');
  const url = await newPlan(page, '幫我寫一張', '代寫片', () => page.getByLabel('想請片友寫什麼').fill('寫一段旅行回憶'));
  await expect(page.locator('.hp-ptt')).toHaveValue(/想請你寫：寫一段旅行回憶/);
  // 編輯：可以改要寫什麼，不能換類別
  await page.getByRole('button', { name: '編輯計畫內容' }).click();
  await expect(page.locator('.hp-cat-pick')).toHaveCount(0);
  await page.getByLabel('想請片友寫什麼').fill('寫一段最難忘的旅行');
  await page.getByLabel('片友收到後，幾天內要寄回').fill('10'); // 還沒人報名，可以縮短
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.locator('.hp-rules')).toContainText('寫一段最難忘的旅行');

  await switchTo(page, 'amy');
  await setup(page, 'amy');
  await page.goto(url);
  await expect(page.locator('.hp-plan-head .hp-tag--kind')).toHaveText('代寫片');
  await expect(page.locator('.hp-rules')).toContainText('10 天內寫好寄回');
  await shot(page, '代寫片報名頁');
  await page.getByRole('button', { name: '確認報名' }).click();
  await expect(page.getByRole('heading', { name: '你已報名：A1' })).toBeVisible();
  const mine = page.locator('.hp-mycards');
  await expect(mine).toContainText('A1 要等空白片寄到');
  await expect(mine.getByRole('button', { name: /^回報寄出/ })).toHaveCount(0);
  await expect(page.locator('.hp-overview .hp-status--waiting')).toHaveText('等收到片');
  await shot(page, '代寫片等空白片');
  await noOverflow(page);

  await switchTo(page, 'hostie', url);
  // 有人報名了：只能加長
  const days = page.getByLabel('片友收到後，幾天內要寄回');
  await page.getByRole('button', { name: '編輯計畫內容' }).click();
  await expect(page.getByText('已經有人報名，只能加長，不能縮短。')).toBeVisible();
  await days.fill('9');
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(days).toBeVisible(); // 沒存成功，還在編輯
  await days.fill('14');
  await shot(page, '改寄回天數', page.locator('.hp-rules'));
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.locator('.hp-rules')).toContainText('14 天內寫好寄回');
  await mine.getByRole('checkbox').first().check();
  await mine.locator('input[type=file]').first().setInputFiles(IMG);
  await mine.getByRole('button', { name: '回報寄出（1 張）' }).click();
  await expect(mine).toContainText('都寄出了');

  await switchTo(page, 'amy', url);
  await expect(mine).toContainText('A1 要等空白片寄到'); // 主揪寄出了、但還沒收到
  await mine.getByRole('button', { name: '收到了', exact: true }).click();
  await mine.getByRole('button', { name: '確認收到' }).click();
  await expect(mine).toContainText('主揪想請你寫：寫一段最難忘的旅行');
  const due = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 14); return `${d.getMonth() + 1}/${d.getDate()} 前寄出`; });
  await expect(mine.locator('.hp-sendrow__due')).toContainText(due);
  await shot(page, '代寫片要寄回', mine);
  await mine.getByRole('checkbox').first().check();
  await mine.locator('input[type=file]').first().setInputFiles(IMG);
  await mine.getByRole('button', { name: '回報寄出（1 張）' }).click();
  await expect(mine).toContainText('都寄出了');

  await switchTo(page, 'hostie', url);
  await mine.getByRole('button', { name: '收到了', exact: true }).click();
  await mine.getByRole('button', { name: '確認收到' }).click();
  await expect(page.locator('.hp-plan-head .hp-badge')).toHaveText('已完成');
  expect(errors).toEqual([]);
});

test('同片交換要勾「我手上有這款」；公開計畫有玩法標籤，選明信片後可以篩選', async ({ page }) => {
  await page.goto('/?demo=1#/login?next=%2Fnew');
  await enter(page, 'hostie');
  await setup(page, 'hostie');
  await newPlan(page, '冬日風景', '指定款式');
  await newPlan(page, '猜猜是哪張', '盲片交換');
  await newPlan(page, '幫我寫一張', '代寫片');
  await newPlan(page, '多的送你', '贈片');
  const url = await newPlan(page, '小王子同片', '同片交換');

  await switchTo(page, 'amy');
  await setup(page, 'amy');
  await page.goto(url);
  await page.getByRole('button', { name: '確認報名' }).click();
  await expect(page.getByRole('heading', { name: '報名', exact: true })).toBeVisible(); // 沒勾不能送出
  await shot(page, '同片交換報名', page.locator('.hp-action'));
  await page.getByLabel(/我手上有這款明信片/).check();
  await page.getByRole('button', { name: '確認報名' }).click();
  await expect(page.getByRole('heading', { name: '你已報名：A1' })).toBeVisible();
  await expect(page.locator('.hp-action')).toContainText('1 張同一款給主揪');

  await page.locator('.hp-nav').getByRole('link', { name: '公開計畫' }).click();
  const filter = page.locator('.hp-kind-filter');
  await expect(filter).toHaveCount(0);
  await page.locator('.hp-cat-filter').getByRole('button', { name: /^明信片/ }).click();
  // 同片那個只有 1 張、已額滿，移到「進行中」，一樣算進數字
  await expect(filter.getByRole('button')).toHaveText(['全部5', '指定款式1', '盲片交換1', '同片交換1', '代寫片1', '贈片1']);
  await shot(page, '公開計畫玩法篩選');
  await noOverflow(page);
  await filter.getByRole('button', { name: /^代寫片/ }).click();
  await expect(page.locator('.hp-plan-card')).toHaveCount(1);
  await expect(page.locator('.hp-plan-card .hp-tag--kind')).toHaveText('代寫片');
  await page.reload();
  await expect(filter.getByRole('button', { name: /^代寫片/ })).toHaveAttribute('aria-pressed', 'true');
  await filter.getByRole('button', { name: /^同片交換/ }).click();
  await expect(page.getByText('現在沒有公開中的同片交換計畫。')).toBeVisible();
  await page.locator('.hp-cat-filter').getByRole('button', { name: /^全部/ }).click();
  await expect(filter).toHaveCount(0);
  await expect(page).not.toHaveURL(/play=/);
});

test('贈片：主揪寄出、片友按收到就完成，片友不用寄、也看不到主揪地址', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?demo=1#/login?next=%2Fnew');
  await enter(page, 'hostie');
  await setup(page, 'hostie');
  const url = await newPlan(page, '多的明信片送你', '贈片', async () => {
    await expect(page.getByText('片友不用回寄，收到後按「收到了」就完成')).toBeVisible();
    await page.locator('.hp-more-settings summary').click();
    await expect(page.getByLabel('想收到的片')).toBeHidden();
    await expect(page.getByLabel('報名截止日')).toBeVisible();
    await shot(page, '選贈片', page.locator('.hp-card', { has: page.locator('.hp-kind-pick') }));
    await noOverflow(page);
  });
  await expect(page.locator('.hp-ptt')).toHaveValue(/明信片贈送.*不用回寄/s);

  await switchTo(page, 'amy');
  await setup(page, 'amy');
  await page.goto(url);
  await expect(page.locator('.hp-plan-head .hp-tag--kind')).toHaveText('贈片');
  await expect(page.locator('.hp-rules')).toContainText('不用回寄');
  await shot(page, '贈片報名頁');
  await page.getByRole('button', { name: '確認報名' }).click();
  await expect(page.locator('.hp-action')).toContainText('張給你，不用回寄');
  await expect(page.getByText('主揪的收件資料')).toHaveCount(0);
  await expect(page.locator('.hp-action')).not.toContainText('null');
  const mine = page.locator('.hp-mycards');
  await expect(mine).toContainText('我要收的（1 張還沒收到）');
  await expect(mine).not.toContainText('我要寄的');
  await expect(page.locator('.hp-overview__cards th')).toHaveText(['編號', '主揪寄給我']);
  await shot(page, '贈片片友等收片');
  await noOverflow(page);

  await switchTo(page, 'hostie', url);
  await expect(mine).not.toContainText('我要收的');
  await shot(page, '贈片主揪要寄');
  await mine.getByRole('checkbox').first().check();
  await mine.locator('input[type=file]').first().setInputFiles(IMG);
  await mine.getByRole('button', { name: '回報寄出（1 張）' }).click();
  await expect(mine).toContainText('都寄出了');

  await switchTo(page, 'amy', url);
  await mine.getByRole('button', { name: '收到了', exact: true }).click();
  await mine.getByRole('button', { name: '確認收到' }).click();
  await expect(mine).toContainText('全部收到了');
  await expect(page.locator('.hp-plan-head .hp-badge')).toHaveText('已完成');
  await shot(page, '贈片完成');
  expect(errors).toEqual([]);
});
