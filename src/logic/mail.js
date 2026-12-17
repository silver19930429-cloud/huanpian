// email 通知的內容（伺服器寄信用；放在 logic 方便測試）
import { fmtDate } from './date.js';

export const NOTIFY_TYPES = {
  signup: '有人報名我開的計畫',
  sent: '對方寄出要給我的片',
  received: '對方收到我寄的片',
  remind: '期限快到、逾期、問我收到了沒（每天最多一封）',
};

/** 使用者的通知設定：沒設定就是全部開啟 */
export function wantsMail(priv, type) {
  return priv?.notify?.[type] !== false;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function layout(title, lines, url, button = '打開計畫') {
  const text = [...lines, '', `${button}：${url}`, '', '—— 幻片｜明信片交換收寄回報', '不想收這類通知？到網站的「個人資料」關掉。'].join('\n');
  const html = `<!doctype html><html><body style="margin:0;background:#f1e6e2;padding:24px 12px;font-family:'Noto Sans TC',sans-serif;color:#3b2f2c">
<div style="max-width:520px;margin:0 auto;background:#fbf7f2;border:1px solid #e2d3cc;border-top:8px solid #dbe7dc;border-radius:2px;padding:24px">
<h1 style="font-size:20px;margin:0 0 16px">${esc(title)}</h1>
${lines.map((l) => `<p style="margin:0 0 10px;line-height:1.7">${esc(l)}</p>`).join('')}
<p style="margin:20px 0"><a href="${esc(url)}" style="display:inline-block;background:#2f5d50;color:#fff;text-decoration:none;padding:10px 20px;border-radius:999px;font-weight:700">${esc(button)}</a></p>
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

/** 一件提醒的一句話 */
export function reminderLine(r) {
  const t = `「${r.planTitle}」`;
  if (r.kind === 'before') return `${t}${r.slot} 要寄給 ${r.peer}，寄出期限是 ${fmtDate(r.due)}，快到囉。`;
  if (r.kind === 'overdue') return `${t}${r.slot} 要寄給 ${r.peer}，已經過了寄出期限 ${fmtDate(r.due)}。${r.canDelay ? '來不及的話可以到網站按「延期 2 週」。' : '已經延期兩次了，請盡快寄出或聯絡對方。'}`;
  if (r.kind === 'askrecv') return `${t}${r.slot}：${r.peer} 在 ${fmtDate(r.sentAt)} 寄出了，你收到了嗎？收到的話到網站按「收到了」。`;
  if (r.kind === 'summary') return `${t}收到回報期限已過：共 ${r.total} 張，還有 ${r.unsent} 張沒寄出、${r.unreceived} 張寄出了但還沒收到。`;
  return '';
}

/** 每天的提醒合成一封信 */
export function buildDigest(items, url) {
  const title = `你有 ${items.length} 件明信片待辦`;
  return { subject: `【幻片】${title}`, ...layout(title, items.map(reminderLine), url, '打開幻片') };
}
