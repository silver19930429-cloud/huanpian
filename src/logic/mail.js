// email 通知的內容（伺服器寄信用；放在 logic 方便測試）
import { fmtDate } from './date.js';

export const NOTIFY_TYPES = {
  signup: '有人報名我開的計畫',
  sent: '對方寄出要給我的片',
  received: '對方收到我寄的片',
};

/** 使用者的通知設定：沒設定就是全部開啟 */
export function wantsMail(priv, type) {
  return priv?.notify?.[type] !== false;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function layout(title, lines, url) {
  const text = [...lines, '', `打開計畫：${url}`, '', '—— 幻片｜明信片交換收寄回報', '不想收這類通知？到網站的「個人資料」關掉。'].join('\n');
  const html = `<!doctype html><html><body style="margin:0;background:#f1e6e2;padding:24px 12px;font-family:'Noto Sans TC',sans-serif;color:#3b2f2c">
<div style="max-width:520px;margin:0 auto;background:#fbf7f2;border:1px solid #e2d3cc;border-top:8px solid #dbe7dc;border-radius:2px;padding:24px">
<h1 style="font-size:20px;margin:0 0 16px">${esc(title)}</h1>
${lines.map((l) => `<p style="margin:0 0 10px;line-height:1.7">${esc(l)}</p>`).join('')}
<p style="margin:20px 0"><a href="${esc(url)}" style="display:inline-block;background:#2f5d50;color:#fff;text-decoration:none;padding:10px 20px;border-radius:999px;font-weight:700">打開計畫</a></p>
<p style="margin:0;font-size:12px;color:#6e5d58">幻片｜明信片交換收寄回報。不想收這類通知？到網站的「個人資料」關掉。</p>
</div></body></html>`;
  return { text, html };
}

/**
 * 組一封信。
 * signup：{ plan, who, slots }    寄給主揪
 * sent：{ plan, who, slots, date } 寄給收件人
 * received：{ plan, who, slots, date, message } 寄給寄件人
 */
export function buildMail(type, { plan, who, slots, date, message }, url) {
  const list = slots.join('、');
  if (type === 'signup') {
    const title = `${who} 報名了「${plan.title}」`;
    return { subject: `【幻片】${title}：${list}`, ...layout(title, [`${who} 報名了你開的「${plan.title}」，拿到的編號是 ${list}。`, '對方的收件資料在網站的收寄總表裡，按「看地址」就看得到。'], url) };
  }
  if (type === 'sent') {
    const title = `${who} 已經寄出給你了`;
    return { subject: `【幻片】${title}（${list}）`, ...layout(title, [`「${plan.title}」的 ${list}，${who} 在 ${fmtDate(date)} 寄出了。`, '收到後記得到網站按「收到了」，拍張照讓對方知道。'], url) };
  }
  if (type === 'received') {
    const title = `${who} 收到你的片了`;
    const lines = [`「${plan.title}」的 ${list}，${who} 在 ${fmtDate(date)} 收到了。`];
    if (message) lines.push(`對方說：「${message}」`);
    return { subject: `【幻片】${title}（${list}）`, ...layout(title, lines, url) };
  }
  throw new Error(`unknown mail type ${type}`);
}
