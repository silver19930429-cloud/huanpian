// 每天跑一次：找出今天要提醒的事，每個人合成一封信寄出。
import { computeReminders } from '../../src/logic/deadlines.js';
import { buildDigest, wantsMail } from '../../src/logic/mail.js';

const toMap = (snap) => Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));

async function emailOf(auth, uid) {
  try {
    const u = await auth.getUser(uid);
    return u.email && (u.emailVerified || u.providerData?.some((p) => p.providerId === 'google.com')) ? u.email : null;
  } catch { return null; }
}

/** deps: { db, auth, send, baseUrl, today } */
export async function runReminders(deps) {
  const { db, today } = deps;
  const plans = await db.collection('plans').get();
  const byUser = new Map(); // uid → [{ item, mark }]
  for (const p of plans.docs) {
    const plan = p.data();
    const [entries, cards, delays] = await Promise.all([
      db.collection(`plans/${p.id}/entries`).get(),
      db.collection(`plans/${p.id}/cards`).get(),
      db.collection(`plans/${p.id}/delays`).get(),
    ]);
    const items = computeReminders({
      planId: p.id, plan, entries: entries.docs.map((d) => d.data()), cards: toMap(cards), delays: toMap(delays), today,
    });
    for (const item of items) {
      // 同一件事只提醒一次
      const ref = db.doc(`plans/${p.id}/mails/${item.key}`);
      try { await ref.create({ at: Date.now() }); } catch { continue; }
      byUser.set(item.to, [...(byUser.get(item.to) || []), { item: { ...item, planId: p.id, planTitle: plan.title }, ref }]);
    }
  }

  const result = { users: byUser.size, sent: 0, skipped: 0, failed: 0 };
  for (const [uid, list] of byUser) {
    const priv = (await db.doc(`privates/${uid}`).get()).data();
    const email = wantsMail(priv, 'remind') ? await emailOf(deps.auth, uid) : null;
    if (!email) { result.skipped += 1; continue; }
    try {
      await deps.send({ to: email, ...buildDigest(list.map((x) => x.item), `${deps.baseUrl}/#/`) });
      result.sent += 1;
    } catch {
      result.failed += 1;
      await Promise.all(list.map((x) => x.ref.delete().catch(() => {}))); // 明天再試
    }
  }
  return result;
}
