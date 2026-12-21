// 有新版本時提醒更新：手機把幻片放在背景（或從主畫面打開）不會重新載入，會一直用舊版畫面。
// 每次打包會產生 version.json（vite.config.js），這裡定時比對，不一樣就在畫面下方跳提示，按「更新」才重新整理
// （不自動重新整理，免得正在填的表單不見）。
import { h } from './ui.js';

/* global __HP_BUILD__ */
const CURRENT = typeof __HP_BUILD__ === 'string' ? __HP_BUILD__ : 'dev';
const EVERY_MS = 15 * 60 * 1000;
let shown = false;

/** 線上的版本代號；拿不到（開發模式、沒網路）就回傳 null */
async function latestBuild() {
  try {
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return null;
    const j = await r.json();
    return typeof j.build === 'string' ? j.build : null;
  } catch { return null; }
}

export async function checkForUpdate() {
  if (shown) return;
  const latest = await latestBuild();
  if (!latest || latest === CURRENT) return;
  shown = true;
  // 按「暫時不用」就收起來，這次打開期間不再跳；下次打開幻片還是舊版才會再提示
  const bar = h('div', { class: 'hp-update', role: 'status' },
    h('span', {}, '有新版本'),
    h('button', { type: 'button', class: 'hp-btn hp-btn--primary hp-btn--small', onclick: () => location.reload() }, '更新'),
    h('button', { type: 'button', class: 'hp-btn hp-btn--small', onclick: () => bar.remove() }, '暫時不用'));
  document.body.append(bar);
}

/** 打開時、回到畫面時、之後每 15 分鐘檢查一次 */
export function startUpdateCheck() {
  checkForUpdate();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkForUpdate(); });
  setInterval(checkForUpdate, EVERY_MS);
}
