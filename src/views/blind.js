import { h } from '../ui.js';

/** 盲片交換的預設明信片圖：信封色底＋封蠟「？」，不用主揪上傳 */
export function blindPostcard(extraClass = '') {
  return h('div', { class: `hp-blind ${extraClass}`.trim(), role: 'img', 'aria-label': '盲片（收到才揭曉）' },
    h('span', { class: 'hp-seal hp-blind__seal', 'aria-hidden': 'true' }, '?'),
    h('span', { class: 'hp-blind__label', 'aria-hidden': 'true' }, '盲片'));
}
