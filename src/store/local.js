// 展示模式：所有資料存在這台瀏覽器的 localStorage，不連任何伺服器。
// 用途：預覽網址、自動測試、還沒設定 Firebase 前先試玩。
import { lowestFreeNumber, signupState, cardId, canCancel, editStyles, planCategory, isGift, cardDirs, waitsForBlank, canUndoReceived, addressNeeded, exchangeOpen, ANON_HANDLE } from '../logic/slots.js';
import { checkSendBy, checkBackDays, stillSending } from '../logic/deadlines.js';
import { todayTaipei } from '../logic/date.js';
import { buildNotice } from '../logic/notice.js';
import { checkFeedback, checkNews, feedbackNotice, newsNotice, GUEST_NAME, GUEST_FEEDBACK_DAILY } from '../logic/admin.js';
import { checkChangelog } from '../logic/changelog.js';

import { clearDraft } from './draft.js';
export * from './draft.js'; // 開新計畫的草稿

const KEY = 'hp-demo-db';
const empty = () => ({ users: {}, session: null, profiles: {}, handles: {}, privates: {}, plans: {}, notices: {} });
// 有些環境（例如嵌在別的網站裡）不能用 localStorage，就只存在記憶體，重新整理會清空
let memory = null;
const load = () => {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null') || empty(); } catch { return memory ? structuredClone(memory) : empty(); }
};
const save = (db) => {
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { memory = structuredClone(db); }
};
const uidOf = (email) => 'u_' + email.toLowerCase().replace(/[^a-z0-9]/g, '_');
const newId = () => Math.random().toString(36).slice(2, 10);

const listeners = new Set();
const emit = () => { const u = currentUser(); listeners.forEach((cb) => cb(u)); };

export const isDemo = true;

export function currentUser() {
  const db = load();
  return db.session ? db.users[db.session] : null;
}
export function onAuth(cb) {
  listeners.add(cb);
  queueMicrotask(() => cb(currentUser()));
  return () => listeners.delete(cb);
}
function login(email) {
  const db = load();
  const uid = uidOf(email);
  db.users[uid] ||= { uid, email, emailVerified: true };
  db.session = uid;
  save(db);
  emit();
}
export async function signInGoogle() { login('demo-google@example.com'); }
export async function signUpEmail(email, pw) {
  if ((pw || '').length < 6) throw new Error('密碼至少 6 個字');
  login(email);
}
export async function signInEmail(email, pw) {
  if ((pw || '').length < 6) throw new Error('密碼至少 6 個字');
  login(email);
}
/** 展示模式不會真的寄信 */
export async function sendPasswordReset() {}
export async function resendVerification() {}
export async function reloadUser() { return currentUser(); }
export async function signOut() { const db = load(); db.session = null; save(db); emit(); }

function me() {
  const u = currentUser();
  if (!u) throw new Error('請先登入');
  return u;
}

export async function getProfile(uid) { return load().profiles[uid] || null; }
export async function claimHandle(handle) {
  const u = me();
  const db = load();
  const key = handle.toLowerCase();
  if (db.handles[key] && db.handles[key] !== u.uid) throw new Error('這個 ID 已經有人用了');
  if (db.profiles[u.uid]) throw new Error('ID 設定後不能更改');
  db.handles[key] = u.uid;
  db.profiles[u.uid] = { handle, createdAt: Date.now() };
  save(db);
}
export async function saveSocials(socials) {
  const u = me();
  const db = load();
  if (!db.profiles[u.uid]) throw new Error('請先設定 ID');
  db.profiles[u.uid].socials = socials;
  save(db);
}
export async function getProfiles(uids) {
  const db = load();
  return Object.fromEntries(uids.map((id) => [id, db.profiles[id] || null]));
}
export async function getPrivate() { return load().privates[me().uid] || null; }
export async function savePrivate(data) {
  const db = load();
  db.privates[me().uid] = { ...(db.privates[me().uid] || {}), ...data };
  save(db);
}
/** 我的地址還留在哪些計畫裡：[{ id, title, needed }]，needed＝還有片要寄給我，先不能刪 */
export async function listAddressCopies() {
  const { uid } = me();
  return Object.values(load().plans).filter((p) => p.addresses[uid])
    .map((p) => ({ id: p.id, title: p.title, needed: addressNeeded(p, Object.values(p.entries), p.cards || {}, uid) }));
}
/** 刪除預設收件資料，和已經用不到的計畫裡的那一份。回傳還留著的計畫 */
export async function deleteAddress() {
  const { uid } = me();
  const copies = await listAddressCopies();
  const db = load();
  if (db.privates[uid]) delete db.privates[uid].address;
  copies.filter((c) => !c.needed).forEach((c) => { delete db.plans[c.id].addresses[uid]; });
  save(db);
  return copies.filter((c) => c.needed);
}

