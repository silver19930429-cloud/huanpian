// 分享連結 /p/計畫代號：給 LINE、FB、Threads 看計畫自己的名稱、說明、圖片，人點開就轉到網站裡的計畫頁。
import { fmtDate } from '../../src/logic/date.js';
import { planCategory, planKind, isGift, isBlind, CATEGORY_LABEL, KIND_LABEL } from '../../src/logic/slots.js';

const SITE_DESC = '寫信、卡片、明信片交換的開團、報名、寄出、回報，一個連結搞定。';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const okPlanId = (id) => typeof id === 'string' && /^[\w-]{1,60}$/.test(id);

/** 預覽的說明。不寫剩餘張數：社群會把預覽存起來，數字很快就不對了 */
export function shareDesc(plan) {
  const swap = isGift(plan) ? '贈送' : '交換';
  const kind = ['styles', 'gift'].includes(planKind(plan)) ? '' : `（${KIND_LABEL[planKind(plan)]}）`;
  return [
    `${CATEGORY_LABEL[planCategory(plan)]}${swap}${kind}`,
    `主揪 ${plan.hostHandle}`,
    plan.signupCloseDate ? `報名到 ${fmtDate(plan.signupCloseDate)}` : '額滿為止',
    `${fmtDate(plan.sendBy)} 前寄出`,
  ].join('・');
}

/** 分享頁的 HTML。plan 是 null（找不到或讀不到）時用網站自己的介紹，一樣會轉過去 */
export function shareHtml(id, plan, base) {
  const title = plan ? plan.title : '幻片｜明信片交換收寄回報';
  const desc = plan ? shareDesc(plan) : SITE_DESC;
  const image = plan ? `${base}/api/share-image?id=${id}` : `${base}/og.jpg`;
  const target = okPlanId(id) ? `#/p/${id}` : '#/';
  const og = [
    ['og:type', 'website'], ['og:site_name', '幻片'], ['og:locale', 'zh_TW'],
    ['og:title', title], ['og:description', desc], ['og:image', image],
    ['og:url', okPlanId(id) ? `${base}/p/${id}` : `${base}/`],
  ].map(([k, v]) => `<meta property="${k}" content="${esc(v)}" />`).join('\n');
  return `<!doctype html>
<html lang="zh-Hant-TW">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="theme-color" content="#f6f1e7" />
<title>${esc(plan ? `${title}｜幻片` : title)}</title>
<meta name="description" content="${esc(desc)}" />
${plan?.visibility === 'public' ? '' : '<meta name="robots" content="noindex" />\n'}${og}
<meta name="twitter:card" content="summary_large_image" />
<link rel="icon" href="/favicon-64.png" type="image/png" />
<script>location.replace('/' + location.search + '${target}');</script>
</head>
<body style="margin:0;background:#f1e6e2;color:#3b2f2c;font-family:sans-serif">
<p style="padding:2rem;text-align:center"><a href="/${target}" style="color:#2f5d50">${esc(plan ? `打開「${title}」` : '打開幻片')}</a></p>
</body>
</html>`;
}

/** 讀計畫；代號不對或找不到就是 null */
export async function readPlan(db, id) {
  if (!okPlanId(id)) return null;
  const s = await db.doc(`plans/${id}`).get();
  return s.exists ? s.data() : null;
}

/** 計畫第一款的圖（原圖優先，沒有才用小縮圖）→ { type, body }；盲片或沒有圖就是 null */
export async function readImage(db, id) {
  const plan = await readPlan(db, id);
  const code = plan?.styles?.[0]?.code;
  if (!code || isBlind(plan)) return null;
  for (const name of [code, `${code}-thumb`]) {
    const s = await db.doc(`plans/${id}/images/${name}`).get();
    const m = s.exists && /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/s.exec(s.data().dataUrl || '');
    if (m) return { type: m[1], body: Buffer.from(m[2], 'base64') };
  }
  return null;
}

/** 這個網站的網址：正式站固定用正式網域，預覽版和測試用目前的主機 */
export function baseUrl(req, site) {
  const host = req.headers.host || '';
  if (process.env.VERCEL_ENV === 'production' || !/^[\w.-]+(:\d+)?$/.test(host)) return site;
  return `${/^(127\.0\.0\.1|localhost)(:|$)/.test(host) ? 'http' : 'https'}://${host}`;
}
