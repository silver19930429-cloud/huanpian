// firebase-admin 與寄信工具（伺服器端用）
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { appendFile } from 'node:fs/promises';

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
  return { db: getFirestore(), auth: getAuth() };
}

/** 寄信：有 MAIL_DRY_RUN（檔案路徑）時只寫進檔案，測試用 */
export async function sendMail({ to, subject, html, text, attachments }) {
  const dry = env('MAIL_DRY_RUN');
  if (dry) {
    await appendFile(dry, JSON.stringify({ to, subject, text, attachments: (attachments || []).map((a) => a.filename) }) + '\n');
    return;
  }
  const key = env('RESEND_API_KEY');
  const from = env('MAIL_FROM');
  if (!key || !from) throw Object.assign(new Error('no-mail-config'), { status: 500 });
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject, html, text, attachments }),
  });
  if (!res.ok) throw Object.assign(new Error(`resend-${res.status}`), { status: 502 });
}
