import { h, fmtDate } from '../ui.js';
import { openPublicPlans } from '../logic/slots.js';

/** 公開計畫：主揪選「公開」、而且現在還能報名的計畫。沒登入也能看。 */
export async function renderExplore(main, ctx) {
  const plans = await ctx.store.listPublic();
  const slots = await Promise.all(plans.map((p) => ctx.store.listSlots(p.id)));
  const list = openPublicPlans(plans, Object.fromEntries(plans.map((p, i) => [p.id, slots[i]])));
  const uid = ctx.user?.uid;

  const card = (p) => h('a', { class: `hp-plan-card${p.hostUid === uid ? ' hp-plan-card--host' : ''}`, href: `#/p/${p.id}` },
    p.hostUid === uid ? h('span', { class: 'hp-tag' }, '你開的') : null,
    h('strong', {}, p.title),
    h('span', { class: 'hp-muted' }, `主揪 ${p.hostHandle} · 還剩 ${p.remaining} 張`),
    h('span', { class: 'hp-muted' },
      p.signupCloseDate ? `報名到 ${fmtDate(p.signupCloseDate)}` : '額滿為止', ` · ${fmtDate(p.sendBy)} 前寄出`),
  );

  main.append(
    h('span', { class: 'hp-eyebrow' }, '· Open swaps ·'),
    h('h1', {}, '公開計畫'),
    h('p', { class: 'hp-muted' }, '這裡是主揪設成「公開」、現在還能報名的計畫，點進去就能報名。私人計畫不會出現在這裡，要有主揪分享的連結才看得到。'),
    h('section', { class: 'hp-card' },
      list.length
        ? h('div', { class: 'hp-plan-list' }, list.map(card))
        : h('p', { class: 'hp-empty' }, '現在沒有公開中的計畫。')),
    h('section', { class: 'hp-card hp-start-card' },
      h('h2', {}, '沒有喜歡的？自己開一個吧！'),
      h('p', { class: 'hp-muted' }, '選好明信片款式、人數和寄出期限，把連結分享到社群，大家就能來報名。'),
      h('a', { class: 'hp-btn hp-btn--primary', href: uid ? '#/new' : '#/login?next=%2Fnew' }, uid ? '開新計畫' : '登入開新計畫')),
  );
}
