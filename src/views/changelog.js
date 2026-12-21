// 更新紀錄：大家都能看（沒登入也可以），只是一頁文字，不會發通知。站長在站長頁新增、修改。
import { h } from '../ui.js';
import { mergeChangelog } from '../logic/changelog.js';

export const fmtDay = (d) => d.replaceAll('-', '.');

/** 一筆紀錄的卡片（更新紀錄頁、站長頁共用） */
export function changelogCard(v, ...extra) {
  return h('li', { class: 'hp-card hp-changelog__day' },
    h('time', { class: 'hp-changelog__date', datetime: v.date }, fmtDay(v.date)),
    h('h2', {}, v.title),
    h('ul', { class: 'hp-changelog__items' }, v.items.map((t) => h('li', {}, t))),
    extra,
  );
}

export async function renderChangelog(main, ctx) {
  // 讀不到資料庫時，至少顯示內建的紀錄
  const saved = await ctx.store.listChangelog().catch((e) => { console.warn('changelog', e?.message); return []; });
  const list = mergeChangelog(saved);
  main.append(h('span', { class: 'hp-eyebrow' }, '· Updates ·'), h('h1', {}, '更新紀錄'));
  if (!list.length) {
    main.append(h('div', { class: 'hp-card' }, h('p', { class: 'hp-empty' }, '還沒有更新紀錄。')));
    return;
  }
  main.append(h('ol', { class: 'hp-changelog' }, list.map((v) => changelogCard(v))));
}
