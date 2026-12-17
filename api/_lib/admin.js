// firebase-admin 與推播工具（伺服器端用）
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { appendFile } from 'node:fs/promises';
import { setVapidDetails, sendNotification } from 'web-push';
import { VAPID_PUBLIC_KEY } from '../../src/logic/pushKey.js';

const env = (k) => (process.env[k] || '').trim();

export function admin() {
  if (!getApps().length) {
    if (env('FIRESTORE_EMULATOR_HOST')) {
      initializeApp({ projectId: env('GCLOUD_PROJECT') || 'demo-huanpian' });
    } else {
      const raw = env('FIREBASE_SERVICE_ACCOUNT');
      if (!raw) throw Object.assign(new Error('no-service-account'), { status: 500 });
      initializeApp({ credential: cert(JSON.parse(raw)) });
    }
  }
  return { db: getFirestore(), auth: getAuth(), serverTime: () => FieldValue.serverTimestamp() };
}

/**
 * 送一則推播到一台裝置。回傳 'ok' | 'gone'（裝置取消訂閱了，要刪掉）。
 * 有 PUSH_DRY_RUN（檔案路徑）時只寫進檔案，測試用。
 */
export async function sendPush(sub, payload) {
  const dry = env('PUSH_DRY_RUN');
  if (dry) {
    await appendFile(dry, JSON.stringify({ endpoint: sub.endpoint, ...payload }) + '\n');
    return 'ok';
  }
  const priv = env('VAPID_PRIVATE_KEY');
  if (!priv) throw Object.assign(new Error('no-vapid-key'), { status: 500 });
  setVapidDetails(env('VAPID_SUBJECT') || 'https://huanpian.vercel.app', VAPID_PUBLIC_KEY, priv);
  try {
    await sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify(payload), { TTL: 86400 });
    return 'ok';
  } catch (err) {
    if (err.statusCode === 404 || err.statusCode === 410) return 'gone';
    throw err;
  }
}
