// 純邏輯：編號、剩餘數量、ID 檢查。所有畫面都呼叫這裡，避免各算各的。

/** 款式代號：A、B、C… */
export function styleCode(index) {
  return String.fromCharCode(65 + index);
}

/** 解析 "A12" → { code: 'A', n: 12 } */
export function parseSlotId(id) {
  const m = /^([A-Z])(\d+)$/.exec(id || '');
  return m ? { code: m[1], n: Number(m[2]) } : null;
}

/**
 * 每款剩幾張。
 * @param {{code:string, quantity:number}[]} styles
 * @param {string[]} takenSlotIds 已被報走的編號，例如 ['A1','B2']
 */
export function remainingByStyle(styles, takenSlotIds) {
  const taken = {};
  for (const id of takenSlotIds) {
    const p = parseSlotId(id);
    if (p) taken[p.code] = (taken[p.code] || 0) + 1;
  }
  const out = {};
  for (const s of styles) out[s.code] = Math.max(0, s.quantity - (taken[s.code] || 0));
  return out;
}

/** 全部款式加起來還剩幾張 */
export function totalRemaining(styles, takenSlotIds) {
  return Object.values(remainingByStyle(styles, takenSlotIds)).reduce((a, b) => a + b, 0);
}

/**
 * 某款最小的空號；沒有就回 null。
 * 有人取消後，空出來的號碼會先被下一位拿到。
 */
export function lowestFreeNumber(code, quantity, takenSlotIds) {
  const used = new Set(
    takenSlotIds.map(parseSlotId).filter((p) => p && p.code === code).map((p) => p.n),
  );
  for (let n = 1; n <= quantity; n++) if (!used.has(n)) return n;
  return null;
}

/** 計畫現在能不能報名：'open' | 'full' | 'closed'(主揪手動或過了日期) */
export function signupState(plan, takenSlotIds, now = new Date()) {
  if (plan.closed) return 'closed';
  if (plan.signupCloseDate && now > endOfDay(plan.signupCloseDate)) return 'closed';
  if (totalRemaining(plan.styles, takenSlotIds) === 0) return 'full';
  return 'open';
}

function endOfDay(yyyyMmDd) {
  const [y, m, d] = yyyyMmDd.split('-').map(Number);
  return new Date(y, m - 1, d, 23, 59, 59, 999);
}

/** ID 規則：英數字與底線，2–20 字，跟 PTT ID 相容 */
export function validateHandle(handle) {
  const h = (handle || '').trim();
  if (h.length < 2) return '至少要 2 個字';
  if (h.length > 20) return '最多 20 個字';
  if (!/^[A-Za-z0-9_]+$/.test(h)) return '只能用英文字母、數字和底線（_）';
  return null;
}

/** 依編號排序：A1, A2, …, A10, B1 */
export function compareSlotIds(a, b) {
  const pa = parseSlotId(a), pb = parseSlotId(b);
  if (!pa || !pb) return String(a).localeCompare(String(b));
  return pa.code === pb.code ? pa.n - pb.n : pa.code.localeCompare(pb.code);
}

/**
 * 總表：每位片友一列；每個編號兩個方向（主揪→片友、片友→主揪）。
 * 第 1 階只有「待寄出」，第 2 階會加上已寄出／已收到。
 */
export function buildOverview(entries) {
  return [...entries]
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
    .map((e) => ({
      uid: e.uid,
      handle: e.handle,
      raincoat: !!e.raincoat,
      picks: [...e.picks].sort(compareSlotIds).map((slot) => ({
        slot,
        hostToMember: 'pending',
        memberToHost: 'pending',
      })),
    }));
}

export const STATUS_LABEL = { pending: '待寄出', sent: '已寄出', received: '已收到' };