/** 刪除自己的帳號；還有交換沒完成就不刪，回傳那些計畫 [{ id, title }]。刪好了回傳空陣列 */
export async function deleteAccount() {
  const { uid } = me();
  if (uid === DEMO_ADMIN) throw new Error('站長的帳號不能在這裡刪除');
  const db = load();
  const mine = Object.values(db.plans).filter((p) => p.hostUid === uid || p.entries[uid]);
  const open = mine.filter((p) => exchangeOpen(p, Object.values(p.entries), p.cards || {}, uid));
  if (open.length) return open.map((p) => ({ id: p.id, title: p.title }));
  for (const p of mine) {
    if (p.hostUid !== uid) p.entries[uid].handle = ANON_HANDLE;
    else if (Object.keys(p.entries).length) Object.assign(p, { closed: true, hostHandle: ANON_HANDLE });
    else { delete db.plans[p.id]; continue; }
    delete p.addresses[uid];
  }
  (db.feedback || []).filter((f) => f.uid === uid).forEach((f) => Object.assign(f, { uid: null, left: true }));
  const handle = db.profiles[uid]?.handle;
  if (handle) delete db.handles[handle.toLowerCase()];
  for (const k of ['profiles', 'privates', 'users', 'notices']) if (db[k]) delete db[k][uid];
  db.session = null;
  save(db);
  await clearDraft(uid);
  emit();
  return [];
}

/** 展示模式沒有伺服器：不推播，站內通知直接寫在本機 */
export async function idToken() { return null; }

function addNotice(db, uid, type, data) {
  db.notices ||= {};
  const list = (db.notices[uid] ||= []);
  const notice = type === 'feedback' || type === 'news' ? data : buildNotice(type, data);
  list.unshift({ id: newId(), type, ...notice, read: false, at: Date.now() });
  list.length = Math.min(list.length, 50);
}
export async function listNotices() { return [...(load().notices?.[me().uid] || [])]; }
export async function markNoticesRead(ids) {
  const db = load();
  (db.notices?.[me().uid] || []).forEach((n) => { if (ids.includes(n.id)) n.read = true; });
  save(db);
}
export async function savePushSub() { throw new Error('展示模式不能開推播'); }
export async function deletePushSub() {}

// ── 意見回饋與站長 ──
// 展示模式的站長：用 admin@example.com 登入（正式模式是 Firestore 的 admins/{uid}）
const DEMO_ADMIN = uidOf('admin@example.com');
export async function isAdmin() { return currentUser()?.uid === DEMO_ADMIN; }
function requireAdmin() { if (me().uid !== DEMO_ADMIN) throw new Error('只有站長可以用'); }

