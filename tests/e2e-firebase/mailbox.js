// 測試時伺服器不真的寄信，而是把信寫進這個檔案
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';

export const MAILBOX = join(tmpdir(), 'huanpian-mails.jsonl');

export async function readMails() {
  try { return (await readFile(MAILBOX, 'utf8')).trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; }
}
