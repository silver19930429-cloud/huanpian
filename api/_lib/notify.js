// 寄 email 通知的主要邏輯。所有資料都從資料庫重新讀過，不相信前端送來的內容。
// deps: { db (firebase-admin Firestore), auth (firebase-admin Auth), send({to,subject,html,text,attachments}), baseUrl }
import { buildMail, wantsMail, NOTIFY_TYPES } from '../../src/logic/mail.js';

export class NotifyError extends Error {
  constructor(code, status = 400) { super(code); this.code = code; this.status = status; }
}

const ID = /^[\w-]{1,64}$/;

async function emailOf(auth, uid) {
  try {
    const u = await auth.getUser(uid);
    return u.email && (u.emailVerified || u.providerData?.some((p) => p.providerId === 'google.com')) ? u.email : null;
  } catch { return null; }
}

/** 同一件事只寄一次：在 plans/{id}/mails/{key} 記錄（只有伺服器能寫） */
async function once(db, planId, key) {
  const ref = db.doc(`plans/${planId}/mails/${key}`);
  try { await ref.create({ at: Date.now() }); return ref; } catch { return null; }
}

async function deliver(deps, { planId, plan, to, type, key, data, attachments }) {
  const mark = await once(deps.db, planId, key);
  if (!mark) return 'duplicate';
  const priv = (await deps.db.doc(`privates/${to}`).get()).data();
  if (!wantsMail(priv, type)) return 'opted-out';
  const email = await emailOf(deps.auth, to);
  if (!email) return 'no-email';
  const mail = buildMail(type, { plan, ...data }, `${deps.baseUrl}/#/p/${planId}`);
  try {
    await deps.send({ to: email, ...mail, attachments });
  } catch (err) {
    await mark.delete().catch(() => {}); // 沒寄成功就讓下次可以重寄
    throw err;
  }
  return 'sent';
}

/**
 * @param uid 已驗證過的呼叫者
 * @param body { type, planId, cards? }
 * @returns { results: string[] }
 */
export async function handleNotify(uid, body, deps) {
  const { type, planId } = body || {};
  if (!NOTIFY_TYPES[type]) throw new NotifyError('bad-type');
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

  const ids = type === 'sent' ? body.cards : [body.card];
  if (!Array.isArray(ids) || !ids.length || ids.length > 50 || !ids.every((c) => typeof c === 'string' && ID.test(c))) throw new NotifyError('bad-cards');
  const cards = [];
  for (const cid of ids) {
    const c = (await deps.db.doc(`plans/${planId}/cards/${cid}`).get()).data();
    if (!c) throw new NotifyError('no-card', 404);
    cards.push({ cid, ...c });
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
        key: `sent-${list.map((c) => c.cid).sort().join('_')}`.slice(0, 1400),
        data: { who, slots: list.map((c) => c.slot), date: list[0].sentAt },
      }));
    }
    return { results };
  }

  // received
  const c = cards[0];
  if (c.to !== uid || c.status !== 'received') throw new NotifyError('not-yours', 403);
  let attachments;
  if (c.receivedPhotoId) {
    const ph = (await deps.db.doc(`plans/${planId}/photos/${c.receivedPhotoId}`).get()).data();
    const m = /^data:image\/jpeg;base64,(.+)$/.exec(ph?.dataUrl || '');
    if (m) attachments = [{ filename: `${c.slot}.jpg`, content: m[1] }];
  }
  const r = await deliver(deps, {
    planId, plan, to: c.from, type, key: `received-${c.cid}`,
    data: { who, slots: [c.slot], date: c.receivedAt, message: c.message }, attachments,
  });
  return { results: [r] };
}
