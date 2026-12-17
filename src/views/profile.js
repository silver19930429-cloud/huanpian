import { NOTIFY_TYPES, wantsMail } from '../logic/mail.js';
import { h, field, toast } from '../ui.js';
import { validateHandle } from '../logic/slots.js';
import { socialsEditor, socialChips } from './socials.js';

export function addressInputs(addr = {}) {
  const inputs = {
    name: h('input', { required: true, autocomplete: 'name', value: addr.name || '', maxLength: 40 }),
    zip: h('input', { required: true, inputMode: 'numeric', autocomplete: 'postal-code', value: addr.zip || '', maxLength: 10 }),
    line: h('textarea', { required: true, rows: 2, autocomplete: 'street-address', maxLength: 200 }, addr.line || ''),
    en: h('textarea', { rows: 2, maxLength: 300, placeholder: '選填，國外片友會用到' }, addr.en || ''),
  };
  const fields = [
    field('收件人姓名', inputs.name),
    field('郵遞區號', inputs.zip),
    field('地址', inputs.line),
    field('英文地址', inputs.en),
  ];
  const read = () => ({
    name: inputs.name.value.trim(), zip: inputs.zip.value.trim(),
    line: inputs.line.value.trim(), en: inputs.en.value.trim(),
  });
  return { fields, read };
}

export async function renderProfile(main, ctx, params) {
  const next = params.get('next');
  const priv = (await ctx.store.getPrivate()) || {};

  // 1. ID
  let idSection;
  if (ctx.profile) {
    idSection = h('section', { class: 'hp-card' },
      h('h2', {}, '你的 ID'),
      h('p', { class: 'hp-id' }, ctx.profile.handle),
      socialChips(ctx.profile.socials),
      h('p', { class: 'hp-muted' }, `別人會看到你的 ID 和你選擇公開的社群帳號。登入帳號：${ctx.user.email}（不公開）`),
    );
  } else {
    const input = h('input', { required: true, maxLength: 20, autocapitalize: 'off', placeholder: '例如 huanpian_2026' });
    const btn = h('button', { class: 'hp-btn hp-btn--primary', type: 'submit' }, '設定 ID');
    idSection = h('form', {
      class: 'hp-card hp-form',
      onsubmit: async (e) => {
        e.preventDefault();
        const err = validateHandle(input.value);
        if (err) return toast(err, 'error');
        btn.disabled = true;
        try {
          await ctx.store.claimHandle(input.value.trim());
          await ctx.refreshProfile();
          toast('ID 設定好了');
          ctx.rerender();
        } catch (e2) { toast(e2.message, 'error'); btn.disabled = false; }
      },
    },
      h('h2', {}, '第一步：設定你的 ID'),
      field('ID', input, '英文、數字、底線，2–20 字。設定後不能改，可以用你在 PTT、IG 等社群常用的名字。'),
      btn,
    );
  }

  // 2. 預設收件資料
  const addr = addressInputs(priv.address);
  const raincoat = h('input', { type: 'checkbox', checked: !!priv.raincoat });
  const saveBtn = h('button', { class: 'hp-btn hp-btn--primary', type: 'submit', disabled: !ctx.profile }, '儲存收件資料');
  const addrForm = h('form', {
    class: 'hp-card hp-form',
    onsubmit: async (e) => {
      e.preventDefault();
      saveBtn.disabled = true;
      try {
        await ctx.store.savePrivate({ address: addr.read(), raincoat: raincoat.checked });
        toast('已儲存');
        if (next) ctx.go(next);
      } catch (e2) { toast(e2.message, 'error'); } finally { saveBtn.disabled = false; }
    },
  },
    h('h2', {}, ctx.profile ? '預設收件資料' : '第二步：預設收件資料'),
    h('p', { class: 'hp-muted' }, '只有跟你配對的人看得到（主揪看得到報名者、報名者看得到主揪）。報名時還可以再改。'),
    addr.fields,
    h('label', { class: 'hp-check' }, raincoat, '我收片時預設要「穿雨衣」（套防水袋）'),
    saveBtn,
  );

  main.append(
    h('span', { class: 'hp-eyebrow' }, '· Profile ·'),
    h('h1', {}, '個人資料'),
    idSection,
    ctx.profile ? socialsEditor(ctx) : null,
    addrForm,
    ctx.profile ? notifyForm(ctx, priv) : null,
    h('button', { class: 'hp-linkbtn', onclick: async () => { await ctx.store.signOut(); ctx.go('/'); } }, '登出'),
  );
}

/** Email 通知開關（預設全開） */
function notifyForm(ctx, priv) {
  const boxes = Object.entries(NOTIFY_TYPES).map(([k, label]) => {
    const cb = h('input', { type: 'checkbox', checked: wantsMail(priv, k) });
    return { k, cb, el: h('label', { class: 'hp-check' }, cb, label) };
  });
  const btn = h('button', { class: 'hp-btn hp-btn--primary', type: 'submit' }, '儲存通知設定');
  return h('form', {
    class: 'hp-card hp-form',
    onsubmit: async (e) => {
      e.preventDefault();
      btn.disabled = true;
      try {
        await ctx.store.savePrivate({ notify: Object.fromEntries(boxes.map((b) => [b.k, b.cb.checked])) });
        toast('已儲存');
      } catch (e2) { toast(e2.message, 'error'); } finally { btn.disabled = false; }
    },
  },
    h('h2', {}, 'Email 通知'),
    h('p', { class: 'hp-muted' }, `通知會寄到 ${ctx.user.email}。對方看不到你的 email。${ctx.store.isDemo ? '（展示模式不會真的寄信）' : ''}`),
    h('fieldset', {}, h('legend', {}, '這些事發生時寄信給我：'), boxes.map((b) => b.el)),
    btn,
  );
}

/** 需要 ID 和地址才能做的事，先檢查；缺的話帶去個人資料頁 */
export async function requireSetup(ctx, nextPath) {
  if (!ctx.profile) { ctx.go(`/me?next=${encodeURIComponent(nextPath)}`); return null; }
  const priv = await ctx.store.getPrivate();
  if (!priv?.address?.line) { ctx.go(`/me?next=${encodeURIComponent(nextPath)}`); return null; }
  return priv;
}
