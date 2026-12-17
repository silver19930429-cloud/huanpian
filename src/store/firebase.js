// 正式模式：Firebase Auth + Firestore。
// 資料結構與權限說明見 firestore.rules。
import { initializeApp } from 'firebase/app';
import {
  getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signInWithRedirect,
  getRedirectResult, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  sendEmailVerification, signOut as fbSignOut,
} from 'firebase/auth';
import {
  getFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, setDoc, collection, query, where,
  writeBatch, updateDoc, serverTimestamp, orderBy,
} from 'firebase/firestore';
import { connectAuthEmulator } from 'firebase/auth';
import { firebaseConfig } from '../config.js';
import { lowestFreeNumber, signupState, parseSlotId } from '../logic/slots.js';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
if (import.meta.env.VITE_USE_EMULATOR === '1') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}
getRedirectResult(auth).catch(() => {}); // 手機 Google 登入跳轉回來

export const isDemo = false;
const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
const toMs = (v) => (v?.toMillis ? v.toMillis() : v || 0);

const wrapUser = (u) => u && { uid: u.uid, email: u.email, emailVerified: u.emailVerified };
export const currentUser = () => wrapUser(auth.currentUser);
export const onAuth = (cb) => onAuthStateChanged(auth, (u) => cb(wrapUser(u)));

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
    if (isMobile()) await signInWithRedirect(auth, provider);
    else await signInWithPopup(auth, provider);
  } catch (e) { throw friendly(e); }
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
export async function savePrivate(data) {
  await setDoc(doc(db, 'privates', me().uid), data);
}

export async function createPlan(plan, images) {
  const u = me();
  const prof = await getProfile(u.uid);
  if (!prof) throw new Error('請先設定 ID');
  const priv = await getPrivate();
  if (!priv?.address?.line) throw new Error('請先填寫收件地址');
  const ref = doc(collection(db, 'plans'));
  const b = writeBatch(db);
  b.set(ref, {
    ...plan, hostUid: u.uid, hostHandle: prof.handle, closed: false, createdAt: serverTimestamp(),
  });
  for (const [code, dataUrl] of Object.entries(images)) {
    b.set(doc(db, 'plans', ref.id, 'images', code), { dataUrl });
  }
  b.set(doc(db, 'plans', ref.id, 'addresses', u.uid), { ...priv.address, note: '' });
  await b.commit();
  return ref.id;
}

export async function getPlan(id) {
  const s = await getDoc(doc(db, 'plans', id));
  if (!s.exists()) return null;
  const d = s.data();
  return { ...d, id, createdAt: toMs(d.createdAt) };
}
export async function getPlanImages(id) {
  const s = await getDocs(collection(db, 'plans', id, 'images'));
  const out = {};
  s.forEach((d) => { out[d.id] = d.data().dataUrl; });
  return out;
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
  const plan = await getPlan(id);
  if (!plan) throw new Error('找不到這個計畫');
  if (plan.hostUid === u.uid) throw new Error('主揪不能報名自己的計畫');
  if (!styles.length) throw new Error('請至少選一款');
  // 兩個人同時搶同一號時，後送出的會被擋下，重新挑號再試
  for (let attempt = 0; attempt < 4; attempt++) {
    const taken = await listSlots(id);
    if (signupState(plan, taken) !== 'open') throw new Error('報名已截止');
    const picks = [];
    for (const code of styles) {
      const s = plan.styles.find((x) => x.code === code);
      const n = s && lowestFreeNumber(code, s.quantity, [...taken, ...picks]);
      if (!n) throw new Error(`${code} 款已經換完了`);
      picks.push(`${code}${n}`);
    }
    const b = writeBatch(db);
    b.set(doc(db, 'plans', id, 'entries', u.uid), {
      uid: u.uid, handle: prof.handle, picks, raincoat: !!raincoat, createdAt: serverTimestamp(),
    });
    for (const sid of picks) {
      const { code, n } = parseSlotId(sid);
      b.set(doc(db, 'plans', id, 'slots', sid), { uid: u.uid, code, n, idx: code.charCodeAt(0) - 65 });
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
  const b = writeBatch(db);
  for (const sid of entry.data().picks) b.delete(doc(db, 'plans', id, 'slots', sid));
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
  await updateDoc(doc(db, 'plans', id), { closed });
}

export async function listHosting(uid) {
  const s = await getDocs(query(collection(db, 'plans'), where('hostUid', '==', uid)));
  return s.docs.map((d) => ({ ...d.data(), id: d.id, createdAt: toMs(d.data().createdAt) }))
    .sort((a, b) => b.createdAt - a.createdAt);
}
export async function listJoined(uid) {
  const s = await getDocs(query(collection(db, 'users', uid, 'joined'), orderBy('joinedAt', 'desc')));
  const plans = await Promise.all(s.docs.map((d) => getPlan(d.id)));
  // 被主揪移除或已刪除的計畫不顯示
  const checks = await Promise.all(plans.map((p) => p && getDoc(doc(db, 'plans', p.id, 'entries', uid))));
  return plans.filter((p, i) => p && checks[i]?.exists());
}
