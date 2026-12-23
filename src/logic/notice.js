// 通知的內容（站內通知＋手機推播共用；放在 logic 方便測試）
import { fmtDate } from './date.js';
import { isWrite, isGift, backDays } from './slots.js';

/** 可以在個人資料裡個別關掉「推播」的通知種類（站內通知一律保留） */
export const NOTIFY_TYPES = {
  signup: '有人報名我開的計畫',
  sent: '對方寄出要給我的片',
  received: '對方收到我寄的片',
  sendby: '主揪改了寄出期限',
  deleted: '主揪刪除我報名的計畫',
  remind: '期限快到、逾期、問我收到了沒（每天最多一則）',
  news: '站長公告（新功能、維修通知）',
};

/** 使用者的推播設定：沒設定就是全部開啟 */
export function wantsPush(priv, type) {
  return priv?.notify?.[type] !== false;
}

/** 也會寄 Email 的通知種類（站長公告不寄信，免得一次寄給所有人超過每天的寄信額度） */
export const MAIL_TYPES = ['signup', 'sent', 'received', 'sendby', 'deleted', 'remind'];

/** 使用者的 Email 設定：沒設定就是全部開啟 */
export function wantsMail(priv, type) {
  return MAIL_TYPES.includes(type) && priv?.mail?.[type] !== false;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * 把一則通知 { title, body, url } 變成一封信 { subject, html, text }。
 * site：網站網址（例如 https://huanpian.tw），通知裡的 #/… 會接在後面。
 */
export function buildMail(notice, site) {
  const url = `${site.replace(/\/+$/, '')}/${notice.url || ''}`;
  const lines = String(notice.body || '').split('\n').filter(Boolean);
  const action = notice.action || '打開幻片';
  const text = [notice.title, '', ...lines, '', `${action}：${url}`, '', '—— 幻片｜明信片交換收寄回報', '不想收這類信？到網站的「個人資料 → 通知」關掉。'].join('\n');
  const html = `<!doctype html><html><body style="margin:0;background:#f1e6e2;padding:24px 12px;font-family:'Noto Sans TC',sans-serif;color:#3b2f2c">
<div style="max-width:520px;margin:0 auto;background:#fbf7f2;border:1px solid #e2d3cc;border-top:8px solid #dbe7dc;border-radius:2px;padding:24px">
<h1 style="font-size:20px;margin:0 0 16px">${esc(notice.title)}</h1>
${lines.map((l) => `<p style="margin:0 0 10px;line-height:1.7">${esc(l)}</p>`).join('\n')}
<p style="margin:20px 0"><a href="${esc(url)}" style="display:inline-block;background:#2f5d50;color:#fff;text-decoration:none;padding:12px 24px;border-radius:999px;font-weight:700">${esc(action)}</a></p>
<p style="margin:0;font-size:12px;color:#6e5d58">幻片｜明信片交換收寄回報。不想收這類信？到網站的「個人資料 → 通知」關掉。</p>
</div></body></html>`;
  return { subject: `【幻片】${notice.title}`, html, text };
}

/**
 * 組一則通知：{ title, body, url }。url 是站內路徑（#/…）。
 * signup：{ plan, who, slots }    給主揪
 * sent：{ plan, who, slots, date, cards } 給收件人；cards 是這次寄出的片（id），連結會直接打開「確認收到」
 * received：{ plan, who, slots, date, message } 給寄件人
 * sendby：{ plan, who, slots }    給還有片沒寄完的片友；plan 是改好日期之後的
 * deleted：{ plan, who, slots }   給報名的片友（計畫已經不在，連到「我的計畫」）
 * 回傳的 action 是信裡按鈕的字（沒有就用「打開幻片」）
 */
export function buildNotice(type, { plan, planId, who, slots, date, message, cards }) {
  const list = slots.join('、');
  const url = `#/p/${planId}`;
  if (type === 'signup') {
    return { title: `${who} 報名了「${plan.title}」`, body: `拿到的編號是 ${list}。對方的收件資料在收寄總表裡。`, url };
  }
  if (type === 'sent') {
    const recv = cards?.length ? `${url}?recv=${cards.join(',')}` : url;
    // 代寫片的空白片：提醒片友寄回期限從按「收到了」開始算
    const next = isWrite(plan) && cards?.some((c) => c.endsWith('-h2m'))
      ? `收到後先按「收到了」，再於 ${backDays(plan)} 天內寫好寄回。` : '收到後記得回報「收到了」，讓對方知道。';
    return { title: `${who} 已經寄出給你了`, body: `「${plan.title}」的 ${list}，在 ${fmtDate(date)} 寄出。${next}`, url: recv, action: '收到了，去回報' };
  }
  if (type === 'received') {
    const says = message ? `對方說：「${message}」` : '';
    return { title: `${who} 收到你的片了`, body: `「${plan.title}」的 ${list}，在 ${fmtDate(date)} 收到。${says}`, url };
  }
  if (type === 'sendby' && isWrite(plan)) {
    return { title: `「${plan.title}」的寄出期限改成 ${fmtDate(plan.sendBy)}`, body: `主揪 ${who} 會在 ${fmtDate(plan.sendBy)} 前寄出空白片給你，你的編號是 ${list}。\n收到後再開始算 ${backDays(plan)} 天的寄回期限。`, url };
  }
  if (type === 'sendby' && isGift(plan)) {
    return { title: `「${plan.title}」的寄出期限改成 ${fmtDate(plan.sendBy)}`, body: `主揪 ${who} 會在 ${fmtDate(plan.sendBy)} 前寄出要送你的片，你的編號是 ${list}。\n不用回寄，收到後按「收到了」就可以。`, url };
  }
  if (type === 'sendby') {
    return { title: `「${plan.title}」的寄出期限改成 ${fmtDate(plan.sendBy)}`, body: `主揪 ${who} 改了寄出期限，請在 ${fmtDate(plan.sendBy)} 前寄出。你的編號是 ${list}。\n按過「延期 2 週」的片，會從新的日期往後算。`, url };
  }
  if (type === 'deleted') {
    return { title: `「${plan.title}」已經被主揪刪除`, body: `主揪 ${who} 刪除了這個計畫，你的編號 ${list} 也一起取消了。\n${isGift(plan) ? '如果還在等主揪的片' : '如果你的片已經寄出，或還在等對方的片'}，請直接聯絡主揪。`, url: '#/mine' };
  }
  throw new Error(`unknown notice type ${type}`);
}

/** 一件提醒的一句話 */
export function reminderLine(r) {
  const t = `「${r.planTitle}」`;
  if (r.kind === 'before') return `${t}${r.slot} 要寄給 ${r.peer}，寄出期限是 ${fmtDate(r.due)}，快到囉。`;
  if (r.kind === 'overdue') return `${t}${r.slot} 要寄給 ${r.peer}，已經過了寄出期限 ${fmtDate(r.due)}。${r.canDelay ? '來不及的話可以按「延期 2 週」。' : '已經延期兩次了，請盡快寄出或聯絡對方。'}`;
  if (r.kind === 'askrecv') return `${t}${r.slot}：${r.peer} 在 ${fmtDate(r.sentAt)} 寄出了，你收到了嗎？收到的話按「收到了」。`;
  if (r.kind === 'summary') return `${t}收到回報期限已過：共 ${r.total} 張，還有 ${r.unsent} 張沒寄出、${r.unreceived} 張寄出了但還沒收到。`;
  return '';
}

/** 每天的提醒：一則通知，內文列出每件事；只有一個計畫時直接連到那個計畫 */
export function buildDigest(items) {
  const plans = [...new Set(items.map((i) => i.planId))];
  return {
    title: `你有 ${items.length} 件明信片待辦`,
    body: items.map(reminderLine).join('\n'),
    url: plans.length === 1 ? `#/p/${plans[0]}` : '#/notices',
  };
}
