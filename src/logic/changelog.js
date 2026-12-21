// 更新紀錄：頁尾「更新紀錄」頁顯示的內容。只是給大家看，本身不會發通知。
// 站長在「站長頁」直接新增、修改、刪除（存在 Firestore 的 changelog/{id}）。
// 寫法：標題一句，列 3 到 5 點，每點先一句講清楚改了什麼，有梗再加半句；小修正併成最後一行「其他小修正」。

export const CHANGELOG_TITLE_MAX = 40;
export const CHANGELOG_ITEM_MAX = 200;
export const CHANGELOG_ITEMS_MAX = 10;

/**
 * 內建的紀錄（站長頁出現以前寫的）。站長在站長頁修改或刪除時，會用同一個 id 存進 Firestore 蓋過去。
 * @type {{ id: string, date: string, title: string, items: string[] }[]}
 */
export const CHANGELOG = [
  {
    id: 'b-2026-12-21',
    date: '2026-12-21',
    title: '幻片小更新｜搬新家了',
    items: [
      '幻片有自己的網址了，門牌換新，裡面還是同一隻貓。',
      '報名、寄出、收到和每天提醒也會寄 Email 給你，不想收的話到「個人資料」關掉就好。',
      '收到「對方寄出了」的通知，點進去就直接是「確認收到」，不用再翻箱倒櫃找那張片。',
      '公開計畫分成公開中、進行中、已完成三區，完成的計畫會蓋上郵戳，很有儀式感。',
      '登入後首頁直接看到公開計畫，想開團就點「自己開一個吧」；你的計畫搬到「我的計畫」。',
      '開團可以選明信片、卡片或信件交換，各有自己的顏色；公開計畫上面也能只看你想換的那一種。',
      '其他小修正：iPhone 選日期的格子終於不會長歪了，它說對不起。',
    ],
  },
];

/** 站長填的內容：日期、標題、每行一點。回傳 { date, title, items } */
export function checkChangelog({ date, title, text } = {}) {
  const d = String(date ?? '').trim();
  const t = String(title ?? '').trim();
  const items = String(text ?? '').split('\n').map((x) => x.replace(/^\s*[・•\-*]\s*/, '').trim()).filter(Boolean);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error('請選日期');
  if (!t) throw new Error('請填標題');
  if (t.length > CHANGELOG_TITLE_MAX) throw new Error(`標題最多 ${CHANGELOG_TITLE_MAX} 個字`);
  if (!items.length) throw new Error('請至少寫一點內容');
  if (items.length > CHANGELOG_ITEMS_MAX) throw new Error(`最多 ${CHANGELOG_ITEMS_MAX} 點`);
  if (items.some((x) => x.length > CHANGELOG_ITEM_MAX)) throw new Error(`每一點最多 ${CHANGELOG_ITEM_MAX} 個字`);
  return { date: d, title: t, items };
}

/** 資料庫的紀錄蓋過同 id 的內建紀錄；藏起來（刪掉）的不顯示。新的在上 */
export function mergeChangelog(saved = [], builtin = CHANGELOG) {
  const byId = new Map(builtin.map((v) => [v.id, { ...v, builtin: true }]));
  for (const v of saved) byId.set(v.id, { ...v, builtin: byId.has(v.id) });
  return [...byId.values()].filter((v) => !v.hidden)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0));
}

/** 一起發通知時的內容（標題、內容有字數上限，和站長公告一樣） */
export function changelogNews({ title, items }) {
  const body = items.map((x) => `・${x}`).join('\n');
  return { title: title.slice(0, 40), body: body.length > 500 ? `${body.slice(0, 499)}…` : body };
}
