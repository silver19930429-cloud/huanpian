import './loadFonts.js';
import './styles.css';
import { store } from './store/index.js';
import { h, toast } from './ui.js';
import logoUrl from './assets/logo.webp';
import { renderHome } from './views/home.js';
import { renderLogin, renderVerify } from './views/auth.js';
import { renderProfile } from './views/profile.js';
import { renderNewPlan } from './views/planNew.js';
import { renderPlan } from './views/plan.js';
import { renderAlbum } from './views/album.js';
import { renderNotices } from './views/notices.js';
import { renderFeedback } from './views/feedback.js';
import { renderAdmin } from './views/admin.js';
import { renderExplore } from './views/explore.js';
import { startUpdateCheck } from './update.js';
import { startPullToRefresh } from './pull.js';
import { renderChangelog } from './views/changelog.js';
import { registerSw } from './push.js';
import { handleAddHomeParam } from './a2h.js';
import { SPONSOR_URL } from './config.js';

const app = document.getElementById('app');
let user = null;
let profile = null;
let admin = false; // 是不是站長
let authReady = false;

/** 給每個畫面用的共用資訊 */
export const ctx = {
  get user() { return user; },
  get profile() { return profile; },
  get isAdmin() { return admin; },
  store,
  go(path) { location.hash = path; },
  async refreshProfile() { profile = user ? await store.getProfile(user.uid) : null; },
  /** 重畫這一頁。平常回到頁首；給 at（CSS 選擇器）就留在原位，讓那一塊停在畫面上同樣的位置 */
  rerender: ({ at } = {}) => (at ? refreshInPlace(at) : route()),
  refreshUnread: () => refreshUnread(true),
  setTab,
  setShare,
};

function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  return { path, params: new URLSearchParams(qs || '') };
}

/** 導覽列的小圖示（手機底部分頁列才顯示；線條用 currentColor，跟字同色） */
const NAV_ICON = {
  explore: 'M4 5h16v14H4z M4 9h16 M8 13h5',
  mine: 'M5 4h14v16l-7-4-7 4z',
  new: 'M12 5v14 M5 12h14',
  notices: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4z M10 20h4',
  share: 'M12 15V3 M7 8l5-5 5 5 M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7',
  me: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21a8 8 0 0 1 16 0',
};
function navIcon(name, cls = 'hp-nav__ic') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', NAV_ICON[name]);
  svg.append(path);
  return svg;
}

function header(path) {
  // 登入後：手機上整排移到畫面底部變成分頁列（CSS .hp-nav--tabs），電腦上維持在右上角
  const tab = (href, name, label, { children = [], ...extra } = {}) => {
    const here = href === '#/explore' ? ['/', '/explore'].includes(path) : `#${path}` === href || (href === '#/mine' && path.endsWith('/album')); // 計畫頁要讀到資料才知道是誰的，由 setTab 標
    return h('a', { href, ...extra, class: `hp-nav__tab ${extra.class || ''}`.trim(), 'aria-current': here ? 'page' : null },
      navIcon(name), h('span', { class: 'hp-nav__label' }, label), ...children);
  };
  const nav = user
    ? [
        tab('#/explore', 'explore', '公開計畫'),
        tab('#/mine', 'mine', '我的計畫'),
        tab('#/new', 'new', '開新計畫'),
        tab('#/notices', 'notices', '通知', { class: 'hp-nav__notices', children: [h('span', { class: 'hp-dot', hidden: true, 'aria-label': '有新通知' })] }),
        tab('#/me', 'me', profile ? profile.handle : '個人資料', { class: 'hp-nav__me', title: '個人資料' }),
      ]
    : [h('a', { href: '#/explore' }, '公開計畫'), path === '/login' ? null : h('a', { href: '#/login' }, '登入')];
  return h('header', { class: 'hp-header' },
    h('a', { href: '#/', class: 'hp-logo' }, h('img', { class: 'hp-logo__img', src: logoUrl, alt: '', width: 32, height: 38 }), '幻片'),
    h('nav', { class: `hp-nav${user ? ' hp-nav--tabs' : ''}`, 'aria-label': '主選單' }, nav),
  );
}

