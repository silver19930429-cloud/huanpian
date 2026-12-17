import './fonts.js';
import './styles.css';
import { store } from './store/index.js';
import { h } from './ui.js';
import logoUrl from './assets/logo.png';
import { renderHome } from './views/home.js';
import { renderLogin, renderVerify } from './views/auth.js';
import { renderProfile } from './views/profile.js';
import { renderNewPlan } from './views/planNew.js';
import { renderPlan } from './views/plan.js';
import { renderAlbum } from './views/album.js';
import { handleAddHomeParam } from './a2h.js';

const app = document.getElementById('app');
let user = null;
let profile = null;
let authReady = false;

/** 給每個畫面用的共用資訊 */
export const ctx = {
  get user() { return user; },
  get profile() { return profile; },
  store,
  go(path) { location.hash = path; },
  async refreshProfile() { profile = user ? await store.getProfile(user.uid) : null; },
  rerender: () => route(),
};

function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  return { path, params: new URLSearchParams(qs || '') };
}

function header(path) {
  const nav = user
    ? [
        h('a', { href: '#/' }, '我的計畫'),
        h('a', { href: '#/new' }, '開新計畫'),
        h('a', { href: '#/me', class: 'hp-nav__me' }, profile ? profile.handle : '個人資料'),
      ]
    : path === '/' ? [] : [h('a', { href: '#/login' }, '登入')]; // 首頁封面已經有「登入開始」
  return h('header', { class: 'hp-header' },
    h('a', { href: '#/', class: 'hp-logo' }, h('img', { class: 'hp-logo__img', src: logoUrl, alt: '', width: 44, height: 52 }), '幻片'),
    h('nav', { class: 'hp-nav' }, nav),
  );
}

function demoBanner() {
  if (!store.isDemo) return null;
  return h('div', { class: 'hp-demo' },
    '展示模式：資料只存在這台瀏覽器，不會寄出任何東西。',
    user ? h('button', { class: 'hp-linkbtn', onclick: async () => { await store.signOut(); ctx.go('/login'); } }, '換一個身分') : null,
  );
}

async function route() {
  if (!authReady) return;
  const { path, params } = parseHash();
  const main = h('main', { class: 'hp-main' });
  app.replaceChildren(demoBanner() || '', header(path), main);
  window.scrollTo(0, 0);

  const needLogin = (next) => ctx.go(`/login?next=${encodeURIComponent(next)}`);
  try {
    if (path === '/login') return renderLogin(main, ctx, params);
    if (user && !user.emailVerified) return renderVerify(main, ctx);

    const albumMatch = /^\/p\/([\w-]+)\/album$/.exec(path);
    if (albumMatch) return await renderAlbum(main, ctx, albumMatch[1]);
    const planMatch = /^\/p\/([\w-]+)$/.exec(path);
    if (planMatch) return await renderPlan(main, ctx, planMatch[1]);

    if (!user) {
      if (path === '/') return renderHome(main, ctx);
      return needLogin(path);
    }
    if (path === '/me') return await renderProfile(main, ctx, params);
    if (path === '/new') return await renderNewPlan(main, ctx);
    return await renderHome(main, ctx);
  } catch (e) {
    console.error(e);
    main.replaceChildren(h('div', { class: 'hp-card hp-error' }, '出了點問題：', e.message || String(e)));
  }
}

store.onAuth(async (u) => {
  user = u;
  await ctx.refreshProfile().catch(() => { profile = null; });
  authReady = true;
  route();
});
window.addEventListener('hashchange', route);
handleAddHomeParam();
