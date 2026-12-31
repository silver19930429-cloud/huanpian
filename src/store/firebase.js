// 正式模式：Firebase Auth + Firestore。
// 資料結構與權限說明見 firestore.rules。
import { initializeApp } from 'firebase/app';
import {
  getAuth, initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence,
  browserPopupRedirectResolver, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signInWithRedirect,
  getRedirectResult, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  sendEmailVerification, sendPasswordResetEmail, signOut as fbSignOut,
} from 'firebase/auth';
import {
  getFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, setDoc, collection, query, where,
  writeBatch, runTransaction, updateDoc, serverTimestamp, orderBy, deleteDoc, limit, addDoc, deleteField,
} from 'firebase/firestore';
import { connectAuthEmulator } from 'firebase/auth';
import { firebaseConfig } from '../config.js';
import { makeThumb } from '../thumb.js';
import { checkFeedback, checkNews } from '../logic/admin.js';
import { checkSendBy, checkBackDays } from '../logic/deadlines.js';
import { todayTaipei } from '../logic/date.js';
import { checkChangelog } from '../logic/changelog.js';
import { lowestFreeNumber, signupState, parseSlotId, cardId, canCancel, editStyles, planCategory, isWrite, isGift, cardDirs, waitsForBlank, canUndoReceived, addressNeeded } from '../logic/slots.js';

import { clearDraft } from './draft.js';
export * from './draft.js'; // 開新計畫的草稿（只存這台裝置）

const app = initializeApp(firebaseConfig);
const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

/** 記住「正要跳去 Google 登入」，跳回來時才知道要處理登入結果 */
const REDIRECT_KEY = 'hp-google-redirect';
const markRedirect = () => { try { sessionStorage.setItem(REDIRECT_KEY, '1'); } catch { /* 不能存就算了 */ } };
const takeRedirect = () => {
  try {
    const pending = sessionStorage.getItem(REDIRECT_KEY) === '1';
    sessionStorage.removeItem(REDIRECT_KEY);
    return pending;
  } catch { return true; } // 不確定時照 Firebase 預設的做法
};
/**
 * getAuth() 在手機上每次打開都會先載入 Google 登入用的隱藏頁面，載完才告訴我們有沒有登入，整個網站都在等它。
 * 只有剛從 Google 登入跳回來時才需要，其他時候跳過。電腦是開小視窗登入，照舊。
 */
const auth = isMobile() && !takeRedirect()
  ? initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence] })
  : getAuth(app);
auth.languageCode = 'zh-TW'; // 驗證信、重設密碼信和重設頁面用中文
const db = getFirestore(app);
if (import.meta.env.VITE_USE_EMULATOR === '1') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}
getRedirectResult(auth, browserPopupRedirectResolver).catch(() => {}); // 手機 Google 登入跳轉回來

export const isDemo = false;
const toMs = (v) => (v?.toMillis ? v.toMillis() : v || 0);

const wrapUser = (u) => u && { uid: u.uid, email: u.email, emailVerified: u.emailVerified };
export const currentUser = () => wrapUser(auth.currentUser);
export const onAuth = (cb) => onAuthStateChanged(auth, async (u) => {
  // 在別的分頁點了驗證連結後，重新整理時 Firebase 會知道「已驗證」，
  // 但手上的登入憑證還是舊的（寫著未驗證），權限規則就會擋。先換一張新的再繼續。
  if (u?.emailVerified) {
    try {
      const { claims } = await u.getIdTokenResult();
      if (claims.email_verified !== true) await u.getIdToken(true);
    } catch { /* 網路不通時照舊，畫面會顯示錯誤 */ }
  }
  cb(wrapUser(u));
});

const AUTH_MSG = {
  'auth/email-already-in-use': '這個 email 已經註冊過了，請直接登入',
  'auth/invalid-email': 'email 格式不對',
  'auth/weak-password': '密碼至少 6 個字',
  'auth/invalid-credential': 'email 或密碼不對',
  'auth/wrong-password': 'email 或密碼不對',
  'auth/user-not-found': 'email 或密碼不對',
  'auth/too-many-requests': '嘗試太多次，請稍後再試',
  'auth/popup-closed-by-user': '登入視窗被關掉了',
  'auth/unauthorized-domain': '這個網址還不能用 Google 登入（要在 Firebase 後台加入網域）',
};
const friendly = (e) => new Error(AUTH_MSG[e?.code] || e?.message || '發生錯誤');

