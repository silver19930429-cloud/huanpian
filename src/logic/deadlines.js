// 期限、延期、可能遺失、自動提醒：規則照 PTT 板規（延期每張最多 2 次、每次 2 週；寄出 1 個月沒收到算可能遺失）
import { addDays, daysBetween } from './date.js';
import { cardId, cardDirs, compareSlotIds, isWrite, backDays, waitsForBlank, MAX_BACK_DAYS } from './slots.js';

export const MAX_DELAYS = 2;
export const DELAY_DAYS = 14;
export const ASK_RECEIVED_AFTER = 14; // 寄出滿 2 週還沒回報收到 → 問收件人
export const LOST_AFTER = 30; // 寄出滿 1 個月 → 可以標記可能遺失
export const REMIND_BEFORE = 2; // 期限前 2 天提醒

export function delayCount(delays, cid) { return delays?.[cid]?.count || 0; }

/**
 * 這張片的寄出期限（含延期）。
 * 代寫片的寄回期限從片友收到空白片那天起算；還沒收到就沒有期限（null）。
 */
export function dueDate(plan, delays, cid, cards) {
  if (waitsForBlank(plan, cards, cid)) return null;
  const back = isWrite(plan) && cid.endsWith('-m2h');
  const base = back ? addDays(cards[cid.replace(/m2h$/, 'h2m')].receivedAt, backDays(plan)) : plan.sendBy;
  return addDays(base, DELAY_DAYS * delayCount(delays, cid));
}

/**
 * 主揪改寄出期限：可以提前或延後，但不能改成過去的日期，也不能早於報名截止日。
 * 沒有改就不檢查（期限已經過了的計畫，還是可以改別的內容）。
 */
export function checkSendBy(plan, next, today) {
  if (next === plan.sendBy) return;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(next || '')) throw new Error('請選寄出期限');
  if (next < today) throw new Error('寄出期限不能選過去的日期');
  if (plan.signupCloseDate && next < plan.signupCloseDate) throw new Error('寄出期限不能早於報名截止日');
}

/** 主揪改代寫片的寄回天數：還沒人報名時隨便改；有人報名後只能加長，免得片友突然逾期 */
export function checkBackDays(plan, next, hasEntries) {
  if (next === backDays(plan)) return;
  if (!isWrite(plan)) throw new Error('只有代寫片有寄回天數');
  if (!Number.isInteger(next) || next < 1 || next > MAX_BACK_DAYS) throw new Error(`寄回天數要填 1～${MAX_BACK_DAYS}`);
  if (hasEntries && next < backDays(plan)) throw new Error('已經有人報名，寄回天數只能加長');
}

/** 這位片友和主揪之間還有片沒寄出：改寄出期限時才需要通知（代寫片的寄出期限只管主揪那張） */
export function stillSending(entry, cards, plan) {
  const dirs = isWrite(plan) ? ['h2m'] : cardDirs(plan);
  return entry.picks.some((slot) => dirs.some((dir) => !cards[cardId(slot, dir)]));
}

/**
 * 畫面上顯示的狀態：waiting（代寫片，等空白片）/ pending / overdue / sent / lost / received
 */
export function displayStatus(plan, card, delays, cid, today, cards) {
  if (!card) {
    const due = dueDate(plan, delays, cid, cards);
    if (!due) return 'waiting';
    return today > due ? 'overdue' : 'pending';
  }
  if (card.status === 'received') return 'received';
  return card.lost ? 'lost' : 'sent';
}

export const DISPLAY_LABEL = { waiting: '等收到片', pending: '待寄出', overdue: '逾期', sent: '已寄出', lost: '可能遺失', received: '已收到' };

export function canDelay(card, delays, cid) { return !card && delayCount(delays, cid) < MAX_DELAYS; }

/** 寄出滿一個月還沒收到，雙方都可以標記「可能遺失」 */
export function canMarkLost(card, today) {
  return !!card && card.status === 'sent' && !card.lost && !!card.sentAt && daysBetween(card.sentAt, today) >= LOST_AFTER;
}

/**
 * 一個計畫今天要寄的提醒。每項有 key（同一件事只提醒一次）。
 * @returns [{ to, kind: 'before'|'overdue'|'askrecv'|'summary', key, slot, peer, due, ... }]
 */
export function computeReminders({ planId, plan, entries, cards, delays, today }) {
  const out = [];
  const all = [];
  for (const e of entries) {
    for (const slot of [...e.picks].sort(compareSlotIds)) {
      for (const dir of cardDirs(plan)) {
        const cid = cardId(slot, dir);
        const from = dir === 'h2m' ? plan.hostUid : e.uid;
        const to = dir === 'h2m' ? e.uid : plan.hostUid;
        const peerOf = (u) => (u === plan.hostUid ? plan.hostHandle : e.handle);
        all.push({ cid, slot, dir, from, to, card: cards[cid] || null, peerOf });
      }
    }
  }
  if (!all.length || all.every((c) => c.card?.status === 'received')) return out;

  for (const c of all) {
    if (!c.card) {
      const due = dueDate(plan, delays, c.cid, cards);
      if (!due) continue; // 代寫片：還沒收到空白片，不用催
      const left = daysBetween(today, due);
      if (left >= 0 && left <= REMIND_BEFORE) out.push({ to: c.from, kind: 'before', key: `before-${c.cid}-${due}`, slot: c.slot, peer: c.peerOf(c.to), due });
      else if (left < 0) out.push({ to: c.from, kind: 'overdue', key: `overdue-${c.cid}-${due}`, slot: c.slot, peer: c.peerOf(c.to), due, canDelay: delayCount(delays, c.cid) < MAX_DELAYS });
    } else if (c.card.status === 'sent' && !c.card.lost && c.card.sentAt && daysBetween(c.card.sentAt, today) >= ASK_RECEIVED_AFTER) {
      out.push({ to: c.to, kind: 'askrecv', key: `askrecv-${c.cid}`, slot: c.slot, peer: c.peerOf(c.from), sentAt: c.card.sentAt });
    }
  }

  // 收到回報期限也過了：給主揪一封總結
  // 代寫片要多等片友寫好寄回、主揪再收到的時間
  const receive = plan.receiveWithinDays || 30;
  const end = addDays(plan.sendBy, isWrite(plan) ? receive * 2 + backDays(plan) : receive);
  if (today > end) {
    const unsent = all.filter((c) => !c.card).length;
    const unreceived = all.filter((c) => c.card && c.card.status !== 'received').length;
    out.push({ to: plan.hostUid, kind: 'summary', key: `summary-${planId}`, unsent, unreceived, total: all.length });
  }
  return out;
}
