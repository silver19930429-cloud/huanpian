// 沒登入的人送意見回饋：由伺服器寫進資料庫並通知站長（權限規則不開放沒登入的人直接寫）。
// deps: { db (firebase-admin Firestore), push(sub, payload), now() }
import { checkFeedback, GUEST_FEEDBACK_DAILY, GUEST_NAME } from '../../src/logic/admin.js';
import { todayTaipei } from '../../src/logic/date.js';
import { NotifyError, tellAdmins } from './notify.js';

export async function handleGuestFeedback(body, deps) {
  if (typeof body?.text !== 'string') throw new NotifyError('bad-text');
  let text;
  try { text = checkFeedback(body.text); } catch { throw new NotifyError('bad-text'); }
  const page = typeof body.page === 'string' ? body.page.slice(0, 200) : '';

  // 每天則數（台灣日期）：同時很多人送也不會超過上限
  const counter = deps.db.doc(`guestFeedback/${todayTaipei(new Date(deps.now()))}`);
  await deps.db.runTransaction(async (tx) => {
    const n = (await tx.get(counter)).data()?.n || 0;
    if (n >= GUEST_FEEDBACK_DAILY) throw new NotifyError('too-many', 429);
    tx.set(counter, { n: n + 1 });
  });

  await deps.db.collection('feedback').add({ uid: null, text, page, at: deps.now() });
  // 已經存好了，通知失敗也算送出（站長頁看得到），免得對方重送
  try { await tellAdmins(deps, { who: GUEST_NAME, text }); } catch (err) { console.warn('feedback notice failed', err?.message); }
  return { ok: true };
}
