// 通知對方：呼叫伺服器送站內通知和推播。送不出去不影響網站操作（展示模式不送）。
import { store } from './store/index.js';

export async function notify(type, planId, extra = {}) {
  try {
    const token = await store.idToken();
    if (!token) return;
    const res = await fetch('/api/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ type, planId, ...extra }),
    });
    if (!res.ok) console.warn('notify failed', res.status, await res.text().catch(() => ''));
  } catch (err) {
    console.warn('notify failed', err?.message);
  }
}
