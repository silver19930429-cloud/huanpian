// POST /api/delete-account：本人刪除自己的帳號。回傳 { ok: true }，或 { ok: false, plans } 表示還有交換沒完成。
import { admin } from './_lib/admin.js';
import { handleDeleteAccount } from './_lib/deleteAccount.js';
import { NotifyError } from './_lib/notify.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  try {
    const token = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1];
    if (!token) throw new NotifyError('no-token', 401);
    const { db, auth } = admin();
    let decoded;
    try { decoded = await auth.verifyIdToken(token); } catch { throw new NotifyError('bad-token', 401); }
    const deleteUser = (uid) => auth.deleteUser(uid).catch((err) => { if (err.code !== 'auth/user-not-found') throw err; });
    return res.status(200).json(await handleDeleteAccount(decoded.uid, { db, deleteUser }));
  } catch (err) {
    return res.status(err.status || 500).json({ error: err.code || err.message || 'error' });
  }
}
