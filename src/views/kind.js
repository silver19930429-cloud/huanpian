import { h, field } from '../ui.js';
import { PLAN_KINDS, KIND_LABEL, planKind, kindsFor, planCategory, BACK_DAYS, MAX_BACK_DAYS } from '../logic/slots.js';

const KIND_DESC = { styles: '片友看圖選款', blind: '收到才揭曉', same: '雙方互寄同一款', write: '你寄空白片，片友寫好寄回', gift: '你寄給片友，不用回寄' };

/** 玩法標籤。卡片、信件的「指定款式」不用特別標 */
export function kindTag(plan) {
  const k = planKind(plan);
  if (k === 'styles' && planCategory(plan) !== 'postcard') return null;
  return h('span', { class: `hp-tag hp-tag--kind hp-tag--${k}` }, KIND_LABEL[k]);
}

/** 開新計畫的玩法：五顆大按鈕（其實是 radio） */
export function kindPicker(onchange, value = 'styles') {
  const inputs = PLAN_KINDS.map((k) => h('input', {
    type: 'radio', name: 'kind', value: k, checked: k === value, onchange: () => onchange(k),
  }));
  const opts = PLAN_KINDS.map((k, i) => h('label', { class: 'hp-kind' },
    inputs[i], h('strong', {}, KIND_LABEL[k]), h('span', {}, KIND_DESC[k])));
  return {
    el: h('fieldset', {}, h('legend', {}, '玩法'), h('div', { class: 'hp-kind-pick' }, opts)),
    value: () => inputs.find((i) => i.checked).value,
    set: (k) => { inputs.find((i) => i.value === k).checked = true; },
    /** 換類別時，收起這個類別沒有的玩法；選到的被收起來就改回指定款式 */
    setCategory: (category) => {
      const ok = kindsFor(category);
      opts.forEach((el, i) => { el.hidden = !ok.includes(PLAN_KINDS[i]); });
      if (!ok.includes(inputs.find((i) => i.checked).value)) inputs[0].checked = true;
    },
  };
}

export function promptInput(value = '') {
  return h('textarea', { rows: 3, maxLength: 300, placeholder: '例如：寫一段旅行回憶、推薦一首歌' }, value);
}

export function daysInput(value = BACK_DAYS, min = 1) {
  return h('input', { type: 'number', required: true, min, max: MAX_BACK_DAYS, value });
}

/** 代寫片多出來的兩欄 */
export function writeFields() {
  const prompt = promptInput();
  const days = daysInput();
  const daysField = field('片友收到後，幾天內要寄回', days, '從片友按「收到了」那天開始算。');
  const el = h('div', { class: 'hp-kind-extra' }, field('想請片友寫什麼', prompt, '片友報名前就看得到。'), daysField);
  return {
    el, prompt, days,
    show: (on) => { el.hidden = !on; days.disabled = !on; }, // 藏起來的欄位不要擋住送出
  };
}

/** 公開計畫頁：選了明信片後，再依玩法篩選 */
export function kindFilter(current, counts, onpick) {
  return h('div', { class: 'hp-kind-filter', role: 'group', 'aria-label': '依玩法篩選' },
    h('span', { class: 'hp-kind-filter__label' }, '玩法'),
    ['all', ...PLAN_KINDS].map((k) => h('button', {
      type: 'button', class: 'hp-kind-filter__btn', 'aria-pressed': String(k === current), onclick: () => onpick(k),
    }, k === 'all' ? '全部' : KIND_LABEL[k], h('span', { class: 'hp-kind-filter__n' }, String(counts[k] ?? 0)))));
}
