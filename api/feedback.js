// POST /api/feedback：沒登入（或還沒驗證 email）的人送意見回饋。登入的人直接寫資料庫，不經過這裡。
import { admin, sendPush, mailDeps } from './_lib/admin.js';
import { handleGuestFeedback } from './_lib/feedback.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  try {
    const { db, auth } = admin();
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
    return res.status(200).json(await handleGuestFeedback(body, { db, push: sendPush, now: () => Date.now(), ...mailDeps(auth) }));
  } catch (err) {
    return res.status(err.status || 500).json({ error: err.code || err.message || 'error' });
  }
}
