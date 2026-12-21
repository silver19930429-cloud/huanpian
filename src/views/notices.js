// 站內通知：報名、寄出、收到、每天的待辦提醒。打開這頁就算看過了。
import { h } from '../ui.js';
import { pushState } from '../push.js';

const when = (ms) => {
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export async function renderNotices(main, ctx) {
  main.append(h('span', { class: 'hp-eyebrow' }, '· Notices ·'), h('h1', {}, '通知'));
  const [list, push] = await Promise.all([ctx.store.listNotices(), pushState().catch(() => 'unsupported')]);

  if (push === 'off' || push === 'need-install') {
    main.append(h('p', { class: 'hp-card hp-push-hint' },
      push === 'need-install' ? 'iPhone 要先把幻片「加到主畫面」，從主畫面打開後才能收推播。' : '想在手機上直接收到通知？',
      ' ', h('a', { href: '#/me' }, '到個人資料開啟推播')));
  }

  if (!list.length) {
    main.append(h('p', { class: 'hp-card hp-empty' }, '還沒有通知。有人報名、寄出或收到你的片時，會出現在這裡。'));
    return;
  }
  // 先標記已讀再畫出來，點進去時標頭的紅點就已經消失
  const unread = list.filter((n) => !n.read).map((n) => n.id);
  if (unread.length) {
    await ctx.store.markNoticesRead(unread).catch(() => {});
    ctx.refreshUnread?.();
  }
  main.append(h('ul', { class: 'hp-notices' }, list.map((n) => h('li', { class: `hp-notice${n.read ? '' : ' hp-notice--new'}` },
    h('a', { href: n.url || '#/' },
      h('strong', { class: 'hp-notice__title' }, n.title),
      h('span', { class: 'hp-notice__body' }, n.body),
      h('span', { class: 'hp-notice__time hp-muted' }, when(n.at), n.read ? '' : ' · 新'),
      h('span', { class: 'hp-notice__go', 'aria-hidden': 'true' }, '›')),
  ))));
}