export async function signInGoogle() {
  const provider = new GoogleAuthProvider();
  try {
    if (isMobile()) {
      markRedirect();
      await signInWithRedirect(auth, provider, browserPopupRedirectResolver);
    } else await signInWithPopup(auth, provider);
  } catch (e) { takeRedirect(); throw friendly(e); }
}
export async function signUpEmail(email, pw) {
  try {
    const { user } = await createUserWithEmailAndPassword(auth, email, pw);
    await sendEmailVerification(user);
  } catch (e) { throw friendly(e); }
}
export async function signInEmail(email, pw) {
  try { await signInWithEmailAndPassword(auth, email, pw); } catch (e) { throw friendly(e); }
}
/** 寄重設密碼信。沒註冊過的 email 也當作成功，不透露誰有帳號 */
export async function sendPasswordReset(email) {
  const send = (settings) => sendPasswordResetEmail(auth, email, settings);
  try {
    try {
      await send({ url: `${location.origin}/#/login` }); // 改完密碼後可以按「繼續」回到登入頁
    } catch (e) {
      if (e?.code !== 'auth/unauthorized-continue-uri') throw e;
      await send(); // 網址不在 Firebase 授權網域（例如預覽版）：信照寄，只是沒有「繼續」按鈕
    }
  } catch (e) {
    if (e?.code !== 'auth/user-not-found') throw friendly(e);
  }
}
export async function resendVerification() {
  if (auth.currentUser) await sendEmailVerification(auth.currentUser);
}
export async function reloadUser() {
  if (!auth.currentUser) return null;
  await auth.currentUser.reload();
  await auth.currentUser.getIdToken(true); // 讓權限規則拿到最新的「已驗證」狀態
  return currentUser();
}
export const signOut = () => fbSignOut(auth);

function me() {
  if (!auth.currentUser) throw new Error('請先登入');
  return auth.currentUser;
}

export async function getProfile(uid) {
  const s = await getDoc(doc(db, 'profiles', uid));
  return s.exists() ? s.data() : null;
}
export async function claimHandle(handle) {
  const u = me();
  const key = handle.toLowerCase();
  const taken = await getDoc(doc(db, 'handles', key));
  if (taken.exists() && taken.data().uid !== u.uid) throw new Error('這個 ID 已經有人用了');
  const b = writeBatch(db);
  b.set(doc(db, 'handles', key), { uid: u.uid });
  b.set(doc(db, 'profiles', u.uid), { handle, createdAt: serverTimestamp() });
  try { await b.commit(); } catch { throw new Error('這個 ID 已經有人用了'); }
}
export async function saveSocials(socials) {
  await updateDoc(doc(db, 'profiles', me().uid), { socials });
}
export async function getProfiles(uids) {
  const list = await Promise.all([...new Set(uids)].map(async (id) => [id, await getProfile(id)]));
  return Object.fromEntries(list);
}
export async function getPrivate() {
  const s = await getDoc(doc(db, 'privates', me().uid));
  return s.exists() ? s.data() : null;
}
/** 只更新傳進來的欄位（例如存地址不會把通知設定洗掉） */
export async function savePrivate(data) {
  await setDoc(doc(db, 'privates', me().uid), data, { merge: true });
}
/** 我的地址還留在哪些計畫裡：[{ id, title, needed }]，needed＝還有片要寄給我，先不能刪 */
export async function listAddressCopies() {
  const { uid } = me();
  const plans = (await Promise.all([listHosting(uid), listJoined(uid)])).flat();
  const rows = await Promise.all(plans.map(async (plan) => {
    if (!(await getAddress(plan.id, uid))) return null;
    const [entries, cards] = await Promise.all([listEntries(plan.id), listCards(plan.id)]);
    return { id: plan.id, title: plan.title, needed: addressNeeded(plan, entries, cards, uid) };
  }));
  return rows.filter(Boolean);
}
/** 刪除預設收件資料，和已經用不到的計畫裡的那一份（一起成功或一起失敗）。回傳還留著的計畫 */
export async function deleteAddress() {
  const { uid } = me();
  const copies = await listAddressCopies(); // 重新算一次，確認視窗開著的時候可能有變
  const b = writeBatch(db);
  b.set(doc(db, 'privates', uid), { address: deleteField() }, { merge: true });
  copies.filter((c) => !c.needed).forEach((c) => b.delete(doc(db, 'plans', c.id, 'addresses', uid)));
  await b.commit();
  return copies.filter((c) => c.needed);
}

/**
 * 刪除自己的帳號（由伺服器做，見 api/_lib/deleteAccount.js）。
 * 還有交換沒完成就什麼都不刪，回傳那些計畫 [{ id, title }]；刪好了回傳空陣列，並且登出。
 */
