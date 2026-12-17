// GET /api/cron：Vercel Cron 每天台灣時間早上 9 點呼叫（設定在 vercel.json）。
// 需要環境變數 CRON_SECRET（Vercel 會自動帶在 Authorization 標頭）。
import { admin, sendMail } from './_lib/admin.js';
import { runReminders } from './_lib/cron.js';
import { todayTaipei } from '../src/logic/date.js';

export default async function handler(req, res) {
  const secret = (process.env.CRON_SECRET || '').trim();
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ error: 'unauthorized' });
  try {
    const { db, auth } = admin();
    const baseUrl = (process.env.SITE_URL || '').trim() || `https://${req.headers['x-forwarded-host'] || req.headers.host}`;
    const out = await runReminders({ db, auth, send: sendMail, baseUrl, today: todayTaipei() });
    return res.status(200).json(out);
  } catch (err) {
    return res.status(err.status || 500).json({ error: err.message || 'error' });
  }
}
