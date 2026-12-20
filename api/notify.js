// POST /api/notify：網站在報名、寄出、收到之後呼叫，由伺服器通知對方（站內通知＋手機推播）。
// 環境變數（Production 和 Preview 都要設）：FIREBASE_SERVICE_ACCOUNT、VAPID_PRIVATE_KEY；
// 要寄 Email 再加 RESEND_API_KEY（寄件人 MAIL_FROM，預設「幻片 <notify@huanpian.tw>」）
import { admin, sendPush, mailDeps } from './_lib/admin.js';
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
    const out = await handleNotify(decoded.uid, body, { db, push: sendPush, now: () => Date.now(), ...mailDeps(auth) });
    return res.status(200).json(out);
  } catch (err) {
    // 回傳簡短原因方便查（不含個資）
    return res.status(err.status || 500).json({ error: err.code || err.message || 'error' });
  }
}