export async function deleteAccount() {
  const { uid } = me();
  let res;
  try {
    res = await fetch('/api/delete-account', { method: 'POST', headers: { Authorization: `Bearer ${await idToken()}` } });
  } catch { throw new Error('網路不穩，請稍後'); }
  const out = await res.json().catch(() => ({}));
  if (out.error === 'is-admin') throw new Error('站長的帳號不能在這裡刪除');
  if (!res.ok) throw new Error('沒有刪完，請稍後再按一次');
  if (!out.ok) return out.plans;
  await clearDraft(uid);
  await fbSignOut(auth);
  return [];
}

/** 呼叫通知 API 用的登入證明 */
export async function idToken() { return auth.currentUser ? auth.currentUser.getIdToken() : null; }

/** 站內通知：只有本人看得到，新的在上，最多 50 則 */
export async function listNotices() {
  const snap = await getDocs(query(collection(db, 'users', me().uid, 'notices'), orderBy('at', 'desc'), limit(50)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
export async function markNoticesRead(ids) {
  if (!ids.length) return;
  const batch = writeBatch(db);
  ids.forEach((id) => batch.update(doc(db, 'users', me().uid, 'notices', id), { read: true }));
  await batch.commit();
}
/** 這台裝置的推播訂閱（伺服器用它來推通知） */
export async function savePushSub(id, sub) {
  await setDoc(doc(db, 'users', me().uid, 'pushSubs', id), sub);
}
export async function deletePushSub(id) {
  await deleteDoc(doc(db, 'users', me().uid, 'pushSubs', id));
}

// ── 意見回饋與站長 ──
/** 是不是站長：admins/{uid} 只能在 Firebase console 手動加 */
export async function isAdmin() {
  if (!auth.currentUser) return false;
  try { return (await getDoc(doc(db, 'admins', auth.currentUser.uid))).exists(); } catch { return false; }
}
/**
 * 送意見回饋給站長，回傳這則的 id（之後用來通知站長）。
 * 沒登入或還沒驗證 email 的人由伺服器代寫並直接通知站長，回傳 null。
 */
export async function sendFeedback(text, page = '') {
  const data = { text: checkFeedback(text), page: String(page).slice(0, 200) };
  if (!auth.currentUser?.emailVerified) {
    await sendGuestFeedback(data);
    return null;
  }
  const ref = await addDoc(collection(db, 'feedback'), { uid: me().uid, ...data, at: Date.now() });
  return ref.id;
}
async function sendGuestFeedback(data) {
  let res;
  try {
    res = await fetch('/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  } catch { throw new Error('網路不穩，請稍後'); }
  if (res.status === 429) throw new Error('今天的回饋已經滿了，請登入後再送');
  if (!res.ok) throw new Error('送不出去，請稍後再試');
}
/** 站長看意見回饋：新的在上，最多 100 則 */
export async function listFeedback() {
  const snap = await getDocs(query(collection(db, 'feedback'), orderBy('at', 'desc'), limit(100)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
export async function setFeedbackDone(id, done) {
  await updateDoc(doc(db, 'feedback', id), { done: !!done });
}
/** 站長發公告給所有使用者（由伺服器送），回傳 { users, pushed, failed } */
export async function broadcast(news) {
  const data = checkNews(news);
  const res = await fetch('/api/broadcast', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await auth.currentUser.getIdToken()}` },
    body: JSON.stringify(data),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`發送失敗（${out.error || res.status}）`);
  return out;
}
/** 修改發過的公告：每個人通知頁裡的那一則也會一起改（不會再推播），回傳 { updated } */
export async function editBroadcast(id, news) {
  const data = checkNews(news);
  const res = await fetch('/api/broadcast', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await auth.currentUser.getIdToken()}` },
    body: JSON.stringify({ action: 'edit', id, ...data }),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`修改失敗（${out.error || res.status}）`);
  return out;
}
/** 發過的公告：新的在上，最多 20 則 */
export async function listAnnouncements() {
  const snap = await getDocs(query(collection(db, 'announcements'), orderBy('at', 'desc'), limit(20)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// ── 更新紀錄（大家都能看，站長才能改） ──
export async function listChangelog() {
  const snap = await getDocs(collection(db, 'changelog'));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
/** 新增或修改一筆（id 是內建紀錄的 id 時，就是蓋過內建的那筆）。修改不會改變排序。回傳 id */
export async function saveChangelog(entry, id) {
  const data = checkChangelog(entry);
  if (!id) return (await addDoc(collection(db, 'changelog'), { ...data, at: Date.now() })).id;
  if (id.startsWith('b-')) await setDoc(doc(db, 'changelog', id), { ...data, at: 0 });
  else await updateDoc(doc(db, 'changelog', id), data);
  return id;
}
/** 刪除：內建紀錄（b- 開頭）沒辦法真的刪，存一筆「藏起來」蓋過去 */
export async function deleteChangelog(id) {
  if (id.startsWith('b-')) await setDoc(doc(db, 'changelog', id), { date: '2000-01-01', title: '', items: [], hidden: true, at: Date.now() });
  else await deleteDoc(doc(db, 'changelog', id));
}

const OFFLINE = '網路不穩，請稍後';
/**
 * 用交易寫入：連不上會重試幾次，還是不行就丟錯。
 * 不用 writeBatch，因為斷線時它不會失敗，會默默排隊，等網路恢復才突然冒出計畫。
 */
export async function createPlan(plan, images) {
  if (navigator.onLine === false) throw new Error(OFFLINE);
  try {
    const u = me();
    const prof = await getProfile(u.uid);
    if (!prof) throw new Error('請先設定 ID');
    const priv = await getPrivate();
    if (!priv?.address?.line) throw new Error('請先填寫收件地址');
    const ref = doc(collection(db, 'plans'));
    const cover = plan.styles[0].code;
    const thumb = await thumbOf(images[cover]);
    await runTransaction(db, async (tx) => {
      if ((await tx.get(ref)).exists()) return; // 上一次其實寫成功了，只是沒收到回應
      tx.set(ref, {
        ...plan, hostUid: u.uid, hostHandle: prof.handle, closed: false, createdAt: serverTimestamp(),
      });
      for (const [code, dataUrl] of Object.entries(images)) {
        tx.set(doc(db, 'plans', ref.id, 'images', code), { dataUrl });
      }
      if (thumb) tx.set(thumbRef(ref.id, cover), { dataUrl: thumb });
      // 贈片不用回寄，不放主揪地址
      if (!isGift(plan)) tx.set(doc(db, 'plans', ref.id, 'addresses', u.uid), { ...priv.address, note: '' });
    });
    return ref.id;
  } catch (e) {
    if (['unavailable', 'deadline-exceeded'].includes(e?.code)) throw new Error(OFFLINE);
    throw e;
  }
}

export async function getPlan(id) {
  const s = await getDoc(doc(db, 'plans', id));
  if (!s.exists()) return null;
  const d = s.data();
  return { ...d, id, createdAt: toMs(d.createdAt) };
}
/**
 * 款式圖很大（一張最多 600KB），讀過的先記在記憶體，換頁或按完按鈕重畫時不用再下載。
 * 只留 5 分鐘、最多 40 張；重新整理就清空。自己改圖或刪計畫時馬上忘掉。
 */
/**
 * 公開計畫列表用的小縮圖：只有第一款有，跟原圖放在一起，代號多加 -thumb（例如 A-thumb）。
 * 舊計畫沒有，先用原圖；主揪自己打開時補上（只有主揪能寫）。
 */
const thumbId = (code) => `${code}-thumb`;
const thumbRef = (id, code) => doc(db, 'plans', id, 'images', thumbId(code));
const thumbOf = (dataUrl) => (dataUrl ? makeThumb(dataUrl).catch(() => null) : null);
async function fillThumb(id, code, dataUrl) {
  try {
    const thumb = await thumbOf(dataUrl);
    if (!thumb) return;
    await runTransaction(db, async (tx) => {
      if (!(await tx.get(thumbRef(id, code))).exists()) tx.set(thumbRef(id, code), { dataUrl: thumb }); // 剛換過圖就會有新的，不要蓋掉
    });
  } catch (e) { console.warn('thumb', e?.message); } // 補不成就下次再補
}

const IMG_MS = 5 * 60_000;
const IMG_MAX = 40;
const imgCache = new Map(); // '計畫id/款式' → { at, dataUrl }
const cachedImg = (id, code) => {
  const hit = imgCache.get(`${id}/${code}`);
  return hit && Date.now() - hit.at < IMG_MS ? hit.dataUrl : null;
};
function keepImg(id, code, dataUrl) {
  imgCache.delete(`${id}/${code}`);
  imgCache.set(`${id}/${code}`, { at: Date.now(), dataUrl });
  if (imgCache.size > IMG_MAX) imgCache.delete(imgCache.keys().next().value);
}
function forgetImgs(id) {
  for (const key of [...imgCache.keys()]) if (key.startsWith(`${id}/`)) imgCache.delete(key);
}

/** 整個計畫的款式圖；codes 是目前有的款式，全部都記得就不用再讀；mine 是自己開的，沒有小縮圖就順便補 */
export async function getPlanImages(id, codes = [], { mine = false } = {}) {
  const known = codes.map((code) => [code, cachedImg(id, code)]);
  if (known.length && known.every(([, url]) => url)) return Object.fromEntries(known);
  const s = await getDocs(collection(db, 'plans', id, 'images'));
  const out = {};
  let hasThumb = false;
  s.forEach((d) => {
    keepImg(id, d.id, d.data().dataUrl);
    if (codes.length && d.id === thumbId(codes[0])) hasThumb = true;
    if (!d.id.endsWith('-thumb')) out[d.id] = d.data().dataUrl;
  });
  if (mine && !hasThumb && out[codes[0]]) fillThumb(id, codes[0], out[codes[0]]); // 背景補，不用等
  return out;
}
/** 公開計畫頁的預覽圖：先拿小縮圖，沒有才拿原圖；都沒有就是 null。mine 是自己開的，沒有小縮圖就順便補 */
export async function getPlanCover(id, code, { mine = false } = {}) {
  const known = cachedImg(id, thumbId(code)) || cachedImg(id, code);
  if (known) return known;
  const t = await getDoc(thumbRef(id, code));
  if (t.exists()) {
    keepImg(id, thumbId(code), t.data().dataUrl);
    return t.data().dataUrl;
  }
  const s = await getDoc(doc(db, 'plans', id, 'images', code));
  if (!s.exists()) return null;
  keepImg(id, code, s.data().dataUrl);
  if (mine) fillThumb(id, code, s.data().dataUrl); // 背景補，不用等
  return s.data().dataUrl;
}
export async function listSlots(id) {
  const s = await getDocs(collection(db, 'plans', id, 'slots'));
  return s.docs.map((d) => d.id);
}
export async function listEntries(id) {
  const s = await getDocs(collection(db, 'plans', id, 'entries'));
  return s.docs.map((d) => ({ ...d.data(), createdAt: toMs(d.data().createdAt) }));
}

export async function signup(id, { styles, raincoat, address, note }) {
  const u = me();
  const prof = await getProfile(u.uid);
  if (!prof) throw new Error('請先設定 ID');
  if (!styles.length) throw new Error('請至少選一款');
  // 兩個人同時搶同一號時，後送出的會被擋下，重新挑號再試
  for (let attempt = 0; attempt < 4; attempt++) {
    const [plan, taken] = await Promise.all([getPlan(id), listSlots(id)]); // 主揪可能剛改了數量，每次都重讀
    if (!plan) throw new Error('找不到這個計畫');
    if (plan.hostUid === u.uid) throw new Error('主揪不能報名自己的計畫');
    if (signupState(plan, taken) !== 'open') throw new Error('報名已截止');
    const picks = [];
    for (const code of styles) {
      const s = plan.styles.find((x) => x.code === code);
      const n = s && lowestFreeNumber(code, s.quantity, [...taken, ...picks]);
      if (!n) throw new Error(`${code} 款已經${isGift(plan) ? '送' : '換'}完了`);
      picks.push(`${code}${n}`);
    }
    const b = writeBatch(db);
    b.set(doc(db, 'plans', id, 'entries', u.uid), {
      uid: u.uid, handle: prof.handle, picks, raincoat: !!raincoat, createdAt: serverTimestamp(),
    });
    for (const sid of picks) {
      const { code, n } = parseSlotId(sid);
      b.set(doc(db, 'plans', id, 'slots', sid), { uid: u.uid, code, n, idx: plan.styles.findIndex((x) => x.code === code) });
    }
    b.set(doc(db, 'plans', id, 'addresses', u.uid), { ...address, note: note || '' });
    b.set(doc(db, 'users', u.uid, 'joined', id), { joinedAt: serverTimestamp() });
    try {
      await b.commit();
      return picks;
    } catch (e) {
      const mine = await getDoc(doc(db, 'plans', id, 'entries', u.uid));
      if (mine.exists()) throw new Error('你已經報名過了');
      if (attempt === 3) throw new Error('報名的人太多了，請再試一次');
    }
  }
}

export async function cancelSignup(id, uid) {
  const entry = await getDoc(doc(db, 'plans', id, 'entries', uid));
  if (!entry.exists()) return;
  const [cards, delays] = await Promise.all([listCards(id), listDelays(id)]);
  const self = uid === me().uid;
  if (self && !canCancel(entry.data(), cards)) throw new Error('已經有寄出或收到的紀錄，不能取消報名，請聯絡主揪');
  const b = writeBatch(db);
  for (const sid of entry.data().picks) {
    b.delete(doc(db, 'plans', id, 'slots', sid));
    for (const dir of ['h2m', 'm2h']) {
      if (cards[cardId(sid, dir)]) b.delete(doc(db, 'plans', id, 'cards', cardId(sid, dir)));
      if (delays[cardId(sid, dir)]) b.delete(doc(db, 'plans', id, 'delays', cardId(sid, dir)));
    }
  }
  b.delete(doc(db, 'plans', id, 'entries', uid));
  b.delete(doc(db, 'plans', id, 'addresses', uid));
  if (uid === me().uid) b.delete(doc(db, 'users', uid, 'joined', id));
  await b.commit();
}

export async function getAddress(id, uid) {
  try {
    const s = await getDoc(doc(db, 'plans', id, 'addresses', uid));
    return s.exists() ? s.data() : null;
  } catch {
    throw new Error('沒有權限看這個地址');
  }
}

export async function setClosed(id, closed) {
  if (!closed) await restoreHostAddress(id);
  await updateDoc(doc(db, 'plans', id), { closed });
}
/** 重新開放報名前，主揪的地址要在（可能刪除過收件資料），不然片友不知道寄去哪 */
async function restoreHostAddress(id) {
  const { uid } = me();
  if (isGift(await getPlan(id)) || await getAddress(id, uid)) return;
  const priv = await getPrivate();
  if (!priv?.address?.line) throw new Error('收件資料已經刪除，請先到「個人資料」填寫，再開放報名');
  await setDoc(doc(db, 'plans', id, 'addresses', uid), { ...priv.address, note: '' });
}
/** 代寫片改寄回天數。自己一次寫入：和 10 款的款式一起改，會超過權限規則一次能算的量 */
async function updateBackDays(id, backDays) {
  const ref = doc(db, 'plans', id);
  const hasEntries = !(await getDocs(query(collection(db, 'plans', id, 'entries'), limit(1)))).empty;
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('找不到這個計畫');
    const plan = snap.data();
    checkBackDays(plan, backDays, hasEntries);
    // 剛剛還沒人報名的話，第一個報名的人一定拿到某款的 1 號：在交易裡再看一次，同時有人報名也擋得到
    const firsts = await Promise.all(plan.styles.map((s) => tx.get(doc(db, 'plans', id, 'slots', `${s.code}1`))));
    checkBackDays(plan, backDays, firsts.some((s) => s.exists()));
    tx.update(ref, { backDays });
  });
}

/** 主揪修改計畫內容：文字、類別、款式名稱、數量、圖、寄出期限（有改才給 sendBy）；quantities、images 只要給有改的款式；removed、added 是刪除和新增的款式 */
export async function updatePlanInfo(id, { title, category, description, accepts, rejects, prompt, styleNames, quantities = {}, removed = [], added = [], images = {}, sendBy, backDays }) {
  const ref = doc(db, 'plans', id);
  if (backDays) await updateBackDays(id, backDays);
  const thumbs = {}; // 先縮好，交易裡才知道哪一款排第一
  for (const [code, dataUrl] of Object.entries(images)) thumbs[code] = await thumbOf(dataUrl);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('找不到這個計畫');
    const { styles } = snap.data();
    if (sendBy) checkSendBy(snap.data(), sendBy, todayTaipei());
    // 數量變少或整款刪除時，在交易裡確認被拿掉的號碼真的沒人拿（同時有人報名也不會撞到）
    const dropped = styles.flatMap((s) => {
      const from = removed.includes(s.code) ? 0 : quantities[s.code] ?? s.quantity;
      return Array.from({ length: Math.max(0, s.quantity - from) }, (_, i) => `${s.code}${from + 1 + i}`);
    });
    const found = await Promise.all(dropped.map((sid) => tx.get(doc(db, 'plans', id, 'slots', sid))));
    const taken = dropped.filter((_, i) => found[i].exists());
    const next = editStyles(styles, { names: styleNames, quantities, removed, added }, taken);
    tx.update(ref, {
      title, category: planCategory({ category }), description, accepts, rejects, ...(sendBy ? { sendBy } : {}), ...(prompt === undefined ? {} : { prompt }),
      styles: next,
    });
    // 刪掉的代號馬上給新款式用時，圖直接蓋過去就好
    for (const code of removed) if (!images[code]) tx.delete(doc(db, 'plans', id, 'images', code));
    for (const [code, dataUrl] of Object.entries(images)) tx.set(doc(db, 'plans', id, 'images', code), { dataUrl });
    // 小縮圖跟著第一款走：第一款換圖就換；第一款被刪掉就刪舊的（新的第一款沒換圖時先用原圖，主揪打開計畫頁會補）
    const [was, now] = [styles[0].code, next[0].code];
    if (thumbs[now]) tx.set(thumbRef(id, now), { dataUrl: thumbs[now] });
    else if (images[now]) tx.delete(thumbRef(id, now));
    if (was !== now) tx.delete(thumbRef(id, was));
  });
  forgetImgs(id);
}

/** 主揪刪除整個計畫（報名、地址、收寄紀錄、照片一起刪，不能復原） */
export async function deletePlan(id) {
  const sub = (name) => collection(db, 'plans', id, name);
  const remove = async (refs) => {
    for (let i = 0; i < refs.length; i += 100) {
      const b = writeBatch(db);
      refs.slice(i, i + 100).forEach((r) => b.delete(r));
      await b.commit();
    }
  };
  try {
    const plan = await getPlan(id);
    if (!plan) return;
    await setClosed(id, true); // 先截止，刪到一半才不會有人報名進來
    const cards = Object.values(await listCards(id));
    const photoIds = cards.flatMap((c) => [c.sentPhotoId, c.receivedPhotoId]).filter(Boolean);
    await remove([...new Set(photoIds)].map((pid) => doc(db, 'plans', id, 'photos', pid)));
    // 撤回寄出後留下的照片沒有記在卡片上，分批找出來刪（照片很大，一次不要抓太多）
    for (;;) {
      const rest = await getDocs(query(sub('photos'), limit(10)));
      if (rest.empty) break;
      await remove(rest.docs.map((d) => d.ref));
    }
    for (const name of ['cards', 'delays', 'slots', 'entries', 'addresses']) {
      await remove((await getDocs(sub(name))).docs.map((d) => d.ref));
    }
    await remove(plan.styles.flatMap((s) => [doc(db, 'plans', id, 'images', s.code), thumbRef(id, s.code)]));
    forgetImgs(id);
    await deleteDoc(doc(db, 'plans', id)); // 計畫本身最後刪：中途斷線的話，主揪還能再按一次
  } catch { throw new Error('沒有刪完，請檢查網路後再按一次刪除'); }
}
/** 主揪切換公開／私人 */
export async function setVisibility(id, visibility) {
  await updateDoc(doc(db, 'plans', id), { visibility });
}

/** 公開的計畫（不管有沒有額滿；畫面再用 slots.js 篩出還能報名的） */
export async function listPublic() {
  const s = await getDocs(query(collection(db, 'plans'), where('visibility', '==', 'public')));
  return s.docs.map((d) => ({ ...d.data(), id: d.id, createdAt: toMs(d.data().createdAt) }));
}

export async function listHosting(uid) {
  const s = await getDocs(query(collection(db, 'plans'), where('hostUid', '==', uid)));
  return s.docs.map((d) => ({ ...d.data(), id: d.id, createdAt: toMs(d.data().createdAt) }))
    .sort((a, b) => b.createdAt - a.createdAt);
}
export async function listJoined(uid) {
  const s = await getDocs(query(collection(db, 'users', uid, 'joined'), orderBy('joinedAt', 'desc')));
  // 被主揪移除或已刪除的計畫不顯示
  const [plans, checks] = await Promise.all([
    Promise.all(s.docs.map((d) => getPlan(d.id))),
    Promise.all(s.docs.map((d) => getDoc(doc(db, 'plans', d.id, 'entries', uid)))),
  ]);
  return plans.filter((p, i) => p && checks[i]?.exists());
}

// ── 寄出／收到 ──
async function cardParties(id, slot, dir) {
  const [plan, slotDoc] = await Promise.all([getPlan(id), getDoc(doc(db, 'plans', id, 'slots', slot))]);
  if (!slotDoc.exists()) throw new Error(`找不到編號 ${slot}`);
  if (!cardDirs(plan).includes(dir)) throw new Error('贈片不用回寄');
  const owner = slotDoc.data().uid;
  return dir === 'h2m' ? { from: plan.hostUid, to: owner } : { from: owner, to: plan.hostUid };
}

export async function listCards(id) {
  const s = await getDocs(collection(db, 'plans', id, 'cards'));
  const out = {};
  s.forEach((d) => { out[d.id] = d.data(); });
  return out;
}

/** 代寫片：片友要先回報收到空白片，才能寄回或延期（這是流程順序、不是權限，所以在網站檢查，不寫進規則） */
async function checkBlankReceived(id, items, message) {
  if (!items.some((it) => it.dir === 'm2h')) return;
  const plan = await getPlan(id);
  if (!isWrite(plan)) return;
  const cards = await listCards(id);
  if (items.some((it) => waitsForBlank(plan, cards, cardId(it.slot, it.dir)))) throw new Error(message);
}

export async function markSent(id, items, { date, photo }) {
  if (!photo) throw new Error('回報寄出要附一張寄出的照片');
  const u = me();
  await checkBlankReceived(id, items, '要先收到主揪的空白片，才能寄回');
  const b = writeBatch(db);
  let photoId = null;
  if (photo) {
    const ref = doc(collection(db, 'plans', id, 'photos'));
    photoId = ref.id;
    b.set(ref, { uid: u.uid, dataUrl: photo });
  }
  for (const it of items) {
    const { from, to } = await cardParties(id, it.slot, it.dir);
    if (from !== u.uid) throw new Error('只能回報自己寄出的片');
    b.set(doc(db, 'plans', id, 'cards', cardId(it.slot, it.dir)), {
      slot: it.slot, dir: it.dir, from, to, status: 'sent', sentAt: date, sentPhotoId: photoId,
      receivedAt: null, receivedPhotoId: null, message: '',
    });
  }
  try { await b.commit(); } catch { throw new Error('回報失敗，可能有一張已經回報過了，請重新整理'); }
}

export async function undoSent(id, cid) {
  try { await deleteDoc(doc(db, 'plans', id, 'cards', cid)); } catch { throw new Error('不能撤回（對方可能已經回報收到了）'); }
}

export async function markReceived(id, item, { date, photo, message }) {
  const u = me();
  const cid = cardId(item.slot, item.dir);
  const ref = doc(db, 'plans', id, 'cards', cid);
  const prev = await getDoc(ref);
  const b = writeBatch(db);
  let photoId = null;
  if (photo) {
    const pref = doc(collection(db, 'plans', id, 'photos'));
    photoId = pref.id;
    b.set(pref, { uid: u.uid, dataUrl: photo });
  }
  const recv = { status: 'received', receivedAt: date, receivedPhotoId: photoId, message: message || '' };
  if (prev.exists()) {
    b.update(ref, recv);
  } else {
    const { from, to } = await cardParties(id, item.slot, item.dir);
    if (to !== u.uid) throw new Error('只能回報寄給自己的片');
    b.set(ref, { slot: item.slot, dir: item.dir, from, to, sentAt: null, sentPhotoId: null, ...recv });
  }
  try { await b.commit(); } catch { throw new Error('回報失敗，請重新整理再試一次'); }
}

/** 收件人撤回「已收到」：對方回報過寄出就退回「已寄出」，沒有的話退回「待寄出」 */
export async function undoReceived(id, cid) {
  const [plan, cards] = await Promise.all([getPlan(id), listCards(id)]);
  if (!canUndoReceived(plan, cards, cid)) throw new Error('不能撤回');
  const ref = doc(db, 'plans', id, 'cards', cid);
  // 照片檔片友沒有權限刪，只是不再連到這張片，主揪刪除計畫時會一起清掉
  try {
    if (cards[cid].sentAt) await updateDoc(ref, { status: 'sent', receivedAt: null, receivedPhotoId: null, message: '' });
    else await deleteDoc(ref);
  } catch { throw new Error('撤回失敗，請重新整理再試一次'); }
}

export async function getPhoto(id, photoId) {
  try {
    const s = await getDoc(doc(db, 'plans', id, 'photos', photoId));
    return s.exists() ? s.data().dataUrl : null;
  } catch { throw new Error('沒有權限看照片'); }
}

/** 延期紀錄 { [cardId]: { count } } */
export async function listDelays(id) {
  const s = await getDocs(collection(db, 'plans', id, 'delays'));
  const out = {};
  s.forEach((d) => { out[d.id] = d.data(); });
  return out;
}

/** 寄件人把寄出期限延後 2 週（每張最多 2 次、寄出前才能延） */
export async function extendDue(id, { slot, dir }) {
  const u = me();
  const cid = cardId(slot, dir);
  const { from } = await cardParties(id, slot, dir);
  if (from !== u.uid) throw new Error('只能延自己要寄的片');
  await checkBlankReceived(id, [{ slot, dir }], '還沒收到空白片，不用延期');
  const ref = doc(db, 'plans', id, 'delays', cid);
  const prev = await getDoc(ref);
  const count = (prev.exists() ? prev.data().count : 0) + 1;
  if (count > 2) throw new Error('每張最多延期 2 次');
  try {
    await setDoc(ref, { slot, dir, from, count });
  } catch { throw new Error('不能延期（可能已經寄出了）'); }
}

/** 寄出很久還沒收到：雙方都可以標記「可能遺失」 */
export async function markLost(id, cid, date) {
  try {
    await updateDoc(doc(db, 'plans', id, 'cards', cid), { lost: true, lostAt: date });
  } catch { throw new Error('不能標記'); }
}
