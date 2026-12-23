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
  setVapidDetails(env('VAPID_SUBJECT') || siteUrl(), VAPID_PUBLIC_KEY, priv);
  try {
    await sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify(payload), { TTL: 86400 });
    return 'ok';
  } catch (err) {
    if (err.statusCode === 404 || err.statusCode === 410) return 'gone';
    throw err;
  }
}

/** 網站網址（信裡的連結用） */
export function siteUrl() {
  return env('SITE_URL') || 'https://huanpian.tw';
}

/** 有設定寄信嗎？測試（MAIL_DRY_RUN）或有 RESEND_API_KEY 才寄 */
export function mailEnabled() {
  return Boolean(env('MAIL_DRY_RUN') || env('RESEND_API_KEY'));
}

/** 寄信：有 MAIL_DRY_RUN（檔案路徑）時只寫進檔案，測試用；正式環境用 Resend */
export async function sendMail({ to, subject, html, text }, retries = 3) {
  const dry = env('MAIL_DRY_RUN');
  if (dry) {
    await appendFile(dry, JSON.stringify({ to, subject, text }) + '\n');
    return;
  }
  const key = env('RESEND_API_KEY');
  const from = env('MAIL_FROM') || '幻片 <notify@huanpian.tw>';
  if (!key) throw Object.assign(new Error('no-mail-config'), { status: 500 });
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject, html, text }),
  });
  if (res.status === 429 && retries > 0) { // 一次寄很多封會超過每秒上限，等一下再寄
    await new Promise((r) => setTimeout(r, 1000));
    return sendMail({ to, subject, html, text }, retries - 1);
  }
  if (!res.ok) throw Object.assign(new Error(`resend-${res.status}`), { status: 502 });
}

/** 找某人的 email：只寄給驗證過的信箱（Google 登入的一定驗證過） */
export function emailLookup(auth) {
  return async (uid) => {
    const u = await auth.getUser(uid).catch(() => null);
    return u?.email && u.emailVerified ? u.email : null;
  };
}

/** 給 deliverNotice 的寄信設定；沒設定寄信就回傳空物件（只做站內通知＋推播） */
export function mailDeps(auth) {
  return mailEnabled() ? { mail: sendMail, emailOf: emailLookup(auth), site: siteUrl() } : {};
}
