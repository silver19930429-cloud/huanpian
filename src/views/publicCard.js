import { h, fmtDate } from '../ui.js';
import { isBlind, planCategory, CATEGORY_NOUN } from '../logic/slots.js';
import { categoryTag } from './category.js';
import { kindTag } from './kind.js';
import { blindPostcard } from './blind.js';

const noun = (p) => h('span', { class: 'hp-plan-card__noimg' }, CATEGORY_NOUN[planCategory(p)]);

/** 縮圖還沒到：先寫「明信片／卡片／信件」，不要只有空白色塊 */
export const thumbWait = (p) => h('span', { class: 'hp-plan-card__wait' }, noun(p));

/** 縮圖：有圖放圖，盲片放預設圖，都沒有就寫類別 */
export const thumbPic = (p, url) => (url
  ? h('img', { src: url, alt: '', decoding: 'async' })
  : isBlind(p) ? blindPostcard() : noun(p));

/** 還能報名的公開計畫卡（公開計畫頁用）：左邊縮圖，右邊名稱與資訊 */
export const publicCard = (p, thumb, uid) => h('a', { class: `hp-plan-card hp-plan-card--thumb${uid && p.hostUid === uid ? ' hp-plan-card--host' : ''}`, href: `#/p/${p.id}` },
  h('div', { class: 'hp-plan-card__thumb' }, thumb),
  h('div', { class: 'hp-plan-card__body' },
    h('span', { class: 'hp-plan-card__tags' }, categoryTag(p), kindTag(p), uid && p.hostUid === uid ? h('span', { class: 'hp-tag' }, '你開的') : null),
    h('strong', {}, p.title),
    h('span', { class: 'hp-muted' }, `主揪 ${p.hostHandle} · 還剩 ${p.remaining} 張`),
    h('span', { class: 'hp-muted' },
      p.signupCloseDate ? `報名到 ${fmtDate(p.signupCloseDate)}` : '額滿為止', ` · ${fmtDate(p.sendBy)} 前寄出`)),
);

/** 首頁輪播用的直式卡（像購物網站的商品卡）：上面大圖，下面名稱、剩餘張數 */
export const productCard = (p, thumb) => h('a', { class: 'hp-product', href: `#/p/${p.id}` },
  h('div', { class: 'hp-plan-card__thumb hp-product__pic' }, thumb),
  h('span', { class: 'hp-plan-card__tags' }, categoryTag(p), kindTag(p)),
  h('strong', {}, p.title),
  h('span', { class: 'hp-product__left' }, `還剩 ${p.remaining} 張`),
  h('span', { class: 'hp-muted' }, `${fmtDate(p.sendBy)} 前寄出`),
);