/** 送意見回饋給站長，沒登入也可以（uid 是 null，全站一天有上限） */
export async function sendFeedback(text, page = '') {
  const u = currentUser();
  const db = load();
  const id = newId();
  const t = checkFeedback(text);
  const today = todayTaipei();
  if (!u && (db.feedback || []).filter((f) => !f.uid && todayTaipei(new Date(f.at)) === today).length >= GUEST_FEEDBACK_DAILY) {
    throw new Error('今天的回饋已經滿了，請登入後再送');
  }
  (db.feedback ||= []).unshift({ id, uid: u?.uid || null, text: t, page: String(page).slice(0, 200), at: Date.now() });
  addNotice(db, DEMO_ADMIN, 'feedback', feedbackNotice({ who: u ? db.profiles[u.uid]?.handle || '片友' : GUEST_NAME, text: t }));
  save(db);
  return id;
}
export async function listFeedback() { requireAdmin(); return [...(load().feedback || [])]; }
export async function setFeedbackDone(id, done) {
  requireAdmin();
  const db = load();
  const f = (db.feedback || []).find((x) => x.id === id);
  if (f) f.done = !!done;
  save(db);
}
export async function broadcast(news) {
  requireAdmin();
  const data = checkNews(news);
  const db = load();
  const people = Object.keys(db.profiles);
  const id = newId();
  people.forEach((uid) => addNotice(db, uid, 'news', { ...newsNotice(data), news: id }));
  const result = { users: people.length, pushed: 0, failed: 0 };
  (db.announcements ||= []).unshift({ id, ...data, by: me().uid, at: Date.now(), ...result });
  save(db);
  return result;
}
export async function editBroadcast(id, news) {
  requireAdmin();
  const data = checkNews(news);
  const db = load();
  const ann = (db.announcements || []).find((a) => a.id === id);
  if (!ann) throw new Error('找不到這則公告');
  const notice = newsNotice(data);
  let updated = 0;
  for (const list of Object.values(db.notices || {})) {
    for (const n of list) if (n.news === id) { n.title = notice.title; n.body = notice.body; updated += 1; }
  }
  Object.assign(ann, data, { editedAt: Date.now() });
  save(db);
  return { updated };
}
export async function listAnnouncements() { requireAdmin(); return [...(load().announcements || [])]; }

// ── 更新紀錄（大家都能看，站長才能改） ──
export async function listChangelog() { return Object.entries(load().changelog || {}).map(([id, v]) => ({ id, ...v })); }
export async function saveChangelog(entry, id) {
  requireAdmin();
  const data = checkChangelog(entry);
  const db = load();
  const key = id || newId();
  db.changelog ||= {};
  const at = !id ? Date.now() : id.startsWith('b-') ? 0 : db.changelog[id]?.at || 0; // 修改不會改變排序
  db.changelog[key] = { ...data, at };
  save(db);
  return key;
}
export async function deleteChangelog(id) {
  requireAdmin();
  const db = load();
  db.changelog ||= {};
  if (id.startsWith('b-')) db.changelog[id] = { date: '2000-01-01', title: '', items: [], hidden: true, at: Date.now() };
  else delete db.changelog[id];
  save(db);
}

export async function createPlan(plan, images) {
  const u = me();
  const db = load();
  const prof = db.profiles[u.uid];
  if (!prof) throw new Error('請先設定 ID');
  const priv = db.privates[u.uid];
  if (!priv?.address?.line) throw new Error('請先填寫收件地址');
  const id = newId();
  db.plans[id] = {
    ...plan, id, hostUid: u.uid, hostHandle: prof.handle, closed: false, createdAt: Date.now(),
    images, slots: {}, entries: {}, addresses: isGift(plan) ? {} : { [u.uid]: priv.address }, // 贈片不用回寄，不放主揪地址
  };
  save(db);
  return id;
}
const strip = (p) => {
  if (!p) return null;
  const { images, slots, entries, addresses, cards, photos, ...rest } = p;
  return rest;
};
export async function getPlan(id) { return strip(load().plans[id]); }
export async function getPlanImages(id) { return load().plans[id]?.images || {}; }
/** 圖就在這台裝置上，不用另存小縮圖（正式模式才有） */
export async function getPlanCover(id, code) { return load().plans[id]?.images?.[code] || null; }
export async function listSlots(id) { return Object.keys(load().plans[id]?.slots || {}); }
export async function listEntries(id) { return Object.values(load().plans[id]?.entries || {}); }

