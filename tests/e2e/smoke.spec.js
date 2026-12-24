// 主要流程走一遍（展示模式，不連 Firebase）：主揪開團 → 片友報名 → 互看地址 → 總表
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const IMG = fileURLToPath(new URL('./fixtures/postcard.jpg', import.meta.url));
const SHOTS = process.env.SHOTS_DIR;
const shot = async (page, name) => {
  if (SHOTS) await page.evaluate(() => document.fonts.ready);
  if (SHOTS) await page.addStyleTag({ content: '.hp-toast { display: none !important; }' }); // 截圖不要被提示泡泡擋住
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png`, fullPage: true });
};

async function loginAs(page, email) {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('密碼').fill('secret123');
  await page.locator('form').getByRole('button', { name: '登入' }).click();
}

async function setup(page, handle, addressLine) {
  await expect(page.getByRole('heading', { name: '第一步：設定你的 ID' })).toBeVisible();
  await page.getByLabel('ID', { exact: true }).fill(handle);
  await page.getByRole('button', { name: '設定 ID' }).click();
  await expect(page.locator('.hp-id')).toHaveText(handle);
  await page.getByLabel('收件人姓名').fill(`${handle} 本人`);
  await page.getByLabel('郵遞區號').fill('100');
  await page.getByLabel('地址', { exact: true }).fill(addressLine);
  await page.getByRole('button', { name: '儲存收件資料' }).click();
}

test('主揪開團、片友報名、互看地址、總表', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  // 首頁（沒登入）
  await page.goto('/?demo=1#/');
  await expect(page.getByRole('heading', { name: '寫信、卡片、明信片交換，不用再翻留言' })).toBeVisible();
  await shot(page, '01-home');

  // 主揪登入 → 設定 ID 與地址
  await page.getByRole('link', { name: '登入', exact: true }).click();
  await shot(page, '02-login');
  await loginAs(page, 'host@example.com');
  await setup(page, 'hostie', '台北市中正區主揪路 1 號');
  await shot(page, '03-profile');

  // 開新計畫
  await page.getByRole('link', { name: '開新計畫' }).click();
  await page.getByLabel('計畫名稱').fill('聖誕換片');
  await page.getByLabel('說明').fill('這次不訂主題，想寫什麼都可以！');
  await page.locator('input[type=file]').setInputFiles(IMG);
  await expect(page.locator('.hp-style__img img')).toBeVisible();
  await expect(page.getByLabel('數量')).toHaveValue('1'); // 預填 1 張
  await page.getByLabel('數量').fill('2');
  await expect(page.getByLabel('婉拒的片')).toBeHidden(); // 選填的收在「更多設定」
  await page.getByText('更多設定（選填）').click();
  await page.getByLabel('婉拒的片').fill('ibon 片');
  await expect(page.getByLabel('片友可以要求「穿雨衣」')).not.toBeChecked(); // 預設不勾
  await shot(page, '04-new-plan');
  await page.getByRole('button', { name: '送出計畫' }).click();

  await expect(page.getByRole('heading', { name: '聖誕換片' })).toBeVisible();
  await expect(page.locator('.hp-badge')).toHaveText('報名中');
  await expect(page.locator('.hp-remain')).toHaveText('剩 2 / 2 張');
  await expect(page.locator('.hp-ptt')).toHaveValue(/A 款 2 張/); // 預設是一般社群格式
  await page.getByRole('tab', { name: 'PTT 發文' }).click();
  await expect(page.locator('.hp-ptt')).toHaveValue(/A1~A2/);
  await expect(page.getByText('還沒有人報名。')).toBeVisible();
  await shot(page, '05-plan-host-empty');
  const planUrl = page.url();

  // 換成片友
  await page.getByRole('button', { name: '換一個身分' }).click();
  await loginAs(page, 'amy@example.com');
  await page.goto(planUrl);
  await expect(page.getByRole('heading', { name: '第一步：設定你的 ID' })).toBeVisible(); // 還沒設定就先帶去設定
  await setup(page, 'amy', '新北市板橋區片友街 2 號');
  await expect(page.getByRole('heading', { name: '報名' })).toBeVisible();

  // 留下社群帳號
  await page.getByRole('link', { name: 'amy' }).click();
  await page.getByRole('button', { name: '＋ 新增社群帳號' }).click();
  await page.getByLabel('平台').selectOption('instagram');
  await page.getByLabel('帳號', { exact: true }).fill('https://www.instagram.com/amy.cards/');
  await page.getByRole('button', { name: '儲存社群帳號' }).click();
  await expect(page.getByRole('link', { name: 'Instagram：amy.cards' })).toBeVisible();
  await shot(page, '06a-profile-socials');
  await page.goto(planUrl);
  await shot(page, '06-plan-signup');
  await expect(page.getByLabel(/A 款/)).toBeChecked(); // 只有一款時直接幫忙勾好
  await page.getByLabel(/A 款/).check();
  await page.getByRole('button', { name: '確認報名' }).click();
  await expect(page.getByRole('heading', { name: '你已報名：A1' })).toBeVisible();
  await expect(page.getByText('台北市中正區主揪路 1 號')).toBeVisible(); // 片友看得到主揪地址
  await expect(page.locator('.hp-remain')).toHaveText('剩 1 / 2 張');
  await expect(page.locator('.hp-overview__row')).toHaveCount(1);
  await expect(page.locator('.hp-overview__row').getByRole('link', { name: 'Instagram：amy.cards' }))
    .toHaveAttribute('href', 'https://www.instagram.com/amy.cards');
  await expect(page.locator('.hp-overview__row .hp-status')).toHaveText(['待寄出', '待寄出']);
  await expect(page.locator('.hp-overview__row th')).toHaveText(['編號', '主揪寄給我', '我寄給主揪']); // 用「我」來講
  await expect(page.locator('.hp-legend .hp-status')).toHaveText(['待寄出', '已寄出', '已收到', '逾期']);
  await shot(page, '07-plan-joined');

  // 片友的首頁列出參加的計畫
  await page.getByRole('link', { name: '我的計畫' }).click();
  await expect(page.getByText('我參加的（1）')).toBeVisible();

  // 換第三個人：看不到 amy 的地址，也看不到主揪地址（還沒報名）
  await page.getByRole('button', { name: '換一個身分' }).click();
  await loginAs(page, 'bob@example.com');
  await page.goto(planUrl);
  await expect(page.getByText('新北市板橋區片友街 2 號')).toHaveCount(0);
  await expect(page.getByText('台北市中正區主揪路 1 號')).toHaveCount(0);

  // 回到主揪：看得到 amy 地址
  await page.getByRole('button', { name: '換一個身分' }).click();
  await loginAs(page, 'host@example.com');
  await page.goto(planUrl);
  await expect(page.locator('.hp-overview__row th')).toHaveText(['編號', '我寄給 amy', 'amy 寄給我']);
  await page.getByRole('button', { name: '看地址' }).click();
  await expect(page.getByText('新北市板橋區片友街 2 號')).toBeVisible();
  await shot(page, '08-plan-host-overview');

  // 主揪事後補充說明、幫款式取名；片友的編號不變
  await page.getByRole('button', { name: '編輯計畫內容' }).click();
  await page.getByLabel('說明').fill('這次不訂主題，想寫什麼都可以！\n補充：請寫上你的城市');
  await page.getByLabel('想收到的片').fill('手繪片');
  await page.getByLabel('A 款名稱').fill('聖誕樹款');
  await shot(page, '08b-plan-edit');
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.getByText('補充：請寫上你的城市')).toBeVisible();
  await expect(page.locator('.hp-rules')).toContainText('手繪片');
  await shot(page, '08c-plan-edited');
  await expect(page.locator('.hp-postcard figcaption')).toContainText('A 款 聖誕樹款');
  await expect(page.locator('.hp-remain')).toHaveText('剩 1 / 2 張');
  await expect(page.locator('.hp-overview__row td').first()).toHaveText('A1');
  // 取消不會存
  await page.getByRole('button', { name: '編輯計畫內容' }).click();
  await page.getByLabel('計畫名稱').fill('亂改');
  await page.getByRole('button', { name: '取消' }).click();
  await expect(page.getByRole('heading', { name: '聖誕換片' })).toBeVisible();

  // 移除報名收在「更多」裡；先跳出網站內的確認視窗，按「取消」不會移除
  await expect(page.getByRole('button', { name: '移除報名' })).toBeHidden();
  await page.locator('.hp-overview__row summary', { hasText: '更多' }).click();
  await shot(page, '09a-more-menu');
  await page.getByRole('button', { name: '移除報名' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '取消' }).click();
  await expect(page.locator('.hp-overview__row')).toHaveCount(1);
  if (!(await page.getByRole('button', { name: '移除報名' }).isVisible())) await page.locator('.hp-overview__row summary', { hasText: '更多' }).click();
  await page.getByRole('button', { name: '移除報名' }).click();
  await expect(page.getByRole('dialog')).toContainText('確定要移除 amy 的報名嗎？');
  await shot(page, '09-confirm-dialog');
  await page.getByRole('dialog').getByRole('button', { name: '移除' }).click();
  await expect(page.getByText('還沒有人報名。')).toBeVisible();
  await expect(page.locator('.hp-remain')).toHaveText('剩 2 / 2 張');

  // 主揪提早截止
  await page.getByRole('button', { name: '提早截止報名' }).click();
  await expect(page.locator('.hp-badge')).toHaveText('已截止');

  // 手機上不能有橫向捲動
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  expect(errors).toEqual([]);
});

test('公開計畫頁：列出公開的計畫，私人的要有連結', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // 沒登入也看得到，沒有計畫時有說明
  await page.goto('/?demo=1#/');
  await page.locator('.hp-hero').getByRole('link', { name: '看進行中的公開計畫' }).click();
  await expect(page.getByRole('heading', { name: '公開計畫' })).toBeVisible();
  await expect(page.getByText('現在沒有公開中的計畫。')).toBeVisible();
  await shot(page, '19-explore-empty');

  await page.getByRole('link', { name: '登入', exact: true }).click();
  await loginAs(page, 'host@example.com');
  await setup(page, 'hostie', '台北市中正區主揪路 1 號');
  const newPlan = async (title, priv) => {
    await page.getByRole('link', { name: '開新計畫' }).click();
    await page.getByLabel('計畫名稱').fill(title);
    if (priv) await page.getByLabel(/^私人/).check();
    await page.locator('input[type=file]').setInputFiles(IMG);
    await expect(page.locator('.hp-style__img img')).toBeVisible();
    await page.getByLabel('數量').fill('3');
    if (!priv) await shot(page, '04b-new-plan-visibility');
    await page.getByRole('button', { name: '送出計畫' }).click();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    return page.url();
  };
  await newPlan('大家來換片', false);
  await expect(page.getByText('目前是「公開」')).toBeVisible();
  const privUrl = await newPlan('好友限定', true);
  await expect(page.getByText('目前是「私人」')).toBeVisible();

  // 別人：公開計畫頁只看到公開的；私人的靠連結還是能報名
  await page.getByRole('button', { name: '換一個身分' }).click();
  await loginAs(page, 'amy@example.com');
  await setup(page, 'amy', '新北市板橋區片友街 2 號');
  await page.getByRole('link', { name: '公開計畫', exact: true }).click();
  await expect(page.locator('.hp-plan-card')).toHaveCount(1);
  await expect(page.locator('.hp-plan-card')).toContainText('大家來換片');
  await expect(page.locator('.hp-plan-card')).toContainText('主揪 hostie · 還剩 3 張');
  await expect(page.locator('.hp-plan-card__thumb img')).toHaveCount(1); // 公開中的卡片也有款式縮圖
  await shot(page, '19-explore');
  await page.goto(privUrl);
  await expect(page.getByRole('heading', { name: '報名' })).toBeVisible();

  // 主揪把私人改成公開 → 出現在列表
  await page.getByRole('button', { name: '換一個身分' }).click();
  await loginAs(page, 'host@example.com');
  await page.goto(privUrl);
  await page.getByRole('button', { name: '改成公開' }).click();
  await expect(page.getByText('目前是「公開」')).toBeVisible();
  await page.getByRole('link', { name: '公開計畫', exact: true }).click();
  await expect(page.locator('.hp-plan-card')).toHaveCount(2);
  await expect(page.locator('.hp-plan-card').first()).toContainText('你開的');

  // 登入後的主頁＝公開計畫，下面鼓勵自己開一個
  await page.locator('.hp-logo').click();
  await expect(page.getByRole('heading', { name: '公開計畫' })).toBeVisible();
  await expect(page.locator('.hp-plan-card')).toHaveCount(2);
  await expect(page.getByRole('heading', { name: '沒有喜歡的？自己開一個吧！' })).toBeVisible();
  await expect(page.locator('.hp-start-card').getByRole('link', { name: '開新計畫' })).toHaveAttribute('href', '#/new');
  await shot(page, '01b-home-explore');
  // 我的計畫頁不能冒出「null」
  await page.getByRole('link', { name: '我的計畫' }).click();
  await expect(page.getByText('我開的（2）')).toBeVisible();
  await expect(page.locator('.hp-main')).not.toContainText('null');

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('盲片交換：不用放圖，計畫頁顯示預設盲片圖', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?demo=1#/login?next=%2Fnew');
  await loginAs(page, 'host@example.com');
  await setup(page, 'hostie', '台北市中正區主揪路 1 號');
  await page.getByRole('link', { name: '開新計畫' }).click();
  await page.getByLabel('計畫名稱').fill('盲片大亂鬥');
  await page.getByLabel(/^盲片交換/).check();
  await expect(page.getByText('選明信片圖')).toBeHidden();
  await expect(page.locator('.hp-style .hp-blind')).toBeVisible();
  await page.getByLabel('款式名稱').fill('風景盲片');
  await page.getByLabel('數量').fill('3');
  await shot(page, '04c-new-plan-blind');
  await page.getByRole('button', { name: '送出計畫' }).click();
  await expect(page.getByRole('heading', { name: '盲片大亂鬥' })).toBeVisible();
  await expect(page.locator('.hp-tag--blind')).toHaveText('盲片交換');
  await expect(page.locator('.hp-postcard .hp-blind')).toBeVisible();
  await expect(page.locator('.hp-postcard figcaption')).toContainText('A 款 風景盲片');
  await expect(page.locator('.hp-ptt')).toHaveValue(/盲片交換/);
  await shot(page, '05b-plan-blind');

  // 換回指定款式時，還是要放圖
  await page.getByRole('link', { name: '開新計畫' }).click();
  await page.getByLabel(/^盲片交換/).check();
  await page.getByLabel(/^指定款式/).check();
  await expect(page.getByText('選明信片圖')).toBeVisible();
  await page.getByLabel('計畫名稱').fill('要放圖');
  await page.getByRole('button', { name: '送出計畫' }).click();
  await expect(page.getByText('每一款都要放一張明信片圖')).toBeVisible();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('找不到計畫時有說明，不是空白', async ({ page }) => {
  await page.goto('/?demo=1#/p/nope');
  await expect(page.getByText('找不到這個計畫')).toBeVisible();
});

// 第 2 階段：批次回報寄出、拍照、回報收到、撤回、不能自己取消
test('寄出／收到回報', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const switchTo = async (email) => {
    await page.getByRole('button', { name: '換一個身分' }).click();
    await loginAs(page, email);
  };

  await page.goto('/?demo=1#/login');
  await loginAs(page, 'host@example.com');
  await setup(page, 'hostie', '台北市中正區主揪路 1 號');
  await page.getByRole('link', { name: '開新計畫' }).click();
  await page.getByLabel('計畫名稱').fill('寄收測試');
  await page.locator('input[type=file]').setInputFiles(IMG);
  await expect(page.locator('.hp-style__img img')).toBeVisible();
  await page.getByLabel('數量').fill('3');
  await page.getByRole('button', { name: '送出計畫' }).click();
  await expect(page.getByRole('heading', { name: '寄收測試' })).toBeVisible();
  await expect(page.getByText('有人報名之後，要寄、要收的片會列在這裡。')).toBeVisible();
  const planUrl = page.url();

  for (const [email, handle, line] of [['amy@example.com', 'amy', '新北市片友街 2 號'], ['bob@example.com', 'bob', '台中市片友路 3 號']]) {
    await switchTo(email);
    await page.goto(planUrl);
    await setup(page, handle, line);
    await page.getByLabel(/A 款/).check();
    await page.getByRole('button', { name: '確認報名' }).click();
    await expect(page.getByRole('heading', { name: /你已報名/ })).toBeVisible();
  }

  // 主揪：全選兩張一起回報寄出，附一張照片
  await switchTo('host@example.com');
  // 我的計畫：卡片上直接寫要寄幾張
  await page.getByRole('link', { name: '我的計畫' }).click();
  await expect(page.locator('.hp-plan-card', { hasText: '寄收測試' }).locator('.hp-plan-card__status')).toHaveText('你還有 2 張要寄');
  await shot(page, '01d-mine-todo');
  await page.goto(planUrl);
  // 有待辦時「我的收寄」排在款式圖上面
  const mineFirst = () => page.locator('.hp-mycards').evaluate((el) => !!(el.compareDocumentPosition(document.querySelector('.hp-gallery')) & Node.DOCUMENT_POSITION_FOLLOWING));
  expect(await mineFirst()).toBe(true);
  await expect(page.getByRole('heading', { name: '我要寄的（2 張待寄）' })).toBeVisible();
  await expect(page.getByText('先勾選寄出的片，再選一張寄出的照片。')).toBeVisible();
  await page.getByLabel('全選').check();
  await expect(page.getByRole('button', { name: '回報寄出（2 張）' })).toBeDisabled(); // 還沒選照片
  await shot(page, '10a-host-send-need-photo');
  await page.getByLabel(/附一張寄出的照片/).setInputFiles(IMG);
  await expect(page.locator('.hp-photo-pick__preview img')).toBeVisible();
  await expect(page.getByRole('button', { name: '回報寄出（2 張）' })).toBeEnabled();
  await shot(page, '10-host-send');
  await page.getByRole('button', { name: '回報寄出（2 張）' }).click();
  await expect(page.getByText('都寄出了，辛苦了！')).toBeVisible();
  await expect(page.getByTestId('progress')).toHaveText('整個計畫共 4 張：已寄出 2 張、已收到 0 張');

  // 撤回一張再重寄
  await page.locator('.hp-donelist li', { hasText: 'A2' }).getByRole('button', { name: '撤回' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '撤回' }).click();
  await expect(page.getByRole('heading', { name: '我要寄的（1 張待寄）' })).toBeVisible();
  await page.getByLabel(/A2 寄給 bob/).check();
  // 沒選照片不能回報寄出
  await expect(page.getByRole('button', { name: '回報寄出（1 張）' })).toBeDisabled();
  await expect(page.getByText('選一張寄出的照片，才能回報寄出。')).toBeVisible();
  await page.getByLabel(/附一張寄出的照片/).setInputFiles(IMG);
  await expect(page.getByText('選一張寄出的照片，才能回報寄出。')).toBeHidden();
  await page.getByRole('button', { name: '回報寄出（1 張）' }).click();
  await expect(page.getByText('都寄出了，辛苦了！')).toBeVisible();

  // amy：通知頁看到「主揪寄出了」（兩張分別回報，所以有兩則），點進計畫
  await switchTo('amy@example.com');
  await expect(page.locator('.hp-nav__notices .hp-dot')).toBeVisible();
  await page.getByRole('link', { name: '我的計畫' }).click();
  await expect(page.locator('.hp-plan-card', { hasText: '寄收測試' }).locator('.hp-plan-card__status'))
    .toHaveText(/你還有 1 張要寄.*1 張對方已寄出，收到記得按/);
  await page.getByRole('link', { name: '通知' }).click();
  await expect(page.getByRole('heading', { name: '通知' })).toBeVisible();
  await expect(page.locator('.hp-notice--new')).toHaveCount(1);
  await expect(page.locator('.hp-notice').first()).toContainText('hostie 已經寄出給你了');
  await expect(page.getByText('展示模式')).toBeVisible();
  await shot(page, '17-notices');
  await page.locator('.hp-notice').first().click();
  await expect(page.getByRole('heading', { name: '寄收測試' })).toBeVisible();
  await expect(page.locator('.hp-nav__notices .hp-dot')).toBeHidden();
  await expect(page.locator('.hp-mycards').getByText(/對方 \d+\/\d+ 寄出/)).toBeVisible();
  // 從「寄出了」通知點進來：那張片的「確認收到」表單已經打開、標成重點
  await expect(page).toHaveURL(/\?recv=/);
  await expect(page.locator('.hp-donelist__focus')).toHaveCount(1);
  await expect(page.locator('.hp-donelist__focus').getByRole('button', { name: '確認收到' })).toBeVisible();
  await expect(page.locator('.hp-donelist__focus').getByRole('button', { name: '收到了', exact: true })).toHaveCount(0);
  await page.getByLabel(/拍一張收到的明信片/).setInputFiles(IMG);
  await page.getByLabel('留言').fill('好漂亮，謝謝！');
  await shot(page, '11-member-receive');
  await page.getByRole('button', { name: '確認收到' }).click();
  await expect(page.getByText('全部收到了！')).toBeVisible();
  await page.getByLabel(/A1 寄給主揪 hostie/).check();
  await page.getByLabel(/附一張寄出的照片/).setInputFiles(IMG);
  await page.getByRole('button', { name: '回報寄出（1 張）' }).click();
  await expect(page.getByText('已經開始寄收，不能自己取消報名')).toBeVisible();
  await expect(page.getByRole('button', { name: '取消報名' })).toHaveCount(0);

  // 主揪：收到 amy 的片；總表顯示狀態與照片
  await switchTo('host@example.com');
  await page.goto(planUrl);
  await page.locator('.hp-donelist li', { hasText: 'A1 來自 amy' }).getByRole('button', { name: '收到了' }).click();
  await page.getByRole('button', { name: '確認收到' }).click();
  await expect(page.getByTestId('progress')).toHaveText('整個計畫共 4 張：已寄出 3 張、已收到 2 張');
  // 主揪的通知：兩人報名、amy 收到、amy 寄出
  await page.getByRole('link', { name: '通知' }).click();
  await expect(page.locator('.hp-notice')).toHaveText([/amy 已經寄出給你了/, /amy 收到你的片了.*好漂亮，謝謝！/, /bob 報名了「寄收測試」/, /amy 報名了「寄收測試」/]);
  await page.goto(planUrl);
  const amyRow = page.locator('.hp-overview__row', { hasText: 'amy' });
  await expect(amyRow.locator('.hp-status')).toHaveText([/已收到/, /已收到/]);
  await expect(amyRow.getByText('「好漂亮，謝謝！」')).toBeVisible();
  await amyRow.getByRole('button', { name: '收到照片' }).click();
  await expect(amyRow.locator('img.hp-photo')).toBeVisible();
  await shot(page, '12-host-overview');

  // 收寄回報文字（貼回 PTT）
  await page.getByRole('tab', { name: '收寄回報' }).click();
  await expect(page.locator('.hp-ptt')).toHaveValue(/【收寄回報】寄收測試/);
  await expect(page.locator('.hp-ptt')).toHaveValue(/A1 amy  \d+\/\d+收 \/ \d+\/\d+收/);
  // 收片相簿：amy 收到的片（有照片和留言）
  await page.getByRole('link', { name: /收片相簿/ }).click();
  await expect(page.getByRole('heading', { name: '收片相簿' })).toBeVisible();
  await expect(page.locator('.hp-album__item')).toHaveCount(1);
  await expect(page.locator('.hp-album__item img')).toBeVisible();
  await expect(page.locator('.hp-album__item')).toContainText('「好漂亮，謝謝！」');
  await shot(page, '16-album');
  await page.goBack();

  // 路人看不到照片按鈕
  await switchTo('carl@example.com');
  await page.goto(planUrl);
  await expect(page.getByRole('button', { name: /照片/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /收片相簿/ })).toHaveCount(0);
  await page.goto(planUrl + '/album');
  await expect(page.getByText('相簿只給這個計畫的主揪和片友看。')).toBeVisible();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('推播和 Email 設定可以分開關掉、存檔後還記得；沒有通知時有說明', async ({ page }) => {
  await page.goto('/?demo=1#/login');
  await loginAs(page, 'nina@example.com');
  await setup(page, 'nina', '台南市片友路 9 號');
  await expect(page.getByRole('heading', { name: '通知', exact: true })).toBeVisible();
  await expect(page.getByText('展示模式不能開推播')).toBeVisible();
  const push = page.locator('fieldset').filter({ hasText: '推播給我' });
  const mail = page.locator('.hp-mail-prefs');
  const openPrefs = () => page.getByText('選擇哪些事要推播、寄 Email 給我').click(); // 每一類的開關先收起來
  await expect(push).toBeHidden();
  await openPrefs();
  await expect(mail.getByText('寄到 nina@example.com')).toBeVisible();
  await expect(mail.getByLabel('站長公告')).toHaveCount(0); // 公告不寄信
  await expect(push.getByLabel('對方寄出要給我的片')).toBeChecked();
  await push.getByLabel('對方寄出要給我的片').uncheck();
  await mail.getByLabel('對方收到我寄的片').uncheck();
  await expect(page.locator('.hp-notify-prefs .hp-unsaved')).toBeVisible(); // 還沒儲存的提醒
  await shot(page, '13a-notify-unsaved');
  // 還沒存就點選單：先問要不要離開，按取消留在原頁
  await page.getByRole('link', { name: '通知' }).click();
  await expect(page.getByRole('dialog')).toContainText('通知設定還沒儲存');
  await page.getByRole('dialog').getByRole('button', { name: '取消' }).click();
  await expect(page.getByRole('heading', { name: '個人資料' })).toBeVisible();
  await page.getByRole('button', { name: '儲存通知設定' }).click();
  await expect(page.locator('.hp-notify-prefs .hp-unsaved')).toBeHidden();
  await shot(page, '13-notify-settings');
  await page.reload();
  await openPrefs();
  await expect(push.getByLabel('對方寄出要給我的片')).not.toBeChecked();
  await expect(push.getByLabel('有人報名我開的計畫')).toBeChecked();
  await expect(mail.getByLabel('對方寄出要給我的片')).toBeChecked();
  await expect(mail.getByLabel('對方收到我寄的片')).not.toBeChecked();
  await expect(page.getByLabel('地址', { exact: true })).toHaveValue('台南市片友路 9 號'); // 存通知不會洗掉地址
  await page.getByRole('link', { name: '通知' }).click();
  await expect(page.getByText('還沒有通知。')).toBeVisible();
  await shot(page, '18-notices-empty');
});

// 第 4 階段：延期、逾期、可能遺失
test('延期、逾期、可能遺失', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const switchTo = async (email) => {
    await page.getByRole('button', { name: '換一個身分' }).click();
    await loginAs(page, email);
  };
  // 直接改展示資料：把寄出期限、寄出日期往前調
  const patchPlan = (fn) => page.evaluate((src) => {
    const db = JSON.parse(localStorage.getItem('hp-demo-db'));
    const id = location.hash.split('/p/')[1];
    new Function('p', src)(db.plans[id]);
    localStorage.setItem('hp-demo-db', JSON.stringify(db));
  }, fn);

  await page.goto('/?demo=1#/login');
  await loginAs(page, 'host@example.com');
  await setup(page, 'hostie', '台北市主揪路 1 號');
  await page.getByRole('link', { name: '開新計畫' }).click();
  await page.getByLabel('計畫名稱').fill('期限測試');
  await page.locator('input[type=file]').setInputFiles(IMG);
  await expect(page.locator('.hp-style__img img')).toBeVisible();
  await page.getByRole('button', { name: '送出計畫' }).click();
  await expect(page.getByRole('heading', { name: '期限測試' })).toBeVisible();
  const planUrl = page.url();

  await switchTo('amy@example.com');
  await page.goto(planUrl);
  await setup(page, 'amy', '新北市片友街 2 號');
  await page.getByLabel(/A 款/).check();
  await page.getByRole('button', { name: '確認報名' }).click();
  await expect(page.getByRole('heading', { name: /你已報名/ })).toBeVisible();

  // 寄出期限已經過了 → 逾期，可以延期 2 週
  await patchPlan("p.sendBy = '2020-01-01';");
  await page.reload();
  await expect(page.locator('.hp-sendrow__due')).toContainText('逾期（期限 1/1）');
  await expect(page.locator('.hp-overview__row .hp-status').nth(1)).toHaveText('逾期');
  await shot(page, '14-overdue');
  await page.getByRole('button', { name: '延期 2 週' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '延期' }).click();
  await expect(page.locator('.hp-sendrow__due')).toContainText('逾期（期限 1/15）');
  await page.getByRole('button', { name: '延期 2 週' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '延期' }).click();
  await expect(page.locator('.hp-sendrow__due')).toContainText('已延期 2 次');
  await expect(page.getByRole('button', { name: '延期 2 週' })).toHaveCount(0);

  // 片友寄出；一個多月後主揪還沒收到 → 可以標記可能遺失
  await page.getByLabel(/A1 寄給主揪/).check();
  await page.getByLabel(/附一張寄出的照片/).setInputFiles(IMG);
  await page.getByRole('button', { name: '回報寄出（1 張）' }).click();
  await expect(page.getByText('都寄出了，辛苦了！')).toBeVisible();
  await expect(page.getByRole('button', { name: '標記可能遺失' })).toHaveCount(0); // 剛寄出還不能標
  await patchPlan("p.cards['A1-m2h'].sentAt = '2020-01-01';");
  await switchTo('host@example.com');
  await page.goto(planUrl);
  await page.locator('.hp-donelist li', { hasText: 'A1 來自 amy' }).getByRole('button', { name: '標記可能遺失' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '標記' }).click();
  await expect(page.locator('.hp-donelist li', { hasText: 'A1 來自 amy' }).getByText('可能遺失')).toBeVisible();
  await expect(page.locator('.hp-overview__row .hp-status').nth(1)).toHaveText(/可能遺失/);
  await shot(page, '15-lost');
  // 之後還是收到了
  await page.locator('.hp-donelist li', { hasText: 'A1 來自 amy' }).getByRole('button', { name: '收到了' }).click();
  await page.getByRole('button', { name: '確認收到' }).click();
  await expect(page.locator('.hp-overview__row .hp-status').nth(1)).toHaveText(/已收到/);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('標頭順序：公開計畫、我的計畫、開新計畫、通知、個人資料', async ({ page }) => {
  await page.goto('/?demo=1#/login');
  await loginAs(page, 'order@example.com');
  await setup(page, 'orderly', '台北市順序路 1 號');
  await expect(page.locator('.hp-nav a')).toHaveText(['公開計畫', '我的計畫', '開新計畫', '通知', 'orderly']);
  await expect(page.locator('.hp-nav a[aria-current="page"]')).toHaveText('orderly'); // 現在在個人資料
  if (test.info().project.name === 'mobile') {
    // 手機：選單在畫面最下面一整排，每格至少 44px 高
    const vh = page.viewportSize().height;
    const boxes = await page.locator('.hp-nav a').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()));
    for (const b of boxes) { expect(b.bottom).toBeGreaterThan(vh - 4); expect(b.height).toBeGreaterThanOrEqual(44); }
    await shot(page, '25-tabbar');
    await page.getByRole('link', { name: '我的計畫' }).click();
    await expect(page.locator('.hp-nav a[aria-current="page"]')).toHaveText('我的計畫');
    await shot(page, '25b-tabbar-mine');
  }
});

test('公開計畫頁：公開中、進行中（跑馬燈）、已完成（郵戳），最下面才是開新計畫', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const { readFileSync } = await import('node:fs');
  const img = 'data:image/jpeg;base64,' + readFileSync(IMG).toString('base64');
  // 直接放幾個計畫進展示模式的資料：1 個公開中、4 個額滿進行中、2 個已完成、1 個私人額滿
  await page.goto('/?demo=1#/');
  await page.evaluate((img) => {
    const plans = {};
    const entry = { uid: 'u_m', handle: 'amy', picks: ['A1'], raincoat: false, createdAt: 1 };
    const mk = (id, title, extra = {}, n = 0) => {
      plans[id] = {
        id, title, hostUid: 'u_h', hostHandle: 'hostie', visibility: 'public', closed: false, createdAt: 100 + n,
        sendBy: '2026-12-31', signupCloseDate: null, styles: [{ code: 'A', name: '', quantity: 1 }],
        images: { A: img }, slots: { A1: 'u_m' }, entries: { u_m: entry }, addresses: {}, cards: {}, ...extra,
      };
    };
    mk('open1', '還能報名的團', { styles: [{ code: 'A', name: '', quantity: 3 }] }, 9);
    ['聖誕樹', '貓咪郵局', '海邊小鎮', '雪景'].forEach((t, i) => mk(`go${i}`, `${t}交換`, {}, i));
    mk('blindgo', '盲片也滿了', { kind: 'blind', images: {} }, 5);
    const got = (d) => ({ 'A1-h2m': { slot: 'A1', dir: 'h2m', status: 'received', receivedAt: d }, 'A1-m2h': { slot: 'A1', dir: 'm2h', status: 'received', receivedAt: d } });
    mk('done1', '秋天的信', { cards: got('2026-11-02') }, 6);
    mk('done2', '夏日回憶', { cards: got('2026-08-15') }, 7);
    mk('priv', '私人不列', { visibility: 'private' }, 8);
    localStorage.setItem('hp-demo-db', JSON.stringify({ users: {}, session: null, profiles: {}, handles: {}, privates: {}, plans, notices: {} }));
  }, img);
  await page.goto('/?demo=1#/explore');
  await expect(page.getByRole('heading', { name: '公開中' })).toBeVisible();
  await expect(page.locator('.hp-plan-card')).toHaveCount(1);
  await expect(page.locator('.hp-plan-card')).toContainText('還能報名的團');

  // 進行中：5 個 → 跑馬燈（同一串放兩次），不能點、看不到收寄細節
  const marquee = page.locator('.hp-marquee');
  await expect(marquee.locator('.hp-mini:not([aria-hidden])')).toHaveCount(5);
  await expect(marquee.locator('.hp-mini')).toHaveCount(10);
  await expect(marquee.locator('a')).toHaveCount(0);
  await expect(marquee.locator('.hp-mini__badge').first()).toHaveText('報名已滿');
  await expect(marquee).toContainText('盲片交換');
  await expect(marquee).not.toContainText('私人不列');

  // 已完成：郵戳上是完成日期，最近完成的在前
  const done = page.locator('.hp-mini--done');
  await expect(done).toHaveCount(2);
  await expect(done.first()).toContainText('秋天的信');
  await expect(done.first().locator('.hp-postmark')).toContainText('完成');
  await expect(done.first().locator('.hp-postmark')).toContainText('2026');
  await expect(page.locator('.hp-mini-grid a')).toHaveCount(0);

  // 最下面才是開新計畫
  await expect(page.locator('.hp-main > section').last()).toHaveClass(/hp-start-card/);
  // 手機不能橫向捲動
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await shot(page, '19c-explore-sections');
  expect(errors).toEqual([]);
});

test('計畫類別：開團選明信片／卡片／信件，公開計畫可以篩選，各處都有類別色標', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?demo=1#/login?next=%2Fnew');
  await loginAs(page, 'host@example.com');
  await setup(page, 'hostie', '台北市中正區主揪路 1 號');
  await page.getByRole('link', { name: '開新計畫' }).click();
  // 預設明信片；選卡片後，表單用語跟著換
  await expect(page.getByLabel('明信片', { exact: true })).toBeChecked();
  await page.getByLabel('卡片', { exact: true }).check();
  await expect(page.getByRole('heading', { name: '你提供的卡片' })).toBeVisible();
  await expect(page.getByText('選卡片圖')).toBeVisible();
  await page.getByLabel('計畫名稱').fill('聖誕卡片交換');
  await page.locator('input[type=file]').setInputFiles(IMG);
  await expect(page.locator('.hp-style__img img')).toBeVisible();
  await page.getByLabel('數量').fill('3');
  await shot(page, '04d-new-plan-category');
  await page.getByRole('button', { name: '送出計畫' }).click();
  await expect(page.getByRole('heading', { name: '聖誕卡片交換' })).toBeVisible();
  await expect(page.locator('.hp-plan-head .hp-cat--card')).toHaveText('卡片');
  await expect(page.locator('.hp-ptt')).toHaveValue(/【卡片交換】/);
  await shot(page, '05c-plan-category');

  // 主揪可以在「編輯計畫內容」改類別
  await page.getByRole('button', { name: '編輯計畫內容' }).click();
  await shot(page, '08d-plan-edit-category');
  await page.getByLabel('信件', { exact: true }).check();
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.locator('.hp-plan-head .hp-cat--letter')).toHaveText('信件');

  // 再開一個明信片的；我的計畫兩張都有色標
  await page.getByRole('link', { name: '開新計畫' }).click();
  await page.getByLabel('計畫名稱').fill('風景明信片');
  await page.locator('input[type=file]').setInputFiles(IMG);
  await expect(page.locator('.hp-style__img img')).toBeVisible();
  await page.getByRole('button', { name: '送出計畫' }).click();
  await expect(page.locator('.hp-plan-head .hp-cat--postcard')).toHaveText('明信片');
  await page.getByRole('link', { name: '我的計畫' }).click();
  await expect(page.locator('.hp-plan-card .hp-cat')).toHaveText(['明信片', '信件']);
  await shot(page, '01c-mine-category');

  // 公開計畫：全部／明信片／卡片／信件交換
  await page.locator('.hp-nav').getByRole('link', { name: '公開計畫' }).click();
  const filter = page.locator('.hp-cat-filter');
  await expect(filter.getByRole('button')).toHaveText(['全部2', '明信片1', '卡片0', '信件1']);
  await expect(page.locator('.hp-plan-card')).toHaveCount(2);
  await shot(page, '19d-explore-all');
  await filter.getByRole('button', { name: /^信件/ }).click();
  await expect(page.locator('.hp-plan-card')).toHaveCount(1);
  await expect(page.locator('.hp-plan-card')).toContainText('聖誕卡片交換');
  await expect(page).toHaveURL(/cat=letter/);
  await shot(page, '19d-explore-filter');
  await filter.getByRole('button', { name: /^卡片/ }).click();
  await expect(page.getByText('現在沒有公開中的卡片計畫。')).toBeVisible();
  // 重新整理後還記得篩選
  await page.reload();
  await expect(filter.getByRole('button', { name: /^卡片/ })).toHaveAttribute('aria-pressed', 'true');
  await filter.getByRole('button', { name: /^全部/ }).click();
  await expect(page.locator('.hp-plan-card')).toHaveCount(2);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('有新版本時，畫面下方提示「更新／暫時不用」', async ({ page }) => {
  // 線上沒有 version.json（或拿不到）就不提示
  await page.route('**/version.json*', (r) => r.fulfill({ status: 404, body: '' }));
  await page.goto('/?demo=1#/explore');
  await expect(page.getByRole('heading', { name: '公開計畫' })).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.locator('.hp-update')).toHaveCount(0);

  // 線上版本跟手上這份不一樣 → 提示
  await page.unroute('**/version.json*');
  await page.route('**/version.json*', (r) => r.fulfill({ json: { build: 'newer-build' } }));
  await page.reload();
  const bar = page.locator('.hp-update');
  await expect(bar).toContainText('有新版本');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-24-update-bar.png` });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  // 暫時不用：收起來
  await bar.getByRole('button', { name: '暫時不用' }).click();
  await expect(bar).toHaveCount(0);
  // 重新打開還是舊版 → 再提示；按「更新」重新整理
  await page.reload();
  await expect(bar).toBeVisible();
  await Promise.all([page.waitForEvent('load'), bar.getByRole('button', { name: '更新', exact: true }).click()]);
  await expect(page.getByRole('heading', { name: '公開計畫' })).toBeVisible();
});

