import { h, toast } from '../ui.js';
import { PLATFORMS, MAX_SOCIALS, normalizeSocial, socialView } from '../logic/socials.js';

/** ID 旁邊的社群帳號小標籤；有網址的可以點 */
export function socialChips(socials) {
  if (!socials?.length) return null;
  return h('span', { class: 'hp-socials' }, socials.map((s) => {
    const v = socialView(s);
    return v.href
      ? h('a', { class: 'hp-social', href: v.href, target: '_blank', rel: 'noopener noreferrer nofollow' }, v.text)
      : h('span', { class: 'hp-social' }, v.text);
  }));
}

/** 個人資料頁：編輯社群帳號 */
export function socialsEditor(ctx) {
  const rows = h('div', { class: 'hp-social-rows' });
  const items = [];
  function addRow(s = { platform: 'ptt', handle: '' }) {
    if (items.length >= MAX_SOCIALS) return toast(`最多 ${MAX_SOCIALS} 個`, 'error');
    const sel = h('select', { 'aria-label': '平台' }, PLATFORMS.map((p) => h('option', { value: p.id, selected: p.id === s.platform }, p.label)));
    const input = h('input', { value: s.handle, maxLength: 80, 'aria-label': '帳號', placeholder: '帳號，或直接貼個人頁網址', autocapitalize: 'off' });
    const item = { sel, input };
    item.el = h('div', { class: 'hp-social-row' }, sel, input,
      h('button', { type: 'button', class: 'hp-linkbtn hp-linkbtn--danger', onclick: () => { items.splice(items.indexOf(item), 1); item.el.remove(); } }, '刪除'));
    items.push(item);
    rows.append(item.el);
  }
  (ctx.profile?.socials || []).forEach(addRow);

  const saveBtn = h('button', { type: 'submit', class: 'hp-btn hp-btn--primary', disabled: !ctx.profile }, '儲存社群帳號');
  return h('form', {
    class: 'hp-card hp-form',
    onsubmit: async (e) => {
      e.preventDefault();
      const out = [];
      for (const it of items) {
        if (!it.input.value.trim()) continue;
        const r = normalizeSocial(it.sel.value, it.input.value);
        if (r.error) { it.input.focus(); return toast(r.error, 'error'); }
        out.push({ platform: it.sel.value, handle: r.handle });
      }
      saveBtn.disabled = true;
      try {
        await ctx.store.saveSocials(out);
        await ctx.refreshProfile();
        toast('社群帳號已儲存');
        ctx.rerender();
      } catch (err) { toast(err.message, 'error'); saveBtn.disabled = false; }
    },
  },
    h('h2', {}, '社群帳號（選填）'),
    h('p', { class: 'hp-muted' }, '想讓大家認得你、找得到你，可以留下 PTT、IG、Threads 等帳號。這些會公開顯示在你的 ID 旁邊，不想公開就不要填。'),
    rows,
    h('button', { type: 'button', class: 'hp-btn', onclick: () => addRow() }, '＋ 新增社群帳號'),
    saveBtn,
  );
}
