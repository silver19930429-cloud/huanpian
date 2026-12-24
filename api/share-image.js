// GET /api/share-image?id=計畫代號：分享預覽用的圖（計畫第一款）；盲片或沒有圖就用網站的預設圖
import { admin } from './_lib/admin.js';
import { readImage } from './_lib/share.js';

export default async function handler(req, res) {
  let img = null;
  try { img = await readImage(admin().db, String(req.query?.id || '')); } catch (err) { console.error('share-image', err.message); }
  if (!img) {
    res.statusCode = 302;
    res.setHeader('Location', '/og.jpg');
    res.setHeader('Cache-Control', 'no-store');
    return res.end();
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', img.type);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400');
  res.end(img.body);
}