test('收件資料：第一次整張打開，填過就收起來，按修改再打開', async ({ page }) => {
  await page.goto('/?demo=1#/login');
  await loginAs(page, 'fold@example.com');
  await page.goto('/?demo=1#/me');
  await expect(page.getByLabel('收件人姓名')).toBeVisible(); // 第一次：欄位全部顯示
  await expect(page.getByRole('button', { name: '取消' })).toBeHidden();
  await setup(page, 'folder', '台中市西區收合路 3 號');

  const summary = page.locator('.hp-addr-summary');
  const line = page.getByLabel('地址', { exact: true });
  await expect(summary).toContainText('100 台中市西區收合路 3 號');
  await expect(line).toBeHidden();
  await page.reload();
  await expect(summary).toContainText('folder 本人'); // 下次來也是收起來的
  await expect(line).toBeHidden();
  await shot(page, '03b-address-folded');

  // 修改後取消：不會存，也不會留著「還沒儲存」
  await page.getByRole('button', { name: '修改收件資料' }).click();
  await line.fill('亂改');
  await shot(page, '03c-address-editing');
  await page.getByRole('button', { name: '取消' }).click();
  await expect(summary).toContainText('台中市西區收合路 3 號');
  await page.getByRole('button', { name: '修改收件資料' }).click();
  await expect(line).toHaveValue('台中市西區收合路 3 號');

  // 修改後儲存：收起來並顯示新的內容
  await line.fill('台中市北區新家路 8 號');
  await page.getByLabel(/穿雨衣/).check();
  await page.getByRole('button', { name: '儲存收件資料' }).click();
  await expect(line).toBeHidden();
  await expect(summary).toContainText('台中市北區新家路 8 號');
  await expect(summary).toContainText('預設要穿雨衣');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('link', { name: '我的計畫' }).click(); // 沒有未儲存的東西，不會被攔下來
  await expect(page.getByRole('heading', { name: '個人資料' })).toHaveCount(0);
});
