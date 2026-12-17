// 手機推播：這台裝置訂閱推播，訂閱資料存在 users/{uid}/pushSubs，伺服器用它送通知。
// iPhone 要先「加到主畫面」、從主畫面打開才能開推播（iOS 16.4 以後）。
import { store } from './store/index.js';
import { a2hInstalled } from './a2h.js';
import { VAPID_PUBLIC_KEY } from './logic/pushKey.js';

const isIos = () => /iPhone|iPad|iPod/i.test(navigator.userAgent);
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/**
 * 這台裝置的推播狀態：
 * demo（展示模式）| need-install（iPhone 還沒從主畫面打開）| unsupported | denied（被封鎖）| off | on
 */
export async function pushState() {
  if (store.isDemo) return 'demo';
  if (isIos() && !a2hInstalled()) return 'need-install';
  if (!supported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

function keyBytes(b64) {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
async function subId(endpoint) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  return [...new Uint8Array(hash)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function registerSw() {
  if (store.isDemo || !('serviceWorker' in navigator)) return null;
  return navigator.serviceWorker.register('./sw.js').catch((e) => { console.warn('sw', e?.message); return null; });
}

/** 開啟推播（要在按鈕的點擊裡呼叫，瀏覽器才會跳出允許視窗） */
export async function enablePush() {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error(perm === 'denied' ? '通知被封鎖了，要到瀏覽器或手機設定裡允許幻片的通知' : '沒有允許通知');
  const reg = (await registerSw()) && (await navigator.serviceWorker.ready);
  if (!reg) throw new Error('這個瀏覽器不能開推播');
  const sub = (await reg.pushManager.getSubscription())
    || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) }));
  const json = sub.toJSON();
  await store.savePushSub(await subId(json.endpoint), {
    endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth }, at: Date.now(),
  });
}

export async function disablePush() {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await store.deletePushSub(await subId(sub.endpoint)).catch(() => {});
  await sub.unsubscribe();
}
