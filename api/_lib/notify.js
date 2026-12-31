// 通知對方（站內通知＋推播）的主要邏輯。所有資料都從資料庫重新讀過，不相信前端送來的內容。
// deps: { db (firebase-admin Firestore), push(sub, payload), now() }
import { buildNotice } from '../../src/logic/notice.js';
import { stillSending } from '../../src/logic/deadlines.js';
import { feedbackNotice } from '../../src/logic/admin.js';
import { deliverNotice } from './deliver.js';

export class NotifyError extends Error {
  constructor(code, status = 400) { super(code); this.code = code; this.status = status; }
}

const ID = /^[\w-]{1,64}$/;

/**
 * 這幾張片「這一次」回報的時間（卡片文件的建立時間，由資料庫記錄）。
 * 撤回寄出、移除報名會刪掉卡片，之後同一個編號再回報就是新的一次，要再通知；同一次回報重送則不會重複。
 */
const reportStamp = (cards) => Math.max(...cards.map((c) => c.createdMs));

/** 同一件事只通知一次：在 plans/{id}/notified/{key} 記錄（只有伺服器能寫） */
async function once(db, planId, key) {
  const ref = db.doc(`plans/${planId}/notified/${key}`);
  try { await ref.create({ at: Date.now() }); return ref; } catch { return null; }
}

async function deliver(deps, { planId, plan, to, type, key, data }) {
  const mark = await once(deps.db, planId, key);
  if (!mark) return 'duplicate';
  try {
    await deliverNotice(deps, to, type, buildNotice(type, { plan, planId, ...data }), { planId });
  } catch (err) {
    await mark.delete().catch(() => {}); // 沒送成功就讓下次可以重送
    throw err;
  }
  return 'sent';
}

/** 逐一通知每位片友：一個人失敗，其他人照送；重按時只補沒送到的 */
async function deliverAll(entries, send) {
  const results = [];
  let failed = null;
  for (const e of entries) {
    try { results.push(await send(e)); } catch (err) { failed = err; }
  }
  if (failed) throw failed;
  return { results };
}

/**
 * @param uid 已驗證過的呼叫者
 * @param body { type, planId, cards? }
 * @returns { results: string[] }
 */
