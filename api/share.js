// GET /p/計畫代號（vercel.json 轉過來）：分享連結的預覽頁，見 _lib/share.js
import { admin, siteUrl } from './_lib/admin.js';
import { readPlan, shareHtml, baseUrl } from './_lib/share.js';

export default async function handler(req, res) {
  const id = String(req.query?.id || '');
  let plan = null;
  let cache = 'public, max-age=0, s-maxage=300, stale-while-revalidate=86400';
  try {
    plan = await readPlan(admin().db, id);
    if (!plan) cache = 'no-store';
  } catch (err) { // 讀不到也要能轉到計畫頁
    console.error('share', err.message);
    cache = 'no-store';
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', cache);
  res.end(shareHtml(id, plan, baseUrl(req, siteUrl())));
}
