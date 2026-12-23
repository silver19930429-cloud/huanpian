// 「開新計畫」的草稿：只存在這台裝置，不上傳。展示模式和正式模式共用。
// 文字存 localStorage（同步寫入，關掉分頁前一定存得到）；圖片比較大，存 IndexedDB。
const KEY = (uid) => `hp-draft-${uid}`;
const STORE = 'images';

let opening = null;
function openDb() {
  opening ||= new Promise((resolve, reject) => {
    const req = indexedDB.open('hp-drafts', 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => {
      req.result.onclose = () => { opening = null; }; // 瀏覽器自己關掉連線時，下次重開
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
  }).catch((e) => { opening = null; throw e; });
  return opening;
}
async function run(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}
const allOf = (uid) => IDBKeyRange.bound([uid], [uid, []]); // 這個人的每一張圖

/** 存文字欄位；存不進去（例如無痕模式、空間滿了）會丟錯 */
export function saveDraft(uid, data) {
  localStorage.setItem(KEY(uid), JSON.stringify({ ...data, savedAt: Date.now() }));
}

export function getDraft(uid) {
  try { return JSON.parse(localStorage.getItem(KEY(uid)) || 'null'); } catch { return null; }
}

export async function saveDraftImage(uid, styleKey, dataUrl) {
  await run('readwrite', (s) => s.put(dataUrl, [uid, styleKey]));
}
export async function deleteDraftImage(uid, styleKey) {
  await run('readwrite', (s) => s.delete([uid, styleKey]));
}
/** 讀不到圖就當作沒有，請使用者重選 */
export async function getDraftImage(uid, styleKey) {
  return (await run('readonly', (s) => s.get([uid, styleKey])).catch(() => null)) || null;
}

/** 送出或重新開始：文字和圖片一起清掉 */
export async function clearDraft(uid) {
  try { localStorage.removeItem(KEY(uid)); } catch { /* 不能用 localStorage 就沒有草稿 */ }
  await run('readwrite', (s) => s.delete(allOf(uid))).catch(() => {});
}
