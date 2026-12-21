// 更新紀錄：大家都能看（沒登入也可以），只是一頁文字，不會發通知。內容在 logic/changelog.js。
import { h } from '../ui.js';
import { CHANGELOG } from '../logic/changelog.js';

const fmtDay = (d) => d.replaceAll('-', '.');

export function renderChangelog(main) {
  main.append(h('span', { class: 'hp-eyebrow' }, '· Updates ·'), h('h1', {}, '更新紀錄'));
  main.append(h('p', { class: 'hp-muted' }, '幻片最近改了哪些地方，新的在最上面。'));
  if (!CHANGELOG.length) {
    main.append(h('div', { class: 'hp-card' }, h('p', { class: 'hp-empty' }, '還沒有更新紀錄。')));
    return;
  }
  main.append(h('ol', { class: 'hp-changelog' }, CHANGELOG.map((v) =>
    h('li', { class: 'hp-card hp-changelog__day' },
      h('time', { class: 'hp-changelog__date', datetime: v.date }, fmtDay(v.date)),
      h('h2', {}, v.title),
      h('ul', { class: 'hp-changelog__items' }, v.items.map((t) => h('li', {}, t))),
    ))));
}
