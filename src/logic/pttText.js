// 產生可以直接貼到 PTT 的文字
import { fmtDate } from './date.js';
import { planKind, isWrite, isGift, cardDirs, backDays, planCategory, CATEGORY_LABEL } from './slots.js';

/** 玩法說明一行；指定款式不用特別寫 */
const KIND_LINE = {
  blind: '盲片交換：不放圖，收到才知道是哪一張！',
  same: '同片交換：雙方互寄同一款，手上有這款才能報名。',
  write: '代寫片：我寄空白片給你，你寫好再寄回來。',
  gift: '贈片：我寄給你，不用回寄，收到後按「收到了」就好。',
};
const swapWord = (plan) => (isGift(plan) ? '贈送' : '交換');
const backLine = (plan) => `收到空白片後 ${backDays(plan)} 天內寫好寄回`;

export function pttPostText(plan, url) {
  const lines = [];
  lines.push(`[${swapWord(plan)}] ${plan.title}`, '', `類別：${CATEGORY_LABEL[planCategory(plan)]}${swapWord(plan)}`, '');
  const kindLine = KIND_LINE[planKind(plan)];
  if (kindLine) lines.push(kindLine, '');
  if (plan.description) lines.push(plan.description, '');
  lines.push('【我提供的】');
  for (const s of plan.styles) {
    lines.push(`${s.code}1~${s.code}${s.quantity}${s.name ? ` ${s.name}` : ''}`);
  }
  lines.push('');
  if (isWrite(plan) && plan.prompt) lines.push('【想請你寫】', plan.prompt, '');
  if (plan.accepts) lines.push('【想收到】', plan.accepts, '');
  if (plan.rejects) lines.push('【婉拒】', plan.rejects, '');
  lines.push('【時間】');
  lines.push(plan.signupCloseDate ? `報名截止：${fmtDate(plan.signupCloseDate)}` : '報名：額滿為止');
  if (isWrite(plan)) lines.push(`主揪寄出空白片：${fmtDate(plan.sendBy)} 前`, `片友寄回：${backLine(plan)}`);
  else lines.push(`寄出期限：${fmtDate(plan.sendBy)} 前`);
  lines.push('');
  lines.push('【報名、地址、收寄回報都在這裡】', url, '');
  lines.push('不用推文報數，也不用站內信給地址～');
  return lines.join('\n');
}

// IG、Threads、FB 等一般社群用的短版分享文字
export function socialShareText(plan, url) {
  const styles = plan.styles.map((s) => `${s.code} 款 ${s.quantity} 張`).join('、');
  const lines = [`【${CATEGORY_LABEL[planCategory(plan)]}${swapWord(plan)}】${plan.title}`];
  const kindLine = KIND_LINE[planKind(plan)];
  if (kindLine) lines.push(kindLine);
  if (isWrite(plan) && plan.prompt) lines.push(`想請你寫：${plan.prompt.replace(/\s+/g, ' ')}`);
  lines.push(`提供 ${styles}`);
  lines.push(plan.signupCloseDate ? `報名到 ${fmtDate(plan.signupCloseDate)}，${fmtDate(plan.sendBy)} 前寄出` : `額滿為止，${fmtDate(plan.sendBy)} 前寄出`);
  if (isWrite(plan)) lines.push(backLine(plan));
  if (plan.rejects) lines.push(`婉拒：${plan.rejects.replace(/\s+/g, ' ')}`);
  lines.push('', `報名、地址、收寄回報都在這裡：${url}`);
  return lines.join('\n');
}

/**
 * 收寄回報文字：主揪貼回 PTT 原文用。每個編號一行，兩個方向各寫狀態。
 * @param rows buildOverview(entries, cards) 的結果
 * @param shown (slot, dir, card) => 'pending'|'overdue'|'sent'|'lost'|'received'
 */
export function pttReportText(plan, rows, shown, today, url) {
  const word = (st, card) => {
    if (st === 'received') return `${fmtDate(card.receivedAt)}收`;
    if (st === 'sent') return `${fmtDate(card.sentAt)}寄`;
    if (st === 'lost') return `${fmtDate(card.sentAt)}寄(可能遺失)`;
    if (st === 'overdue') return '逾期';
    return '未寄';
  };
  const dirs = cardDirs(plan); // 贈片只有主揪→片友
  const head = { h2m: `${plan.hostHandle}→片友`, m2h: `片友→${plan.hostHandle}` };
  const lines = [`【收寄回報】${plan.title}`, `更新：${fmtDate(today)}`, '', `編號 ID  ${dirs.map((d) => head[d]).join(' / ')}`];
  let total = 0; let done = 0;
  for (const r of rows) {
    for (const p of r.picks) {
      const st = dirs.map((d) => shown(p.slot, d, p[d]));
      total += st.length; done += st.filter((x) => x === 'received').length;
      lines.push(`${p.slot} ${r.handle}  ${st.map((x, i) => word(x, p[dirs[i]])).join(' / ')}`);
    }
  }
  if (!total) lines.push('（還沒有人報名）');
  lines.push('', `已收到 ${done} / ${total} 張`, '', `詳細狀態：${url}`);
  return lines.join('\n');
}
