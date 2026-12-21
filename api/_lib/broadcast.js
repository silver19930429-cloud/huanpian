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
  if (body?.action === 'edit') return editBroadcast(uid, body.id, news, deps);
  const notice = newsNotice(news);
  // 有設定 ID 的人就是使用者
  const people = (await deps.db.collection('profiles').get()).docs.map((d) => d.id);
  const result = { users: people.length, pushed: 0, failed: 0 };
  // 先建公告，每則通知記住是哪一則公告（之後修改才找得到）
  const ann = await deps.db.collection('announcements').add({ ...news, by: uid, at: deps.now(), users: people.length, pushed: 0, failed: 0 });
  // 一次送 10 人，一個人失敗不影響其他人
  for (let i = 0; i < people.length; i += 10) {
    await Promise.all(people.slice(i, i + 10).map(async (to) => {
      try {
        const r = await deliverNotice(deps, to, 'news', notice, { news: ann.id });
        result.pushed += r.push; // 先等完再加，不然同時送的人會互相蓋掉
      } catch { result.failed += 1; }
    }));
  }
  await ann.update(result);
  return result;
}

/**
 * 修改發過的公告：改公告紀錄，也改每個人「通知」頁裡的那一則（不會再推播、寄信一次）。
 * 舊的通知沒有記公告 id，就用原本的標題和內容找。回傳 { updated: 改到幾則通知 }
 */
async function editBroadcast(uid, id, news, deps) {
  if (typeof id !== 'string' || !/^[\w-]{1,60}$/.test(id)) throw new NotifyError('bad-id');
  const ref = deps.db.doc(`announcements/${id}`);
  const snap = await ref.get();
  if (!snap.exists) throw new NotifyError('not-found', 404);
  const old = snap.data();
  const oldNotice = newsNotice(old);
  const notice = newsNotice(news);
  const people = (await deps.db.collection('profiles').get()).docs.map((d) => d.id);
  let updated = 0;
  for (let i = 0; i < people.length; i += 10) {
    await Promise.all(people.slice(i, i + 10).map(async (to) => {
      const list = (await deps.db.collection(`users/${to}/notices`).get()).docs;
      for (const d of list) {
        const n = d.data();
        const mine = n.news === id || (!n.news && n.type === 'news' && n.title === oldNotice.title && n.body === oldNotice.body);
        if (!mine) continue;
        await d.ref.update({ title: notice.title, body: notice.body });
        updated += 1;
      }
    }));
  }
  await ref.update({ title: news.title, body: news.body, editedAt: deps.now(), editedBy: uid });
  return { updated };
}
