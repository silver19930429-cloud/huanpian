import { h, fmtDate } from '../ui.js';
import {
  filterByKind, PLAN_KINDS, openPublicPlans, closedPublicPlans, signupState, isBlind, isPublicPlan, filterByCategory, planCategory, CATEGORIES, CATEGORY_NOUN, CATEGORY_LABEL, KIND_LABEL,
} from '../logic/slots.js';
import { categoryTag, categoryFilter } from './category.js';
import { kindTag, kindFilter } from './kind.js';
import { blindPostcard } from './blind.js';

/** 進行中超過這個數量就改成跑馬燈 */
const MARQUEE_MIN = 3;

/**
 * 公開計畫（沒登入也能看），分三區：
 * 公開中：還能報名，點進去報名。
 * 進行中：報名已滿或截止，不能點，只看預覽圖（右下角小標「報名已滿」）。
 * 已完成：全部收到了，蓋完成日期郵戳，同樣不能點。
 */
export async function renderExplore(main, ctx, params = new URLSearchParams()) {
  const plans = await ctx.store.listPublic();
  const slots = await Promise.all(plans.map((p) => ctx.store.listSlots(p.id)));
  const slotsByPlan = Object.fromEntries(plans.map((p, i) => [p.id, slots[i]]));
  const uid = ctx.user?.uid;
  // 自己開的排到後面，先看到別人的計畫
  const open = openPublicPlans(plans, slotsByPlan);
  const list = [...open.filter((p) => p.hostUid !== uid), ...open.filter((p) => p.hostUid === uid)];

  // 不能報名的才需要讀報名和收寄狀態，判斷進行中或已完成
  const closed = plans.filter((p) => isPublicPlan(p) && signupState(p, slotsByPlan[p.id]) !== 'open');
  const extra = await Promise.all(closed.map((p) => Promise.all([ctx.store.listEntries(p.id), ctx.store.listCards(p.id)])));
  const dataByPlan = Object.fromEntries(closed.map((p, i) => [p.id, { slots: slotsByPlan[p.id], entries: extra[i][0], cards: extra[i][1] }]));
  const { ongoing, done } = closedPublicPlans(plans, dataByPlan);
  // 預覽圖很大：文字先出來，快捲到的計畫才去拿圖。covers 記住拿過的（null ＝ 沒有圖），篩選重畫時直接用
  const covers = {};
  for (const p of [...list, ...ongoing, ...done]) if (isBlind(p) || !p.styles?.[0]) covers[p.id] = null;
  const loading = {};
  const loadCover = (p) => (loading[p.id] ||= ctx.store.getPlanCover(p.id, p.styles[0].code, { mine: p.hostUid === uid }).catch(() => null)
    .then((url) => { covers[p.id] = url; }));
  let waiting = []; // 這次畫面上還沒有圖的框：{ el, p, fill }
  let watcher = null;
  /** make() 依 covers 畫出圖或替代圖；還沒拿到時先放空框 empty，拿到再換掉 */
  const coverSlot = (p, empty, make) => {
    if (p.id in covers) return make();
    waiting.push({ el: empty, p, fill: () => empty.replaceWith(make()) });
    return empty;
  };
  const watchCovers = () => {
    watcher?.disconnect();
    const byTarget = new Map();
    for (const w of waiting) {
      const target = w.el.closest('.hp-marquee') || w.el; // 跑馬燈會一直動，整排一起拿
      byTarget.set(target, [...(byTarget.get(target) || []), w]);
    }
    waiting = [];
    watcher = new IntersectionObserver((seen, self) => seen.filter((x) => x.isIntersecting).forEach(({ target }) => {
      self.unobserve(target);
      byTarget.get(target).forEach((w) => loadCover(w.p).then(w.fill));
    }), { rootMargin: '400px' });
    for (const target of byTarget.keys()) watcher.observe(target);
  };
  let cat = CATEGORIES.includes(params.get('cat')) ? params.get('cat') : 'all';
  let play = cat === 'postcard' && PLAN_KINDS.includes(params.get('play')) ? params.get('play') : 'all';

  // 公開中：左邊一張款式縮圖（盲片顯示預設圖），右邊是名稱與資訊
  const card = (p) => h('a', { class: `hp-plan-card hp-plan-card--thumb${p.hostUid === uid ? ' hp-plan-card--host' : ''}`, href: `#/p/${p.id}` },
    h('div', { class: 'hp-plan-card__thumb' }, coverSlot(p, h('span', { class: 'hp-plan-card__wait' }), () => (covers[p.id]
      ? h('img', { src: covers[p.id], alt: '', decoding: 'async' })
      : isBlind(p) ? blindPostcard() : h('span', { class: 'hp-plan-card__noimg' }, CATEGORY_NOUN[planCategory(p)])))),
    h('div', { class: 'hp-plan-card__body' },
      h('span', { class: 'hp-plan-card__tags' }, categoryTag(p), kindTag(p), p.hostUid === uid ? h('span', { class: 'hp-tag' }, '你開的') : null),
      h('strong', {}, p.title),
      h('span', { class: 'hp-muted' }, `主揪 ${p.hostHandle} · 還剩 ${p.remaining} 張`),
      h('span', { class: 'hp-muted' },
        p.signupCloseDate ? `報名到 ${fmtDate(p.signupCloseDate)}` : '額滿為止', ` · ${fmtDate(p.sendBy)} 前寄出`)),
  );

  // 只有預覽圖、名稱、主揪，不能點進去看收寄細節
  const pic = (p) => coverSlot(p, h('div', { class: 'hp-mini__img' }), () => (covers[p.id]
    ? h('img', { class: 'hp-mini__img', src: covers[p.id], alt: '', decoding: 'async' })
    : h('div', { class: 'hp-mini__img hp-mini__img--blank' }, isBlind(p) ? '盲片交換' : CATEGORY_NOUN[planCategory(p)])));
  const mini = (p, kind, hidden) => h('div', { class: `hp-mini hp-mini--${kind}`, 'aria-hidden': hidden ? 'true' : null },
    h('div', { class: 'hp-mini__pic' }, pic(p),
      kind === 'done'
        ? h('span', { class: 'hp-postmark' }, h('small', {}, '完成'), h('b', {}, p.doneDate.slice(5).replace('-', '.')), h('small', {}, p.doneDate.slice(0, 4)))
        : h('span', { class: 'hp-mini__badge' }, p.status === 'full' ? '報名已滿' : '報名截止')),
    h('span', { class: 'hp-mini__tags' }, categoryTag(p), kindTag(p)),
    h('strong', {}, p.title),
    h('span', { class: 'hp-muted' }, `主揪 ${p.hostHandle}`),
  );

  const catName = () => (play !== 'all' ? KIND_LABEL[play] : cat === 'all' ? '' : CATEGORY_LABEL[cat]);
  const ongoingBody = (ongoing) => {
    if (!ongoing.length) return h('p', { class: 'hp-empty' }, `現在沒有進行中的${catName()}計畫。`);
    if (ongoing.length < MARQUEE_MIN) return h('div', { class: 'hp-mini-row' }, ongoing.map((p) => mini(p, 'ongoing')));
    // 跑馬燈：同一串放兩次，往左移一半剛好接回開頭；每張約 5 秒
    return h('div', { class: 'hp-marquee' },
      h('div', { class: 'hp-marquee__track', style: `--hp-marquee-time:${ongoing.length * 5}s` },
        ongoing.map((p) => mini(p, 'ongoing')), ongoing.map((p) => mini(p, 'ongoing', true))));
  };

  const counts = { all: list.length + ongoing.length + done.length };
  for (const c of CATEGORIES) counts[c] = [list, ongoing, done].reduce((n, l) => n + filterByCategory(l, c).length, 0);
  const playCounts = {};
  for (const k of ['all', ...PLAN_KINDS]) playCounts[k] = [list, ongoing, done].reduce((n, l) => n + filterByKind(filterByCategory(l, 'postcard'), k).length, 0);
  // 篩選記在網址，重新整理後還在
  const pick = (c, k) => {
    cat = c; play = k;
    const base = location.hash.split('?')[0] || '#/';
    const q = [c === 'all' ? '' : `cat=${c}`, k === 'all' ? '' : `play=${k}`].filter(Boolean).join('&');
    history.replaceState(null, '', q ? `${base}?${q}` : base);
    draw();
  };
  const sections = h('div', {});
  const filterBox = h('div', {});
  const draw = () => {
    const [l, o, d] = [list, ongoing, done].map((x) => filterByKind(filterByCategory(x, cat), play));
    filterBox.replaceChildren(
      categoryFilter(cat, counts, (c) => pick(c, 'all')),
      ...(cat === 'postcard' ? [kindFilter(play, playCounts, (k) => pick('postcard', k))] : []));
    sections.replaceChildren(
      h('section', { class: 'hp-card' },
        h('h2', {}, '公開中'),
        h('p', { class: 'hp-muted' }, '現在還能報名，點進去就能報名。'),
        l.length
          ? h('div', { class: 'hp-plan-list' }, l.map(card))
          : h('p', { class: 'hp-empty' }, `現在沒有公開中的${catName()}計畫。`)),
      h('section', { class: 'hp-card' },
        h('h2', {}, '進行中'),
        h('p', { class: 'hp-muted' }, '報名已滿，大家正在寄片。'),
        ongoingBody(o)),
      h('section', { class: 'hp-card' },
        h('h2', {}, '已完成'),
        h('p', { class: 'hp-muted' }, '每張片都收到了。'),
        d.length
          ? h('div', { class: 'hp-mini-grid' }, d.map((p) => mini(p, 'done')))
          : h('p', { class: 'hp-empty' }, `還沒有完成的${catName()}計畫。`)),
    );
    watchCovers();
  };
  draw();

  main.append(
    h('span', { class: 'hp-eyebrow' }, '· Open swaps ·'),
    h('h1', {}, '公開計畫'),
    h('p', { class: 'hp-muted' }, '主揪設成「公開」的計畫都在這裡。私人計畫不會出現，要有主揪分享的連結才看得到。'),
    filterBox,
    sections,
    h('section', { class: 'hp-card hp-start-card' },
      h('h2', {}, '沒有喜歡的？自己開一個吧！'),
      h('p', { class: 'hp-muted' }, '選好類別、款式、人數和寄出期限，把連結分享到社群，大家就能來報名。'),
      h('a', { class: 'hp-btn hp-btn--primary', href: uid ? '#/new' : '#/login?next=%2Fnew' }, uid ? '開新計畫' : '登入開新計畫')),
  );
}
