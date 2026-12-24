// 刪除帳號：由伺服器做，因為已完成的計畫要把名字改成匿名，權限規則不讓使用者改報名紀錄。
// 還有片沒寄完或沒收到就不能刪，回傳是哪些計畫。登入帳號最後才刪：中途失敗的話，本人還能再按一次。
// deps: { db (firebase-admin Firestore), deleteUser(uid) }
import { ANON_HANDLE, exchangeOpen } from '../../src/logic/slots.js';
import { NotifyError } from './notify.js';

/** 把文字裡的 ID 換成匿名；只換完整的 ID，不會動到比較長的 ID 裡的一段 */
export function hideHandle(text, handle) {
  return String(text ?? '').replace(new RegExp(`(?<![A-Za-z0-9_])${handle}(?![A-Za-z0-9_])`, 'g'), ANON_HANDLE);
}

async function readPlan(db, ref) {
  const snap = await ref.get();
  if (!snap.exists) return null;
  const [entries, cards] = await Promise.all(['entries', 'cards'].map((n) => db.collection(`plans/${ref.id}/${n}`).get()));
  return {
    id: ref.id, ref, plan: snap.data(),
    entries: entries.docs.map((d) => d.data()),
    cards: Object.fromEntries(cards.docs.map((d) => [d.id, d.data()])),
  };
}

/** @returns {{ ok: true } | { ok: false, plans: {id, title}[] }} */
export async function handleDeleteAccount(uid, deps) {
  const { db } = deps;
  if ((await db.doc(`admins/${uid}`).get()).exists) throw new NotifyError('is-admin', 403); // 站長刪掉就沒人管網站了

  const [hosted, joined] = await Promise.all([
    db.collection('plans').where('hostUid', '==', uid).get(),
    db.collection(`users/${uid}/joined`).get(),
  ]);
  const read = async () => (await Promise.all([
    ...hosted.docs.map((d) => d.ref), ...joined.docs.map((d) => db.doc(`plans/${d.id}`)),
  ].map((ref) => readPlan(db, ref)))).filter((p) => p && (p.plan.hostUid === uid || p.entries.some((e) => e.uid === uid)));
  const blocked = (list) => list.filter((p) => exchangeOpen(p.plan, p.entries, p.cards, uid)).map((p) => ({ id: p.id, title: p.plan.title }));

  let list = await read();
  let stop = blocked(list);
  if (stop.length) return { ok: false, plans: stop };
  // 先截止自己開的計畫，再看一次：剛好有人在這時候報名的話就不能刪，把報名打開回來
  const closing = list.filter((p) => p.plan.hostUid === uid && !p.plan.closed);
  for (const p of closing) await p.ref.update({ closed: true });
  if (closing.length) {
    list = await read();
    stop = blocked(list);
    if (stop.length) {
      for (const p of closing) await p.ref.update({ closed: false });
      return { ok: false, plans: stop };
    }
  }

  const handle = (await db.doc(`profiles/${uid}`).get()).data()?.handle;
  const peers = new Set();
  for (const p of list) {
    if (p.plan.hostUid === uid) {
      if (!p.entries.length) { await db.recursiveDelete(p.ref); continue; } // 沒有人參加，整個刪掉
      p.entries.forEach((e) => peers.add(e.uid));
      await p.ref.update({ hostHandle: ANON_HANDLE });
    } else {
      peers.add(p.plan.hostUid);
      await db.doc(`plans/${p.id}/entries/${uid}`).update({ handle: ANON_HANDLE });
    }
    await db.doc(`plans/${p.id}/addresses/${uid}`).delete();
  }

  // 意見回饋留著給站長參考，但不再連到這個人
  const feedback = await db.collection('feedback').where('uid', '==', uid).get();
  for (const f of feedback.docs) await f.ref.update({ uid: null, left: true });
  if (feedback.docs.length) (await db.collection('admins').get()).docs.forEach((a) => peers.add(a.id));

  // 對方收過的站內通知裡也有這個人的 ID
  if (handle) {
    for (const peer of peers) {
      for (const n of (await db.collection(`users/${peer}/notices`).get()).docs) {
        const { title = '', body = '' } = n.data();
        const next = { title: hideHandle(title, handle), body: hideHandle(body, handle) };
        if (next.title !== title || next.body !== body) await n.ref.update(next);
      }
    }
    await db.doc(`handles/${handle.toLowerCase()}`).delete();
  }
  await db.doc(`privates/${uid}`).delete();
  await db.doc(`profiles/${uid}`).delete();
  await db.recursiveDelete(db.doc(`users/${uid}`)); // 通知、推播訂閱、參加的清單
  await deps.deleteUser(uid);
  return { ok: true };
}
