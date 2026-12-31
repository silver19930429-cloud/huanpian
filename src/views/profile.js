import { NOTIFY_TYPES, MAIL_TYPES, wantsPush, wantsMail } from '../logic/notice.js';
import { pushState, enablePush, disablePush } from '../push.js';
import { h, field, toast, sending, askConfirm } from '../ui.js';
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
  const set = (a = {}) => { for (const k of Object.keys(inputs)) inputs[k].value = a[k] || ''; };
  return { fields, read, set };
}

/** 收件資料小卡（唯讀） */
export function addressCard(title, a) {
  return h('div', { class: 'hp-address' },
    title ? h('h3', {}, title) : null,
    h('p', {}, a.zip, ' ', a.line),
    h('p', {}, a.name),
    a.en ? h('p', { class: 'hp-muted hp-pre' }, a.en) : null,
    a.note ? h('p', { class: 'hp-muted' }, `留言：${a.note}`) : null,
  );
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

  // 2. 預設收件資料：第一次要填才整張打開；填過就收成小卡，按「修改」再打開
  const unsaved = unsavedTracker();
  const addr = addressInputs(priv.address);
  const raincoat = h('input', { type: 'checkbox', checked: !!priv.raincoat });
  const saveBtn = h('button', { class: 'hp-btn hp-btn--primary', type: 'submit', disabled: !ctx.profile }, '儲存收件資料');
  let saved = { address: priv.address, raincoat: !!priv.raincoat };
  const summary = h('div', { class: 'hp-addr-summary' });
  const cancelBtn = h('button', {
    class: 'hp-btn', type: 'button',
    onclick: () => { addr.set(saved.address); raincoat.checked = saved.raincoat; unsaved.clean(addrForm); collapse(); },
  }, '取消');
  const editor = h('div', { class: 'hp-form' },
    h('p', { class: 'hp-muted' }, '只有跟你配對的人看得到（主揪看得到報名者、報名者看得到主揪）。報名時還可以再改。'),
    addr.fields,
    h('label', { class: 'hp-check' }, raincoat, '我收片時預設要「穿雨衣」（套防水袋）'),
    saveBtn,
    cancelBtn,
  );
  const showEditor = (open) => { editor.hidden = !open; summary.hidden = open; cancelBtn.hidden = !saved.address?.line; };
  const drawSummary = () => summary.replaceChildren(
    addressCard(null, saved.address),
    h('p', { class: 'hp-muted' }, saved.raincoat ? '收片時預設要穿雨衣。' : '收片時預設不用穿雨衣。'),
    h('button', { class: 'hp-btn hp-btn--block', type: 'button', onclick: () => showEditor(true) }, '修改收件資料'),
  );
  const collapse = () => {
    drawSummary();
    showEditor(false);
    addrForm.scrollIntoView({ block: 'center' }); // 表單變短，別讓畫面跳到別區
  };
  const titles = (list) => list.map((c) => `「${c.title}」`).join('、');
  async function removeAddress(e) {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const copies = await ctx.store.listAddressCopies();
      const kept = copies.filter((c) => c.needed);
      const unused = copies.filter((c) => !c.needed);
      if (!saved.address?.line && !unused.length) {
        toast(kept.length ? `${titles(kept)}還在交換，收到片後才能刪` : '沒有收件資料可以刪');
        return;
      }
      const ok = await askConfirm([
        '確定要刪除收件資料嗎？刪了不能復原，下次交換要重新填。',
        unused.length ? `這些計畫裡的地址也會一起刪掉：${titles(unused)}` : null,
        kept.length ? `${titles(kept)}還在交換，計畫裡那份地址會先留著，等你收到片（主揪還要截止報名）再來按一次。` : null,
        '對方已經抄下來的地址，我們沒辦法收回。',
      ], '刪除');
      if (!ok) return;
      await ctx.store.deleteAddress();
      saved = { ...saved, address: undefined };
      addr.set();
      unsaved.clean(addrForm);
      showEditor(true);
      toast('已刪除收件資料');
    } catch { toast('沒有刪成功，請檢查網路後再試一次', 'error'); } finally { btn.disabled = false; }
  }
  const addrForm = h('form', {
    class: 'hp-card hp-form',
    onsubmit: async (e) => {
      e.preventDefault();
      const done = sending(saveBtn, '儲存中…');
      try {
        const data = { address: addr.read(), raincoat: raincoat.checked };
        await ctx.store.savePrivate(data);
        saved = data;
        unsaved.clean(addrForm);
        toast('已儲存');
        if (next) ctx.go(next); else collapse();
      } catch (e2) { toast(e2.message, 'error'); } finally { done(); }
    },
  },
    h('h2', {}, ctx.profile ? '預設收件資料' : '第二步：預設收件資料'),
    summary,
    editor,
    ctx.profile && !next ? h('button', { class: 'hp-linkbtn hp-linkbtn--danger', type: 'button', onclick: removeAddress }, '刪除收件資料') : null,
  );
  // 帶著 next 來的是正在走設定流程，要能按「儲存」繼續，所以保持打開
  const filled = !!(ctx.profile && !next && saved.address?.line);
  if (filled) drawSummary();
  showEditor(!filled);

  const socials = ctx.profile ? socialsEditor(ctx) : null;
  const notify = ctx.profile ? notifyForm(ctx, priv, unsaved) : null;
  if (socials) unsaved.track(socials, '社群帳號');
  unsaved.track(addrForm, '收件資料');
  if (notify) unsaved.track(notify, '通知設定');
  unsaved.guard(main);

  main.append(...[
    h('span', { class: 'hp-eyebrow' }, '· Profile ·'),
    h('h1', {}, '個人資料'),
    idSection,
    socials,
    addrForm,
    notify,
    h('button', { class: 'hp-linkbtn', onclick: async () => { await ctx.store.signOut(); ctx.go('/'); } }, '登出'),
    next ? null : deleteAccountBox(ctx),
  ].filter(Boolean)); // 原生 append(null) 會在畫面上印出「null」
}

