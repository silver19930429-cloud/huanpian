// 把一則通知交給某人：一定寫進站內通知；對方有開推播（而且沒關掉這類）就再推到他的裝置。
import { wantsPush } from '../../src/logic/notice.js';

/**
 * deps: { db, push(sub, payload) → 'ok'|'gone', now() }
 * notice: { title, body, url }
 * 回傳 { push: 推成功的裝置數 }
 */
export async function deliverNotice(deps, uid, type, notice, extra = {}) {
  await deps.db.collection(`users/${uid}/notices`).add({
    type, title: notice.title, body: notice.body, url: notice.url, read: false, at: deps.now(), ...extra,
  });
  const priv = (await deps.db.doc(`privates/${uid}`).get()).data();
  if (!wantsPush(priv, type)) return { push: 0 };
  const subs = await deps.db.collection(`users/${uid}/pushSubs`).get();
  let ok = 0;
  for (const s of subs.docs) {
    try {
      const r = await deps.push(s.data(), { title: notice.title, body: notice.body, url: notice.url });
      if (r === 'gone') await s.ref.delete().catch(() => {});
      else ok += 1;
    } catch (err) {
      console.warn('push failed', err?.statusCode || err?.message); // 一台裝置失敗不影響其他
    }
  }
  return { push: ok };
}
