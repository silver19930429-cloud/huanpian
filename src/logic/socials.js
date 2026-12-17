// 社群帳號：使用者自己選擇要公開哪些，顯示在 ID 旁邊。
export const PLATFORMS = [
  { id: 'ptt', label: 'PTT', url: null },
  { id: 'instagram', label: 'Instagram', url: (h) => `https://www.instagram.com/${h}` },
  { id: 'threads', label: 'Threads', url: (h) => `https://www.threads.net/@${h}` },
  { id: 'facebook', label: 'Facebook', url: (h) => `https://www.facebook.com/${h}` },
  { id: 'x', label: 'X', url: (h) => `https://x.com/${h}` },
  { id: 'dcard', label: 'Dcard', url: (h) => `https://www.dcard.tw/@${h}` },
  { id: 'line', label: 'LINE ID', url: null },
  { id: 'other', label: '其他', url: null },
];
export const MAX_SOCIALS = 8;
const byId = Object.fromEntries(PLATFORMS.map((p) => [p.id, p]));

/**
 * 整理使用者輸入的帳號：去掉 @、貼上的整串網址、前後空白。
 * 回傳 { handle } 或 { error }。
 */
export function normalizeSocial(platform, raw) {
  const p = byId[platform];
  if (!p) return { error: '請選擇平台' };
  let h = (raw || '').trim();
  if (!h) return { error: '請填帳號' };
  if (platform === 'other') {
    if (h.length > 40) return { error: '最多 40 個字' };
    return { handle: h };
  }
  h = h.replace(/^https?:\/\/[^/]+\/+/i, '').replace(/[?#].*$/, '').replace(/\/+$/, '').replace(/^@/, '');
  if (!/^[A-Za-z0-9._-]{1,40}$/.test(h)) return { error: `${p.label} 帳號只能有英文、數字和 . _ -` };
  return { handle: h };
}

/** 顯示用：{ label, text, href|null } */
export function socialView({ platform, handle }) {
  const p = byId[platform] || byId.other;
  return { label: p.label, text: platform === 'other' ? handle : `${p.label}：${handle}`, href: p.url ? p.url(handle) : null };
}

/** 只留合法、不重複的項目 */
export function cleanSocials(list) {
  const out = [];
  const seen = new Set();
  for (const s of list || []) {
    const r = normalizeSocial(s.platform, s.handle);
    if (r.error) continue;
    const key = `${s.platform}:${r.handle.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ platform: s.platform, handle: r.handle });
    if (out.length >= MAX_SOCIALS) break;
  }
  return out;
}
