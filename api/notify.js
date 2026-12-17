// POST /api/notify：網站在報名、寄出、收到之後呼叫，由伺服器寄 email 給對方。
// 環境變數（Production 和 Preview 都要設）：FIREBASE_SERVICE_ACCOUNT、RESEND_API_KEY、MAIL_FROM、可選 SITE_URL
import { admin, sendMail } from './_lib/admin.js';
import { handleNotify, NotifyError } from './_lib/notify.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  try {
    const token = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1];
    if (!token) throw new NotifyError('no-token', 401);
    const { db, auth } = admin();
    let decoded;
    try { decoded = await auth.verifyIdToken(token); } catch { throw new NotifyError('bad-token', 401); }
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
    const baseUrl = (process.env.SITE_URL || '').trim() || `https://${req.headers['x-forwarded-host'] || req.headers.host}`;
    const out = await handleNotify(decoded.uid, body, { db, auth, send: sendMail, baseUrl });
    return res.status(200).json(out);
  } catch (err) {
    // 回傳簡短原因方便查（不含個資）
    return res.status(err.status || 500).json({ error: err.code || err.message || 'error' });
  }
}
