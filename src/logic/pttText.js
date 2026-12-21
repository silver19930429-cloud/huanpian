// 產生可以直接貼到 PTT 的文字
import { fmtDate } from './date.js';
import { isBlind, planCategory, CATEGORY_LABEL } from './slots.js';

const BLIND_LINE = '盲片交換：不放圖，收到才知道是哪一張！';

export function pttPostText(plan, url) {
  const lines = [];
  lines.push(`[交換] ${plan.title}`, '', `類別：${CATEGORY_LABEL[planCategory(plan)]}交換`, '');
  if (isBlind(plan)) lines.push(BLIND_LINE, '');
  if (plan.description) lines.push(plan.description, '');
  lines.push('【我提供的】');
  for (const s of plan.styles) {
    lines.push(`${s.code}1~${s.code}${s.quantity}${s.name ? ` ${s.name}` : ''}`);
  }
  lines.push('');
  if (plan.accepts) lines.push('【想收到】', plan.accepts, '');
  if (plan.rejects) lines.push('【婉拒】', plan.rejects, '');
  lines.push('【時間】');
  lines.push(plan.signupCloseDate ? `報名截止：${fmtDate(plan.signupCloseDate)}` : '報名：額滿為止');
  lines.push(`寄出期限：${fmtDate(plan.sendBy)} 前`);
  lines.push('');
  lines.push('【報名、地址、收寄回報都在這裡】', url, '');
  lines.push('不用推文報數，也不用站內信給地址～');
  return lines.join('\n');
}

// IG、Threads、FB 等一般社群用的短版分享文字
export function socialShareText(plan, url) {
  const styles = plan.styles.map((s) => `${s.code} 款 ${s.quantity} 張`).join('、');
  const lines = [`【${CATEGORY_LABEL[planCategory(plan)]}交換】${plan.title}`];
  if (isBlind(plan)) lines.push(BLIND_LINE);
  lines.push(`提供 ${styles}`);
  lines.push(plan.signupCloseDate ? `報名到 ${fmtDate(plan.signupCloseDate)}，${fmtDate(plan.sendBy)} 前寄出` : `額滿為止，${fmtDate(plan.sendBy)} 前寄出`);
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
  const lines = [`【收寄回報】${plan.title}`, `更新：${fmtDate(today)}`, '', `編號 ID  ${plan.hostHandle}→片友 / 片友→${plan.hostHandle}`];
  let total = 0; let done = 0;
  for (const r of rows) {
    for (const p of r.picks) {
      const a = shown(p.slot, 'h2m', p.h2m);
      const b = shown(p.slot, 'm2h', p.m2h);
      total += 2; done += (a === 'received') + (b === 'received');
      lines.push(`${p.slot} ${r.handle}  ${word(a, p.h2m)} / ${word(b, p.m2h)}`);
    }
  }
  if (!total) lines.push('（還沒有人報名）');
  lines.push('', `已收到 ${done} / ${total} 張`, '', `詳細狀態：${url}`);
  return lines.join('\n');
}
