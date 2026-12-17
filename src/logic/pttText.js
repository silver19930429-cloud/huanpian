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