export async function handleNotify(uid, body, deps) {
  const { type, planId } = body || {};
  if (type === 'feedback') return notifyFeedback(uid, body, deps);
  if (!['signup', 'sent', 'received', 'sendby', 'deleted'].includes(type)) throw new NotifyError('bad-type');
  if (typeof planId !== 'string' || !ID.test(planId)) throw new NotifyError('bad-plan');
  const planSnap = await deps.db.doc(`plans/${planId}`).get();
  if (!planSnap.exists) throw new NotifyError('no-plan', 404);
  const plan = planSnap.data();
  const handleOf = async (u) => (await deps.db.doc(`profiles/${u}`).get()).data()?.handle || '片友';
  const who = await handleOf(uid);

  if (type === 'signup') {
    const entry = (await deps.db.doc(`plans/${planId}/entries/${uid}`).get()).data();
    if (!entry) throw new NotifyError('no-entry', 403);
    const r = await deliver(deps, {
      planId, plan, to: plan.hostUid, type,
      key: `signup-${uid}-${entry.createdAt?.toMillis?.() ?? entry.createdAt ?? 0}`,
      data: { who, slots: entry.picks },
    });
    return { results: [r] };
  }

  // 主揪改了寄出期限：通知還有片沒寄完的片友。用計畫的更新時間當記號，改回舊日期也會再通知
  if (type === 'sendby') {
    if (plan.hostUid !== uid) throw new NotifyError('not-yours', 403);
    const [entries, cardDocs] = await Promise.all(['entries', 'cards'].map((n) => deps.db.collection(`plans/${planId}/${n}`).get()));
    const cards = Object.fromEntries(cardDocs.docs.map((d) => [d.id, d.data()]));
    const stamp = planSnap.updateTime.toMillis();
    return deliverAll(entries.docs.filter((e) => stillSending(e.data(), cards, plan)), (e) => deliver(deps, {
      planId, plan, to: e.id, type, key: `sendby-${stamp}-${e.id}`, data: { who, slots: e.data().picks },
    }));
  }

  // 主揪要刪除計畫：刪之前通知每一位報名的片友（刪掉後就查不到名單了）
  if (type === 'deleted') {
    if (plan.hostUid !== uid) throw new NotifyError('not-yours', 403);
    if (!plan.closed) throw new NotifyError('not-closed', 409); // 網站會先截止報名，才不會漏掉剛報名的人
    const entries = await deps.db.collection(`plans/${planId}/entries`).get();
    return deliverAll(entries.docs, (e) => deliver(deps, {
      planId, plan, to: e.id, type, key: `deleted-${e.id}`, data: { who, slots: e.data().picks },
    }));
  }

  const ids = type === 'sent' ? body.cards : [body.card];
  if (!Array.isArray(ids) || !ids.length || ids.length > 50 || !ids.every((c) => typeof c === 'string' && ID.test(c))) throw new NotifyError('bad-cards');
  const cards = [];
  for (const cid of ids) {
    const snap = await deps.db.doc(`plans/${planId}/cards/${cid}`).get();
    if (!snap.exists) throw new NotifyError('no-card', 404);
    cards.push({ ...snap.data(), cid, createdMs: snap.createTime.toMillis(), updatedMs: snap.updateTime.toMillis() });
  }

  if (type === 'sent') {
    if (cards.some((c) => c.from !== uid || !['sent', 'received'].includes(c.status))) throw new NotifyError('not-yours', 403);
    // 同一位收件人的片合成一封
    const byTo = new Map();
    for (const c of cards) byTo.set(c.to, [...(byTo.get(c.to) || []), c]);
    const results = [];
    for (const [to, list] of byTo) {
      results.push(await deliver(deps, {
        planId, plan, to, type,
        key: `sent-${reportStamp(list)}-${list.map((c) => c.cid).sort().join('_')}`.slice(0, 1400),
        data: { who, slots: list.map((c) => c.slot), date: list[0].sentAt, cards: list.map((c) => c.cid) },
      }));
    }
    return { results };
  }

  // received：代號加上更新時間，撤回後再回報一次也會通知（回報收到後內容不能再改，所以同一次回報不會重複）
  const c = cards[0];
  if (c.to !== uid || c.status !== 'received') throw new NotifyError('not-yours', 403);
  const r = await deliver(deps, {
    planId, plan, to: c.from, type, key: `received-${reportStamp([c])}-${c.updatedMs}-${c.cid}`,
    data: { who, slots: [c.slot], date: c.receivedAt, message: c.message },
  });
  return { results: [r] };
}

/** 有人送了意見回饋：通知所有站長（admins/{uid}）。同一則只通知一次。 */
async function notifyFeedback(uid, body, deps) {
  const id = body.feedback;
  if (typeof id !== 'string' || !ID.test(id)) throw new NotifyError('bad-feedback');
  const ref = deps.db.doc(`feedback/${id}`);
  const fb = (await ref.get()).data();
  if (!fb) throw new NotifyError('no-feedback', 404);
  if (fb.uid !== uid) throw new NotifyError('not-yours', 403);
  const mark = deps.db.doc(`feedbackNotified/${id}`);
  try { await mark.create({ at: deps.now() }); } catch { return { results: ['duplicate'] }; }
  const who = (await deps.db.doc(`profiles/${uid}`).get()).data()?.handle || '片友';
  try {
    return { results: await tellAdmins(deps, { who, text: fb.text }) };
  } catch (err) {
    await mark.delete().catch(() => {});
    throw err;
  }
}

/** 把一則意見回饋通知所有站長 */
export async function tellAdmins(deps, { who, text }) {
  const admins = await deps.db.collection('admins').get();
  const results = [];
  for (const a of admins.docs) {
    await deliverNotice(deps, a.id, 'feedback', feedbackNotice({ who, text }));
    results.push('sent');
  }
  return results;
}
