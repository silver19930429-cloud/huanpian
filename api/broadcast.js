// POST /api/broadcast：站長發公告給所有使用者。body: { title, body }
// 環境變數同 /api/notify：FIREBASE_SERVICE_ACCOUNT、VAPID_PRIVATE_KEY
import { admin, sendPush } from './_lib/admin.js';
import { NotifyError } from './_lib/notify.js';
import { handleBroadcast } from './_lib/broadcast.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  try {
    const token = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1];
    if (!token) throw new NotifyError('no-token', 401);
    const { db, auth } = admin();
    let decoded;
    try { decoded = await auth.verifyIdToken(token); } catch { throw new NotifyError('bad-token', 401); }
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
    const out = await handleBroadcast(decoded.uid, body, { db, push: sendPush, now: () => Date.now() });
    return res.status(200).json(out);
  } catch (err) {
    return res.status(err.status || 500).json({ error: err.code || err.message || 'error' });
  }
}
