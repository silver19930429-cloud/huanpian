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

  let mode = 'login'; // login 登入／signup 註冊／reset 忘記密碼
  let cooldown = 0; // 重設信寄出後要等幾秒才能再寄
  const email = h('input', { type: 'email', autocomplete: 'email', required: true, placeholder: 'you@example.com' });
  const pw = h('input', { type: 'password', autocomplete: 'current-password', required: true, minLength: 6 });
  const pwField = field('密碼', pw, '至少 6 個字');
  const submit = h('button', { type: 'submit', class: `hp-btn${isWebview ? ' hp-btn--primary' : ''} hp-btn--block` });
  const forgot = h('button', { type: 'button', class: 'hp-linkbtn' }, '忘記密碼？');
  const switcher = h('button', { type: 'button', class: 'hp-linkbtn' });
  const title = h('h2', {});
  const resetHint = h('p', { class: 'hp-field__hint' }, '平常用 Google 登入的話，不用重設密碼。');
  const sent = h('p', { class: 'hp-note', role: 'status', hidden: true });

  const TEXT = {
    login: { title: '用 Email 登入', submit: '登入', switcher: '註冊' },
    signup: { title: '用 Email 註冊', submit: '註冊', switcher: '登入' },
    reset: { title: '忘記密碼', submit: '寄重設密碼信', switcher: '回到登入' },
  };
  const paintSubmit = () => {
    const wait = mode === 'reset' && cooldown > 0;
    submit.disabled = wait;
    submit.textContent = wait ? `再寄一次（${cooldown} 秒）` : TEXT[mode].submit;
  };
  const tick = () => {
    paintSubmit();
    if (cooldown > 0) setTimeout(() => { cooldown--; tick(); }, 1000);
  };
  const setMode = (m) => {
    mode = m;
    const reset = m === 'reset';
    title.textContent = TEXT[m].title;
    switcher.textContent = TEXT[m].switcher;
    pw.autocomplete = m === 'signup' ? 'new-password' : 'current-password';
    pw.disabled = reset; // 藏起來的密碼欄不要擋住送出
    pwField.hidden = reset;
    forgot.hidden = m !== 'login';
    resetHint.hidden = !reset;
    sent.hidden = true;
    paintSubmit();
  };
  switcher.onclick = () => setMode(mode === 'login' ? 'signup' : 'login');
  forgot.onclick = () => { setMode('reset'); email.focus(); };
  setMode('login');

  const form = h('form', {
    class: 'hp-form',
    onsubmit: async (e) => {
      e.preventDefault();
      if (submit.disabled) return;
      submit.disabled = true;
      const address = email.value.trim();
      try {
        if (mode === 'reset') {
          await ctx.store.sendPasswordReset(address);
          // 不說這個 email 有沒有註冊過，免得被拿來查誰有帳號
          sent.textContent = `如果 ${address} 註冊過，很快會收到重設密碼的信。找不到的話看一下垃圾郵件。`;
          sent.hidden = false;
          cooldown = 60; tick();
          return;
        }
        if (mode === 'login') await ctx.store.signInEmail(address, pw.value);
        else await ctx.store.signUpEmail(address, pw.value);
        ctx.go(next);
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        paintSubmit();
      }
    },
  }, title, field('Email', email), pwField, resetHint, submit, sent, forgot, switcher);

  const google = h('button', {
    class: 'hp-btn hp-btn--primary hp-btn--block', type: 'button',
    onclick: async () => {
      try { await ctx.store.signInGoogle(); ctx.go(next); } catch (err) { toast(err.message, 'error'); }
    },
  }, '用 Google 帳號登入');

  main.append(
    h('section', { class: 'hp-card hp-auth' },
      h('h1', {}, '登入幻片'),
      h('p', { class: 'hp-muted' }, '登入後就能開團、報名。地址只有寄件雙方看得到。'),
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
