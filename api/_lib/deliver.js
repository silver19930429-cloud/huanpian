// 把一則通知交給某人：一定寫進站內通知；對方有開推播（而且沒關掉這類）就再推到他的裝置；
// 有設定寄信（deps.mail）而且對方沒關掉這類 Email，就再寄一封信。
import { wantsPush, wantsMail, buildMail } from '../../src/logic/notice.js';

/**
 * deps: { db, push(sub, payload) → 'ok'|'gone', now(),
 *         mail?({ to, subject, html, text }), emailOf?(uid) → 已驗證的 email 或 null, site? }
 * notice: { title, body, url }
 * 回傳 { push: 推成功的裝置數, mail: 寄出的信數 }
 */
export async function deliverNotice(deps, uid, type, notice, extra = {}) {
  await deps.db.collection(`users/${uid}/notices`).add({
    type, title: notice.title, body: notice.body, url: notice.url, read: false, at: deps.now(), ...extra,
  });
  const priv = (await deps.db.doc(`privates/${uid}`).get()).data();
  let ok = 0;
  if (wantsPush(priv, type)) {
    const subs = await deps.db.collection(`users/${uid}/pushSubs`).get();
    for (const s of subs.docs) {
      try {
        const r = await deps.push(s.data(), { title: notice.title, body: notice.body, url: notice.url });
        if (r === 'gone') await s.ref.delete().catch(() => {});
        else ok += 1;
      } catch (err) {
        console.warn('push failed', err?.statusCode || err?.message); // 一台裝置失敗不影響其他
      }
    }
  }
  let mailed = 0;
  if (deps.mail && deps.emailOf && wantsMail(priv, type)) {
    try {
      const to = await deps.emailOf(uid);
      if (to) { await deps.mail({ to, ...buildMail(notice, deps.site || 'https://huanpian.tw') }); mailed = 1; }
    } catch (err) {
      console.warn('mail failed', err?.message); // 信寄不出去不影響站內通知與推播，也不重送（免得站內通知重複）
    }
  }
  return { push: ok, mail: mailed };
}
