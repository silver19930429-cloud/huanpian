// 站長發公告給所有使用者（站內通知＋推播）。只有 admins/{uid} 裡的人可以發。
// deps: { db, push, now }
import { checkNews, newsNotice } from '../../src/logic/admin.js';
import { deliverNotice } from './deliver.js';
import { NotifyError } from './notify.js';

export async function isAdmin(db, uid) {
  return (await db.doc(`admins/${uid}`).get()).exists;
}

/** @returns { users, pushed, failed } */
export async function handleBroadcast(uid, body, deps) {
  if (!(await isAdmin(deps.db, uid))) throw new NotifyError('not-admin', 403);
  let news;
  try { news = checkNews(body); } catch (e) { throw new NotifyError(e.message); }
  const notice = newsNotice(news);
  // 有設定 ID 的人就是使用者
  const people = (await deps.db.collection('profiles').get()).docs.map((d) => d.id);
  const result = { users: people.length, pushed: 0, failed: 0 };
  // 一次送 10 人，一個人失敗不影響其他人
  for (let i = 0; i < people.length; i += 10) {
    await Promise.all(people.slice(i, i + 10).map(async (to) => {
      try {
        const r = await deliverNotice(deps, to, 'news', notice);
        result.pushed += r.push; // 先等完再加，不然同時送的人會互相蓋掉
      } catch { result.failed += 1; }
    }));
  }
  await deps.db.collection('announcements').add({ ...news, by: uid, at: deps.now(), ...result });
  return result;
}
