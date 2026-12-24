import { h } from '../ui.js';

const STEP_MS = 4000;

/**
 * 橫向輪播：一次看幾張（寬度由 CSS 決定），可以用手滑或按左右箭頭。
 * 放不下才會自動往前，走到底回到開頭。
 * 滑鼠移上去先停；自己滑過、按過箭頭或用鍵盤選到卡片後就不再自動動。系統設定「減少動態效果」的人也不會自動動。
 * 回傳 { track, arrows }，箭頭放哪裡由畫面決定。
 */
export function carousel(cards, label) {
  const track = h('div', { class: 'hp-carousel', role: 'group', 'aria-label': label }, cards);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let auto = !calm;
  let hover = false;
  let visible = false;

  const step = (dir) => {
    const width = cards[1] ? cards[1].offsetLeft - cards[0].offsetLeft : track.clientWidth;
    const max = track.scrollWidth - track.clientWidth;
    const at = track.scrollLeft;
    const left = dir > 0 ? (at >= max - 2 ? 0 : at + width) : (at <= 2 ? max : at - width);
    track.scrollTo({ left, behavior: calm ? 'auto' : 'smooth' });
  };
  const arrow = (dir, text, name) => h('button', {
    type: 'button', class: 'hp-carousel__arrow', 'aria-label': name, onclick: () => { auto = false; step(dir); },
  }, text);
  const arrows = h('div', { class: 'hp-carousel__arrows', hidden: true }, arrow(-1, '‹', '上一個'), arrow(1, '›', '下一個'));

  for (const ev of ['pointerdown', 'wheel', 'focusin']) track.addEventListener(ev, () => { auto = false; }, { passive: true });
  track.addEventListener('mouseenter', () => { hover = true; });
  track.addEventListener('mouseleave', () => { hover = false; });

  new ResizeObserver(() => { arrows.hidden = track.scrollWidth <= track.clientWidth + 2; }).observe(track);
  new IntersectionObserver(([x]) => { visible = x.isIntersecting; }).observe(track);
  const timer = setInterval(() => {
    if (!auto || !track.isConnected) { clearInterval(timer); return; }
    if (visible && !hover && !document.hidden && !arrows.hidden) step(1);
  }, STEP_MS);
  return { track, arrows };
}