export async function signup(id, { styles, raincoat, address, note }) {
  const u = me();
  const db = load();
  const p = db.plans[id];
  if (!p) throw new Error('找不到這個計畫');
  const prof = db.profiles[u.uid];
  if (!prof) throw new Error('請先設定 ID');
  if (p.hostUid === u.uid) throw new Error('主揪不能報名自己的計畫');
  if (p.entries[u.uid]) throw new Error('你已經報名過了');
  const taken = Object.keys(p.slots);
  if (signupState(p, taken) !== 'open') throw new Error('報名已截止');
  if (!styles.length) throw new Error('請至少選一款');
  const picks = [];
  for (const code of styles) {
    const s = p.styles.find((x) => x.code === code);
    const n = s && lowestFreeNumber(code, s.quantity, [...taken, ...picks]);
    if (!n) throw new Error(`${code} 款已經${isGift(p) ? '送' : '換'}完了`);
    picks.push(`${code}${n}`);
  }
  picks.forEach((sid) => { p.slots[sid] = u.uid; });
  p.entries[u.uid] = { uid: u.uid, handle: prof.handle, picks, raincoat: !!raincoat, createdAt: Date.now() };
  p.addresses[u.uid] = { ...address, note: note || '' };
  addNotice(db, p.hostUid, 'signup', { plan: p, planId: id, who: prof.handle, slots: picks });
  save(db);
  return picks;
}

export async function cancelSignup(id, uid) {
  const u = me();
  const db = load();
  const p = db.plans[id];
  if (!p?.entries[uid]) return;
  if (u.uid !== uid && u.uid !== p.hostUid) throw new Error('沒有權限');
  p.cards ||= {};
  if (u.uid === uid && !canCancel(p.entries[uid], p.cards)) throw new Error('已經有寄出或收到的紀錄，不能取消報名，請聯絡主揪');
  p.entries[uid].picks.forEach((sid) => {
    delete p.slots[sid];
    delete p.cards[cardId(sid, 'h2m')];
    delete p.cards[cardId(sid, 'm2h')];
    if (p.delays) { delete p.delays[cardId(sid, 'h2m')]; delete p.delays[cardId(sid, 'm2h')]; }
  });
  delete p.entries[uid];
  delete p.addresses[uid];
  save(db);
}

/** 地址只給配對雙方：自己、主揪可看片友、片友可看主揪 */
export async function getAddress(id, uid) {
  const u = me();
  const p = load().plans[id];
  if (!p) return null;
  const allowed = u.uid === uid || u.uid === p.hostUid || (uid === p.hostUid && !isGift(p) && p.entries[u.uid]);
  if (!allowed) throw new Error('沒有權限看這個地址');
  return p.addresses[uid] || null;
}

export async function setClosed(id, closed) {
  const u = me();
  const db = load();
  if (db.plans[id]?.hostUid !== u.uid) throw new Error('只有主揪可以改');
  const p = db.plans[id];
  if (!closed && !isGift(p) && !p.addresses[u.uid]) { // 刪除過收件資料：重新開放前要補回來
    const address = db.privates[u.uid]?.address;
    if (!address?.line) throw new Error('收件資料已經刪除，請先到「個人資料」填寫，再開放報名');
    p.addresses[u.uid] = address;
  }
  p.closed = closed;
  save(db);
}

