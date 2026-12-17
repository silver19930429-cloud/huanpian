// 產生可以直接貼到 PTT 的文字
import { fmtDate } from './date.js';

export function pttPostText(plan, url) {
  const lines = [];
  lines.push(`[交換] ${plan.title}`, '');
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
  const lines = [`【明信片交換】${plan.title}`];
  lines.push(`提供 ${styles}`);
  lines.push(plan.signupCloseDate ? `報名到 ${fmtDate(plan.signupCloseDate)}，${fmtDate(plan.sendBy)} 前寄出` : `額滿為止，${fmtDate(plan.sendBy)} 前寄出`);
  if (plan.rejects) lines.push(`婉拒：${plan.rejects.replace(/\s+/g, ' ')}`);
  lines.push('', `報名、地址、收寄回報都在這裡：${url}`);
  return lines.join('\n');
}