/** 刪除帳號：平常收起來；要打「刪除」兩個字才能按 */
function deleteAccountBox(ctx) {
  const WORD = '刪除';
  const word = h('input', { autocomplete: 'off', maxLength: 10 });
  const btn = h('button', { class: 'hp-btn hp-btn--danger', type: 'button', disabled: true }, '永久刪除帳號');
  const blocked = h('div', { role: 'status' });
  word.addEventListener('input', () => { btn.disabled = word.value.trim() !== WORD; });
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    blocked.replaceChildren();
    try {
      const plans = await ctx.store.deleteAccount();
      if (!plans.length) { toast('帳號已刪除，謝謝你來過'); ctx.go('/'); return; }
      blocked.replaceChildren(
        h('p', {}, '這些計畫還有片沒寄完或沒收到，完成後才能刪除帳號。還沒開始寄的可以先取消報名：'),
        h('ul', {}, plans.map((p) => h('li', {}, h('a', { href: `#/p/${p.id}` }, p.title)))),
      );
    } catch (e) { toast(e.message, 'error'); }
    btn.disabled = false;
  });
  return h('details', { class: 'hp-details hp-delete-account' },
    h('summary', {}, '刪除帳號'),
    h('div', { class: 'hp-card hp-form' },
      h('p', {}, '會刪掉你的登入帳號、Email、ID、收件資料、社群帳號和通知，不能復原。'),
      h('p', {}, '已完成的計畫會留給對方，你的名字改成「已離開的片友」。你傳過的照片和留言也會留著。'),
      h('p', {}, '你開的計畫會截止報名；沒有人參加的會整個刪掉。'),
      field('輸入「刪除」確認', word),
      btn,
      blocked,
    ));
}

const PUSH_TEXT = {
  demo: '展示模式不能開推播，站內通知照常會出現在「通知」頁。',
  'need-install': 'iPhone 要先把幻片「加到主畫面」，再從主畫面的圖示打開，才能開推播。',
  unsupported: '這個瀏覽器不支援推播。通知一樣會出現在「通知」頁。',
  denied: '通知被封鎖了。要到瀏覽器或手機的設定裡，允許幻片傳送通知。',
  off: '這台裝置還沒開推播。',
  on: '這台裝置已經開啟推播。',
};