/** 主揪修改計畫內容；有改寄出期限才給 sendBy；quantities、images 只要給有改的款式；removed、added 是刪除和新增的款式 */
export async function updatePlanInfo(id, { title, category, description, accepts, rejects, prompt, styleNames, quantities, removed = [], added = [], images = {}, sendBy, backDays }) {
  const u = me();
  const db = load();
  const p = db.plans[id];
  if (p?.hostUid !== u.uid) throw new Error('只有主揪可以改');
  if (sendBy) checkSendBy(p, sendBy, todayTaipei());
  if (backDays) checkBackDays(p, backDays, Object.keys(p.entries).length > 0);
  const styles = editStyles(p.styles, { names: styleNames, quantities, removed, added }, Object.keys(p.slots));
  removed.forEach((code) => { delete p.images[code]; });
  Object.assign(p, { title, category: planCategory({ category }), description, accepts, rejects, styles, images: { ...p.images, ...images }, ...(prompt === undefined ? {} : { prompt }), ...(backDays ? { backDays } : {}) });
  if (sendBy && sendBy !== p.sendBy) {
    p.sendBy = sendBy;
    for (const e of Object.values(p.entries).filter((x) => stillSending(x, p.cards || {}, p))) addNotice(db, e.uid, 'sendby', { plan: p, planId: id, who: p.hostHandle, slots: e.picks });
  }
  save(db);
}
/** 主揪刪除整個計畫（報名、地址、收寄紀錄、照片一起刪，不能復原） */
export async function deletePlan(id) {
  const u = me();
  const db = load();
  const p = db.plans[id];
  if (p?.hostUid !== u.uid) throw new Error('只有主揪可以刪除');
  for (const e of Object.values(p.entries)) addNotice(db, e.uid, 'deleted', { plan: p, planId: id, who: p.hostHandle, slots: e.picks });
  delete db.plans[id];
  save(db);
}
export async function setVisibility(id, visibility) {
  const u = me();
  const db = load();
  if (db.plans[id]?.hostUid !== u.uid) throw new Error('只有主揪可以改');
  db.plans[id].visibility = visibility;
  save(db);
}
export async function listPublic() {
  return Object.values(load().plans).filter((p) => p.visibility === 'public').map(strip);
}

export async function listHosting(uid) {
  return Object.values(load().plans).filter((p) => p.hostUid === uid).map(strip)
    .sort((a, b) => b.createdAt - a.createdAt);
}
export async function listJoined(uid) {
  return Object.values(load().plans).filter((p) => p.entries[uid]).map(strip)
    .sort((a, b) => b.createdAt - a.createdAt);
}

// ── 寄出／收到 ──
function cardParties(p, slot, dir) {
  if (!cardDirs(p).includes(dir)) throw new Error('贈片不用回寄');
  const owner = p.slots[slot];
  if (!owner) throw new Error(`找不到編號 ${slot}`);
  return dir === 'h2m' ? { from: p.hostUid, to: owner } : { from: owner, to: p.hostUid };
}
function canSeePhotos(p, uid) { return uid === p.hostUid || !!p.entries[uid]; }

export async function listCards(id) { return { ...(load().plans[id]?.cards || {}) }; }

export async function markSent(id, items, { date, photo }) {
  if (!photo) throw new Error('回報寄出要附一張寄出的照片');
  const u = me();
  const db = load();
  const p = db.plans[id];
  p.cards ||= {}; p.photos ||= {};
  let photoId = null;
  if (photo) { photoId = 'ph_' + Math.random().toString(36).slice(2, 10); p.photos[photoId] = { uid: u.uid, dataUrl: photo }; }
  for (const it of items) {
    const { from, to } = cardParties(p, it.slot, it.dir);
    if (from !== u.uid) throw new Error('只能回報自己寄出的片');
    if (waitsForBlank(p, p.cards, cardId(it.slot, it.dir))) throw new Error('要先收到主揪的空白片，才能寄回');
    if (p.cards[cardId(it.slot, it.dir)]) throw new Error(`${it.slot} 已經回報過了`);
    p.cards[cardId(it.slot, it.dir)] = { slot: it.slot, dir: it.dir, from, to, status: 'sent', sentAt: date, sentPhotoId: photoId, receivedAt: null, receivedPhotoId: null, message: '' };
  }
  const byTo = new Map();
  for (const it of items) { const { to } = cardParties(p, it.slot, it.dir); byTo.set(to, [...(byTo.get(to) || []), it]); }
  for (const [to, list] of byTo) {
    addNotice(db, to, 'sent', { plan: p, planId: id, who: db.profiles[u.uid]?.handle || '片友', slots: list.map((it) => it.slot), date, cards: list.map((it) => cardId(it.slot, it.dir)) });
  }
  save(db);
}

