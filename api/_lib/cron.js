// 每天跑一次：找出今天要提醒的事，每個人合成一則通知（站內＋推播＋Email）。
import { computeReminders } from '../../src/logic/deadlines.js';
import { buildDigest } from '../../src/logic/notice.js';
import { deliverNotice } from './deliver.js';

const toMap = (snap) => Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));

/** deps: { db, push, now, today } */
export async function runReminders(deps) {
  const { db, today } = deps;
  const plans = await db.collection('plans').get();
  const byUser = new Map(); // uid → [{ item, ref }]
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
      const ref = db.doc(`plans/${p.id}/notified/${item.key}`);
      try { await ref.create({ at: Date.now() }); } catch { continue; }
      byUser.set(item.to, [...(byUser.get(item.to) || []), { item: { ...item, planId: p.id, planTitle: plan.title }, ref }]);
    }
  }

  const result = { users: byUser.size, notices: 0, pushed: 0, mailed: 0, failed: 0 };
  for (const [uid, list] of byUser) {
    try {
      const r = await deliverNotice(deps, uid, 'remind', buildDigest(list.map((x) => x.item)));
      result.notices += 1;
      result.pushed += r.push;
      result.mailed += r.mail;
    } catch {
      result.failed += 1;
      await Promise.all(list.map((x) => x.ref.delete().catch(() => {}))); // 明天再試
    }
  }
  return result;
}
