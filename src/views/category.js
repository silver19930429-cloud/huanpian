import { h } from '../ui.js';
import { CATEGORIES, CATEGORY_LABEL, planCategory } from '../logic/slots.js';

/** 類別標籤：明信片（珊瑚）、卡片（綠）、信件（金色郵票框），字一律用 ink */
export function categoryTag(plan) {
  const c = planCategory(plan);
  return h('span', { class: `hp-cat hp-cat--${c}` }, CATEGORY_LABEL[c]);
}

/** 開新計畫的類別選擇：三個色塊按鈕（其實是 radio） */
export function categoryPicker(onchange, value = 'postcard') {
  const inputs = CATEGORIES.map((c) => h('input', {
    type: 'radio', name: 'category', value: c, checked: c === value, onchange: () => onchange?.(c),
  }));
  const el = h('fieldset', { class: 'hp-cat-pick' },
    h('legend', {}, '交換類別'),
    h('div', { class: 'hp-cat-pick__row' },
      CATEGORIES.map((c, i) => h('label', { class: `hp-cat-pick__opt hp-cat--${c}` }, inputs[i], h('span', {}, CATEGORY_LABEL[c])))));
  return { el, value: () => inputs.find((i) => i.checked)?.value || 'postcard' };
}

/** 公開計畫頁上方的篩選：全部／明信片／卡片／信件交換 */
export function categoryFilter(current, counts, onpick) {
  const opts = [['all', '全部'], ...CATEGORIES.map((c) => [c, CATEGORY_LABEL[c]])];
  return h('div', { class: 'hp-cat-filter', role: 'group', 'aria-label': '依類別篩選' },
    opts.map(([c, label]) => h('button', {
      type: 'button',
      class: `hp-cat-filter__btn ${c === 'all' ? 'hp-cat-filter__btn--all' : `hp-cat--${c}`}`,
      'aria-pressed': String(c === current),
      onclick: () => onpick(c),
    }, label, h('span', { class: 'hp-cat-filter__n' }, String(counts[c] ?? 0)))));
}
