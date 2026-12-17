import { h, fmtDate } from '../ui.js';
import { a2hButton, a2hInstalled } from '../a2h.js';

/** 封面右上的信紙插圖（只用設計系統的顏色；Logo 留在頁首就好） */
function letterArt() {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  el.setAttribute('class', 'hp-hero__letter');
  el.setAttribute('viewBox', '0 0 120 150');
  el.setAttribute('aria-hidden', 'true');
  const rules = Array.from({ length: 8 }, (_, i) => `<line class="l-rule" x1="14" x2="106" y1="${44 + i * 12}" y2="${44 + i * 12}"/>`).join('');
  const ink = [[16, 40, 70], [16, 52, 88], [16, 64, 80], [16, 76, 60], [16, 88, 84], [16, 100, 50]]
    .map(([x, y, w]) => `<path class="l-ink" d="M${x} ${y - 3} q ${w / 6} -4 ${w / 3} 0 t ${w / 3} 0 t ${w / 3} 0"/>`).join('');
  el.innerHTML = `
    <rect class="l-sheet" x="4" y="4" width="112" height="142" rx="2"/>
    <rect class="l-band" x="4" y="4" width="112" height="22" rx="2"/>
    <rect class="l-stamp" x="84" y="9" width="24" height="28" rx="1"/>
    <circle class="l-stamp-dot" cx="96" cy="23" r="6"/>
    ${rules}${ink}
    <path class="l-fold" d="M116 120 L116 146 L90 146 Z"/>
    <circle class="l-seal" cx="28" cy="128" r="10"/>
    <path class="l-heart" d="M28 133 l-5 -5 a3 3 0 0 1 5 -4 a3 3 0 0 1 5 4 z"/>`;
  return el;
}

export async function renderHome(main, ctx) {
  if (!ctx.user) {
    main.append(h('section', { class: 'hp-hero' },
      letterArt(),
      h('p', { class: 'hp-script' }, 'Hello from'),
      h('h1', {}, '明信片交換，不用再翻留言'),
      h('p', {}, '開團、報名、交換地址、寄出和收到回報，都在同一個地方。大家只看得到彼此的 ID。'),
      h('ol', { class: 'hp-steps' },
        h('li', {}, '主揪開計畫，把連結分享到 PTT、IG、Threads 等社群'),
        h('li', {}, '片友點連結報名，自動拿到編號'),
        h('li', {}, '雙方看得到對方地址，寄出'),
        h('li', {}, '寄出、收到都勾一下，拍照回報'),
      ),
      h('div', { class: 'hp-row' },
        h('a', { class: 'hp-btn hp-btn--primary', href: '#/login' }, '登入開始'),
        a2hButton()),
    ));
    return;
  }
  if (!ctx.profile) { ctx.go('/me'); return; }

  const [hosting, joined] = await Promise.all([
    ctx.store.listHosting(ctx.user.uid), ctx.store.listJoined(ctx.user.uid),
  ]);
  const card = (p, role) => h('a', { class: `hp-plan-card${role === '主揪' ? ' hp-plan-card--host' : ''}`, href: `#/p/${p.id}` },
    h('span', { class: 'hp-tag' }, role),
    h('strong', {}, p.title),
    h('span', { class: 'hp-muted' }, `主揪 ${p.hostHandle} · ${fmtDate(p.sendBy)} 前寄出${p.closed ? ' · 已截止' : ''}`),
  );
  main.append(
    h('span', { class: 'hp-eyebrow' }, '· My postcards ·'),
    h('h1', {}, '我的計畫'),
    h('section', { class: 'hp-card' },
      h('h2', {}, `我開的（${hosting.length}）`),
      hosting.length
        ? h('div', { class: 'hp-plan-list' }, hosting.map((p) => card(p, '主揪')))
        : h('p', { class: 'hp-empty' }, '還沒開過計畫。', h('a', { href: '#/new' }, '開一個吧！')),
    ),
    h('section', { class: 'hp-card' },
      h('h2', {}, `我參加的（${joined.length}）`),
      joined.length
        ? h('div', { class: 'hp-plan-list' }, joined.map((p) => card(p, '片友')))
        : h('p', { class: 'hp-empty' }, '還沒參加任何計畫。從主揪分享的連結點進來就能報名。'),
    ),
    a2hInstalled() ? null : h('section', { class: 'hp-card hp-a2h-card' },
      h('p', {}, '把幻片加到手機主畫面，下次點圖示就能打開。'),
      a2hButton()),
  );
}
