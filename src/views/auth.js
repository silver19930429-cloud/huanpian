import { h, field, toast } from '../ui.js';

const ua = navigator.userAgent;
const isLine = /\bLine\//i.test(ua);
const isWebview = isLine || /FBAN|FBAV|Instagram|; wv\)/i.test(ua);

export function renderLogin(main, ctx, params) {
  const next = params.get('next') || '/';
  if (ctx.user) { ctx.go(ctx.user.emailVerified ? next : '/'); return; }

  // LINE 內建瀏覽器不能用 Google 登入：用 LINE 官方參數改開外部瀏覽器
  if (isLine && !location.search.includes('openExternalBrowser')) {
    const u = new URL(location.href);
    u.searchParams.set('openExternalBrowser', '1');
    location.replace(u.toString());
  }

  let mode = 'login';
  const email = h('input', { type: 'email', autocomplete: 'email', required: true, placeholder: 'you@example.com' });
  const pw = h('input', { type: 'password', autocomplete: 'current-password', required: true, minLength: 6 });
  const submit = h('button', { type: 'submit', class: `hp-btn${isWebview ? ' hp-btn--primary' : ''} hp-btn--block` }, '登入');
  const switcher = h('button', { type: 'button', class: 'hp-linkbtn' }, '還沒有帳號？註冊');
  const title = h('h2', {}, '用 Email 登入');

  switcher.onclick = () => {
    mode = mode === 'login' ? 'signup' : 'login';
    title.textContent = mode === 'login' ? '用 Email 登入' : '用 Email 註冊';
    submit.textContent = mode === 'login' ? '登入' : '註冊';
    switcher.textContent = mode === 'login' ? '還沒有帳號？註冊' : '已經有帳號？登入';
    pw.autocomplete = mode === 'login' ? 'current-password' : 'new-password';
  };

  const form = h('form', {
    class: 'hp-form',
    onsubmit: async (e) => {
      e.preventDefault();
      submit.disabled = true;
      try {
        if (mode === 'login') await ctx.store.signInEmail(email.value.trim(), pw.value);
        else await ctx.store.signUpEmail(email.value.trim(), pw.value);
        ctx.go(next);
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        submit.disabled = false;
      }
    },
  }, title, field('Email', email), field('密碼', pw, '至少 6 個字'), submit, switcher);

  const google = h('button', {
    class: 'hp-btn hp-btn--primary hp-btn--block', type: 'button',
    onclick: async () => {
      try { await ctx.store.signInGoogle(); ctx.go(next); } catch (err) { toast(err.message, 'error'); }
    },
  }, '用 Google 帳號登入');

  main.append(
    h('section', { class: 'hp-card hp-auth' },
      h('h1', {}, '登入幻片'),
      h('p', { class: 'hp-muted' }, '登入後就能開團、報名。地址只有配對到的雙方看得到。'),
      isWebview
        ? h('p', { class: 'hp-note' }, '你正在 App 內建的瀏覽器裡，Google 登入可能無法使用。請按右上角「⋯」選「用瀏覽器開啟」，或改用下面的 Email 登入。')
        : google,
      h('div', { class: 'hp-divider' }, '或'),
      form,
    ),
  );
}

export function renderVerify(main, ctx) {
  let cooldown = 0;
  const resend = h('button', { class: 'hp-btn', type: 'button' }, '重寄驗證信');
  const tick = () => {
    resend.disabled = cooldown > 0;
    resend.textContent = cooldown > 0 ? `重寄驗證信（${cooldown} 秒）` : '重寄驗證信';
    if (cooldown > 0) { cooldown--; setTimeout(tick, 1000); }
  };
  resend.onclick = async () => {
    await ctx.store.resendVerification();
    toast('已重寄，請到信箱收信');
    cooldown = 60; tick();
  };
  const check = h('button', {
    class: 'hp-btn hp-btn--primary', type: 'button',
    onclick: async () => {
      const u = await ctx.store.reloadUser();
      if (u?.emailVerified) { location.reload(); } else toast('還沒驗證成功，請點信裡的連結', 'error');
    },
  }, '我已經點了驗證連結');

  main.append(h('section', { class: 'hp-card hp-auth' },
    h('h1', {}, '請驗證你的 Email'),
    h('p', {}, `驗證信已寄到 ${ctx.user.email}，點信裡的連結後回來按下面的按鈕。找不到的話看一下垃圾郵件。`),
    h('div', { class: 'hp-row' }, check, resend),
    h('button', { class: 'hp-linkbtn', onclick: () => ctx.store.signOut() }, '換一個帳號'),
  ));
}