export async function undoSent(id, cid) {
  const u = me();
  const db = load();
  const c = db.plans[id]?.cards?.[cid];
  if (!c || c.from !== u.uid || c.status !== 'sent') throw new Error('不能撤回');
  delete db.plans[id].cards[cid];
  save(db);
}

export async function markReceived(id, item, { date, photo, message }) {
  const u = me();
  const db = load();
  const p = db.plans[id];
  p.cards ||= {}; p.photos ||= {};
  const cid = cardId(item.slot, item.dir);
  const { from, to } = cardParties(p, item.slot, item.dir);
  if (to !== u.uid) throw new Error('只能回報寄給自己的片');
  const prev = p.cards[cid];
  if (prev?.status === 'received') throw new Error('已經回報收到了');
  let photoId = null;
  if (photo) { photoId = 'ph_' + Math.random().toString(36).slice(2, 10); p.photos[photoId] = { uid: u.uid, dataUrl: photo }; }
  p.cards[cid] = {
    slot: item.slot, dir: item.dir, from, to, sentAt: prev?.sentAt || null, sentPhotoId: prev?.sentPhotoId || null,
    status: 'received', receivedAt: date, receivedPhotoId: photoId, message: message || '',
  };
  addNotice(db, from, 'received', { plan: p, planId: id, who: db.profiles[u.uid]?.handle || '片友', slots: [item.slot], date, message });
  save(db);
}

/** 收件人撤回「已收到」：對方回報過寄出就退回「已寄出」，沒有的話退回「待寄出」 */
export async function undoReceived(id, cid) {
  const u = me();
  const db = load();
  const p = db.plans[id];
  const c = p?.cards?.[cid];
  if (!c || c.to !== u.uid || !canUndoReceived(p, p.cards, cid)) throw new Error('不能撤回');
  if (c.sentAt) Object.assign(c, { status: 'sent', receivedAt: null, receivedPhotoId: null, message: '' });
  else delete p.cards[cid];
  save(db);
}

/** 照片只給主揪和有報名的人看 */
export async function getPhoto(id, photoId) {
  const u = me();
  const p = load().plans[id];
  if (!p || !canSeePhotos(p, u.uid)) throw new Error('沒有權限看照片');
  return p.photos?.[photoId]?.dataUrl || null;
}

/** 延期紀錄 { [cardId]: { count } } */
export async function listDelays(id) { return { ...(load().plans[id]?.delays || {}) }; }

/** 寄件人把寄出期限延後 2 週（每張最多 2 次、寄出前才能延） */
export async function extendDue(id, { slot, dir }) {
  const u = me();
  const db = load();
  const p = db.plans[id];
  const cid = cardId(slot, dir);
  const { from } = cardParties(p, slot, dir);
  if (from !== u.uid) throw new Error('只能延自己要寄的片');
  if (p.cards?.[cid]) throw new Error('已經寄出了，不用延期');
  if (waitsForBlank(p, p.cards, cid)) throw new Error('還沒收到空白片，不用延期');
  p.delays ||= {};
  const count = (p.delays[cid]?.count || 0) + 1;
  if (count > 2) throw new Error('每張最多延期 2 次');
  p.delays[cid] = { slot, dir, from, count };
  save(db);
}

/** 寄出很久還沒收到：雙方都可以標記「可能遺失」 */
export async function markLost(id, cid, date) {
  const u = me();
  const db = load();
  const c = db.plans[id]?.cards?.[cid];
  if (!c || c.status !== 'sent' || ![c.from, c.to].includes(u.uid)) throw new Error('不能標記');
  c.lost = true; c.lostAt = date;
  save(db);
}