/** 通知設定：這台裝置的推播開關＋每一類要不要推播（站內通知一律保留） */
function notifyForm(ctx, priv, unsaved) {
  const status = h('p', { class: 'hp-muted hp-push-status' }, '檢查中…');
  const pushBtn = h('button', { class: 'hp-btn', type: 'button', hidden: true });
  const refresh = async () => {
    const st = await pushState().catch(() => 'unsupported');
    status.textContent = PUSH_TEXT[st];
    pushBtn.hidden = !['off', 'on'].includes(st);
    pushBtn.textContent = st === 'on' ? '關閉這台裝置的推播' : '開啟這台裝置的推播';
    pushBtn.className = st === 'on' ? 'hp-btn' : 'hp-btn hp-btn--primary';
    pushBtn.dataset.state = st;
  };
  pushBtn.onclick = async () => {
    pushBtn.disabled = true;
    try {
      if (pushBtn.dataset.state === 'on') { await disablePush(); toast('已關閉推播'); } else { await enablePush(); toast('已開啟推播'); }
    } catch (e) { toast(e.message, 'error'); } finally { pushBtn.disabled = false; refresh(); }
  };
  refresh();

  const boxes = Object.entries(NOTIFY_TYPES).map(([k, label]) => {
    const cb = h('input', { type: 'checkbox', checked: wantsPush(priv, k) });
    return { k, cb, el: h('label', { class: 'hp-check' }, cb, label) };
  });
  const mails = MAIL_TYPES.map((k) => {
    const cb = h('input', { type: 'checkbox', checked: wantsMail(priv, k) });
    return { k, cb, el: h('label', { class: 'hp-check' }, cb, NOTIFY_TYPES[k]) };
  });
  const btn = h('button', { class: 'hp-btn hp-btn--primary', type: 'submit' }, '儲存通知設定');
  const form = h('form', {
    class: 'hp-card hp-form',
    onsubmit: async (e) => {
      e.preventDefault();
      btn.disabled = true;
      try {
        await ctx.store.savePrivate({
          notify: Object.fromEntries(boxes.map((b) => [b.k, b.cb.checked])),
          mail: Object.fromEntries(mails.map((b) => [b.k, b.cb.checked])),
        });
        unsaved.clean(form);
        toast('已儲存');
      } catch (e2) { toast(e2.message, 'error'); } finally { btn.disabled = false; }
    },
  },
    h('h2', {}, '通知'),
    h('p', { class: 'hp-muted' }, '所有通知都會出現在上方的「通知」頁，重要的事也會寄 Email。開啟推播後，手機或電腦也會直接跳出通知。'),
    status,
    pushBtn,
    // 每一類的開關很長，先收起來；預設全部都開
    h('details', { class: 'hp-details hp-notify-prefs' },
      h('summary', {}, '選擇哪些事要推播、寄 Email 給我'),
      h('fieldset', {}, h('legend', {}, '這些事發生時推播給我：'), boxes.map((b) => b.el)),
      h('fieldset', { class: 'hp-mail-prefs' },
        h('legend', {}, '這些事發生時也寄 Email 給我：'),
        h('p', { class: 'hp-muted' }, `寄到 ${ctx.user.email}，對方看不到你的 email。${ctx.store.isDemo ? '（展示模式不會真的寄信）' : ''}`),
        mails.map((b) => b.el)),
      btn),
  );
  return form;
}

/**
 * 個人資料頁有好幾個「儲存」：改了哪一區還沒按，就在那區的儲存按鈕上面提醒；
 * 要點連結離開時先問一下，關掉分頁時瀏覽器也會問。
 */
function unsavedTracker() {
  const dirty = new Map(); // form → 區塊名稱
  const names = new Map();
  const hintOf = (form) => form.querySelector(':scope .hp-unsaved');
  const mark = (form) => {
    dirty.set(form, names.get(form));
    hintOf(form)?.removeAttribute('hidden');
  };
  const api = {
    track(form, name) {
      names.set(form, name);
      const btn = [...form.querySelectorAll('button[type=submit]')].pop();
      btn?.before(h('p', { class: 'hp-unsaved', hidden: true, role: 'status' }, '還沒儲存，改完記得按下面的按鈕。'));
      form.addEventListener('input', () => mark(form));
      form.addEventListener('change', () => mark(form));
    },
    clean(form) { dirty.delete(form); hintOf(form)?.setAttribute('hidden', ''); },
    guard(main) {
      const onUnload = (e) => { if (dirty.size) { e.preventDefault(); e.returnValue = ''; } };
      const onClick = async (e) => {
        if (!main.isConnected) { off(); return; } // 已經換頁了
        const a = e.target.closest?.('a[href^="#/"]');
        if (!a || !dirty.size) return;
        e.preventDefault();
        e.stopPropagation();
        if (await askConfirm(`${[...dirty.values()].join('、')}還沒儲存，確定要離開嗎？`, '不存了，離開')) {
          dirty.clear();
          off();
          location.hash = a.getAttribute('href');
        }
      };
      const off = () => { document.removeEventListener('click', onClick, true); window.removeEventListener('beforeunload', onUnload); };
      document.addEventListener('click', onClick, true);
      window.addEventListener('beforeunload', onUnload);
      window.addEventListener('hashchange', () => { if (!main.isConnected || !dirty.size) off(); }, { once: true });
    },
  };
  return api;
}

/** 需要 ID 和地址才能做的事，先檢查；缺的話帶去個人資料頁 */
export async function requireSetup(ctx, nextPath) {
  if (!ctx.profile) { ctx.go(`/me?next=${encodeURIComponent(nextPath)}`); return null; }
  const priv = await ctx.store.getPrivate();
  if (!priv?.address?.line) { ctx.go(`/me?next=${encodeURIComponent(nextPath)}`); return null; }
  return priv;
}
