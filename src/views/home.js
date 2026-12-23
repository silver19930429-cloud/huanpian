import { h, fmtDate, todayStr } from '../ui.js';
import { myTodo } from '../logic/slots.js';
import { dueDate } from '../logic/deadlines.js';
import { a2hButton, a2hInstalled } from '../a2h.js';
import { categoryTag } from './category.js';
import { kindTag } from './kind.js';

export async function renderHome(main, ctx) {
  if (!ctx.user) {
    main.append(h('section', { class: 'hp-hero hp-letter' },
      h('p', { class: 'hp-script' }, 'Hello from'),
      h('h1', {}, '明信片交換，不用再翻留言'),
      h('p', {}, '開團、報名、交換地址、寄出和收到回報，都在同一個地方。大家只看得到彼此的 ID。'),
      h('ol', { class: 'hp-steps' },
        h('li', {}, '主揪開團，把連結分享到社群'),
        h('li', {}, '片友點連結報名，自動拿到編號'),
        h('li', {}, '雙方看得到對方地址，寄出'),
        h('li', {}, '寄出、收到都勾一下，拍照回報'),
      ),
      h('div', { class: 'hp-row' },
        h('a', { class: 'hp-btn hp-btn--primary', href: '#/login' }, '登入開始'),
        h('a', { class: 'hp-btn', href: '#/explore' }, '看公開計畫')),
      h('div', { class: 'hp-row' }, a2hButton('hp-a2h-quiet')),
    ));
    return;
  }
  if (!ctx.profile) { ctx.go('/me'); return; }

  const [hosting, joined] = await Promise.all([
    ctx.store.listHosting(ctx.user.uid), ctx.store.listJoined(ctx.user.uid),
  ]);
  // 每個計畫的待辦（要寄幾張、等我按收到幾張），有待辦的排前面
  const today = todayStr();
  const withTodo = (plans) => Promise.all(plans.map(async (p) => {
    const [entries, cards, delays] = await Promise.all([
      ctx.store.listEntries(p.id), ctx.store.listCards(p.id), ctx.store.listDelays(p.id),
    ]).catch(() => [null, null, null]);
    const todo = entries ? myTodo(p, entries, cards, ctx.user.uid, { dueOf: (cid) => dueDate(p, delays, cid, cards), today }) : null;
    return { p, todo };
  })).then((list) => [...list.filter((x) => x.todo?.hasTodo), ...list.filter((x) => !x.todo?.hasTodo)]);
  const [hostList, joinList] = await Promise.all([withTodo(hosting), withTodo(joined)]);

  const card = ({ p, todo }, role) => h('a', { class: `hp-plan-card${role === '主揪' ? ' hp-plan-card--host' : ''}`, href: `#/p/${p.id}` },
    h('span', { class: 'hp-plan-card__tags' }, h('span', { class: 'hp-tag' }, role), categoryTag(p), kindTag(p)),
    h('strong', {}, p.title),
    h('span', { class: 'hp-muted' }, `主揪 ${p.hostHandle} · ${fmtDate(p.sendBy)} 前寄出${p.closed ? ' · 已截止' : ''}`),
    todoLine(todo),
  );
  main.append(...[
    h('span', { class: 'hp-eyebrow' }, '· My postcards ·'),
    h('h1', {}, '我的計畫'),
    h('section', { class: 'hp-card' },
      h('h2', {}, `我開的（${hosting.length}）`),
      hosting.length
        ? h('div', { class: 'hp-plan-list' }, hostList.map((x) => card(x, '主揪')))
        : h('a', { class: 'hp-btn hp-btn--primary', href: '#/new' }, '開新計畫'),
    ),
    h('section', { class: 'hp-card' },
      h('h2', {}, `我參加的（${joined.length}）`),
      joined.length
        ? h('div', { class: 'hp-plan-list' }, joinList.map((x) => card(x, '片友')))
        : h('p', { class: 'hp-empty' }, '還沒參加任何計畫。到', h('a', { href: '#/explore' }, '公開計畫'), '找一個，或從主揪分享的連結點進來報名。'),
    ),
    a2hInstalled() ? null : h('section', { class: 'hp-card hp-a2h-card' },
      h('p', {}, '把幻片加到手機主畫面，下次點圖示就能打開。'),
      a2hButton()),
  ].filter(Boolean)); // 原生 append(null) 會在畫面上印出「null」
}

/** 卡片上的待辦那一行：有事要做用綠色粗字，逾期用紅字 */
function todoLine(t) {
  if (!t) return null;
  const parts = [];
  if (t.overdue) parts.push(h('span', { class: 'hp-plan-card__todo hp-plan-card__todo--late' }, `${t.overdue} 張逾期了`));
  const send = t.toSend - t.overdue;
  if (send) parts.push(h('span', { class: 'hp-plan-card__todo' }, t.overdue ? `還有 ${send} 張要寄` : `你還有 ${send} 張要寄`));
  if (t.toConfirm) parts.push(h('span', { class: 'hp-plan-card__todo' }, `${t.toConfirm} 張對方已寄出，收到記得按`));
  if (!parts.length) {
    const text = t.empty ? '還沒有人報名' : t.done ? '全部收到了，完成！' : t.waiting ? `等對方寄出（${t.waiting} 張）` : '';
    return text ? h('span', { class: 'hp-plan-card__status hp-muted' }, text) : null;
  }
  return h('span', { class: 'hp-plan-card__status' }, ...parts);
}