/** 標出選單現在在哪一格；href 是 null 就都不標 */
function setTab(href) {
  for (const a of document.querySelectorAll('.hp-nav a')) {
    if (a.getAttribute('href') === href) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}

/** 頁首右邊的「分享」：計畫頁讀到資料後才放上去，換頁時頁首重畫就不見了。link 是 null 就拿掉 */
function setShare(path, link) {
  if (parseHash().path !== path) return; // 讀到一半已經換頁
  const header = document.querySelector('.hp-header');
  header.querySelector('.hp-share')?.remove();
  if (!link) return;
  header.append(h('button', { type: 'button', class: 'hp-share', onclick: () => shareLink(link) }, navIcon('share', 'hp-share__ic'), '分享'));
}
/** 手機跳出系統的分享選單；沒有的瀏覽器改成複製連結 */
async function shareLink(link) {
  if (typeof navigator.share === 'function') {
    try { await navigator.share(link); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(link.url); toast('已複製連結'); } catch { toast('沒辦法複製，請從網址列複製', 'error'); }
}

const UNREAD_MS = 30_000;
let unread = { uid: null, n: 0, at: 0 };
function showUnread() {
  const dot = document.querySelector('.hp-nav__notices .hp-dot');
  if (!dot) return;
  dot.hidden = !unread.n;
  dot.setAttribute('aria-label', `${unread.n} 則新通知`);
}
/** 標頭「通知」旁的紅點：有沒看過的通知才顯示。換頁時 30 秒內不重查，先用上次的數字；force 是一定要重查 */
async function refreshUnread(force = false) {
  if (!user?.emailVerified) return;
  const { uid } = user;
  if (unread.uid === uid) {
    showUnread();
    if (!force && Date.now() - unread.at < UNREAD_MS) return;
  }
  try {
    const list = await store.listNotices();
    if (user?.uid !== uid) return; // 讀到一半換人登入了
    unread = { uid, n: list.filter((x) => !x.read).length, at: Date.now() };
    showUnread();
  } catch (e) { console.warn('notices', e?.message); } // 讀不到就不顯示
}

/** 頁尾：每頁最下面的小字連結（意見回饋／更新紀錄／贊助幻片；站長多一個站長頁） */
function footer(path) {
  const from = ['/feedback', '/login', '/changelog'].includes(path) ? '' : `?from=${encodeURIComponent(path)}`;
  return h('footer', { class: 'hp-footer' },
    h('a', { href: `#/feedback${from}` }, '意見回饋'),
    h('a', { href: '#/changelog' }, '更新紀錄'),
    SPONSOR_URL ? h('a', { href: SPONSOR_URL, target: '_blank', rel: 'noopener' }, '贊助幻片') : null,
    admin ? h('a', { href: '#/admin' }, '站長頁') : null,
  );
}

function demoBanner() {
  if (!store.isDemo) return null;
  return h('div', { class: 'hp-demo' },
    '展示模式：資料只存在這台瀏覽器，不會寄出任何東西。',
    user ? h('button', { class: 'hp-linkbtn', onclick: async () => { history.replaceState(null, '', '#/login'); await store.signOut(); } }, '換一個身分') : null,
  );
}

let routeNo = 0; // 第幾次畫面，讀資料讀到一半又換頁時，舊的就不要放上去

async function route() {
  if (!authReady) return;
  routeNo += 1;
  const { path, params } = parseHash();
  const main = h('main', { class: 'hp-main' });
  app.replaceChildren(demoBanner() || '', header(path), main, footer(path));
  if (path !== '/notices') refreshUnread();
  window.scrollTo(0, 0);
  await renderPage(main, path, params);
}

/** 先在背後畫好新的內容再整塊換掉，畫面不會閃、也不會跳回頁首 */
async function refreshInPlace(at) {
  routeNo += 1;
  const no = routeNo;
  const { path, params } = parseHash();
  const main = h('main', { class: 'hp-main' });
  await renderPage(main, path, params);
  if (no !== routeNo) return;
  const y = window.scrollY;
  const top = document.querySelector(at)?.getBoundingClientRect().top;
  app.querySelector('main').replaceWith(main);
  const el = document.querySelector(at);
  if (!el || top === undefined) { window.scrollTo(0, y); return; }
  window.scrollBy(0, el.getBoundingClientRect().top - top);
  // 表單收起來後那一塊變矮，可能整個跑出畫面：捲回看得到的地方
  const box = el.getBoundingClientRect();
  if (box.bottom < 100 || box.top > window.innerHeight - 100) el.scrollIntoView({ block: 'center' });
}

/** 依網址把內容畫進 main */
async function renderPage(main, path, params) {
  const needLogin = (next) => ctx.go(`/login?next=${encodeURIComponent(next)}`);
  try {
    if (path === '/login') return renderLogin(main, ctx, params);
    if (path === '/feedback') return renderFeedback(main, ctx, params); // 沒登入、還沒驗證 email 也能送
    if (user && !user.emailVerified) return renderVerify(main, ctx);

    const albumMatch = /^\/p\/([\w-]+)\/album$/.exec(path);
    if (albumMatch) return await renderAlbum(main, ctx, albumMatch[1]);
    const planMatch = /^\/p\/([\w-]+)$/.exec(path);
    if (planMatch) {
      // 從「寄出了」通知點進來要回報收到：沒登入就先登入，登入後回到同一個地方
      if (params.get('recv') && !user) return needLogin(`${path}?${params}`);
      return await renderPlan(main, ctx, planMatch[1], params);
    }
    if (path === '/explore') return await renderExplore(main, ctx, params);
    if (path === '/changelog') return await renderChangelog(main, ctx); // 沒登入也能看

    if (!user) {
      if (path === '/') return renderHome(main, ctx);
      return needLogin(path);
    }
    if (path === '/notices') return await renderNotices(main, ctx);
    if (path === '/admin') return await renderAdmin(main, ctx);
    if (path === '/me') return await renderProfile(main, ctx, params);
    if (path === '/new') return await renderNewPlan(main, ctx);
    if (path === '/mine') return await renderHome(main, ctx);
    if (!profile) return ctx.go('/me');
    return await renderExplore(main, ctx, params); // 登入後的主頁＝公開計畫＋「自己開一個吧」
  } catch (e) {
    console.error(e);
    main.replaceChildren(h('div', { class: 'hp-card hp-error' }, '出了點問題：', e.message || String(e)));
  }
}

store.onAuth(async (u) => {
  user = u;
  [, admin] = await Promise.all([
    ctx.refreshProfile().catch(() => { profile = null; }),
    u?.emailVerified ? store.isAdmin().catch(() => false) : false,
  ]);
  authReady = true;
  route();
});
window.addEventListener('hashchange', route);
handleAddHomeParam();
startUpdateCheck();
startPullToRefresh();
if (!store.isDemo && 'Notification' in window && Notification.permission === 'granted') registerSw();
