// 下拉重新整理：從主畫面打開的幻片（PWA）沒有瀏覽器的下拉重新整理，這裡自己做。
// 一般瀏覽器本來就有，所以只在「從主畫面打開」時啟用，免得出現兩個。
import { h } from './ui.js';
import { a2hInstalled } from './a2h.js';
import { pullDistance, pullState } from './logic/pull.js';

const LABEL = { pull: '往下拉重新整理', ready: '放開重新整理', loading: '重新整理中…' };

export function startPullToRefresh({ force = false } = {}) {
  if (!force && !a2hInstalled()) return;
  const text = h('span', { class: 'hp-ptr__text' });
  const el = h('div', { class: 'hp-ptr', 'aria-hidden': 'true' }, h('span', { class: 'hp-ptr__dot' }), text);
  document.body.append(el);

  let startY = null;
  let dist = 0;
  let busy = false;

  const show = (d, state) => {
    el.style.setProperty('--hp-ptr-y', `${d}px`);
    el.dataset.state = state;
    text.textContent = LABEL[state] || '';
  };

  // 有視窗開著、或手指在輸入框／可捲動的小區塊上，就不要啟動
  const blocked = (t) => document.querySelector('dialog[open]')
    || t?.closest?.('input, textarea, select, [contenteditable]');

  window.addEventListener('touchstart', (e) => {
    if (busy || e.touches.length !== 1 || window.scrollY > 0 || blocked(e.target)) { startY = null; return; }
    startY = e.touches[0].clientY;
    dist = 0;
  }, { passive: true });

  window.addEventListener('touchmove', (e) => {
    if (startY == null) return;
    const dy = e.touches[0].clientY - startY;
    if (window.scrollY > 0 || dy <= 0) { if (dist) show(0, 'idle'); dist = 0; return; }
    dist = pullDistance(dy);
    if (e.cancelable) e.preventDefault(); // 拉的時候畫面不要跟著彈
    show(dist, pullState(dist));
  }, { passive: false });

  const end = () => {
    if (startY == null) return;
    startY = null;
    if (pullState(dist) === 'ready') {
      busy = true;
      show(70, 'loading');
      setTimeout(() => location.reload(), 150); // 讓「重新整理中…」先出現一下
    } else show(0, 'idle');
    dist = 0;
  };
  window.addEventListener('touchend', end);
  window.addEventListener('touchcancel', end);
}
