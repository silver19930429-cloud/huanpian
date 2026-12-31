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

/** 一張片的代號：編號＋方向。h2m＝主揪寄給片友，m2h＝片友寄給主揪 */
export function cardId(slot, dir) { return `${slot}-${dir}`; }

/** 卡片狀態：沒有紀錄就是待寄出 */
export function cardStatus(cards, slot, dir) {
  return cards[cardId(slot, dir)]?.status || 'pending';
}

/**
 * 總表：每位片友一列；每個編號兩個方向（主揪→片友、片友→主揪）。
 * @param entries 報名名單
 * @param cards { [cardId]: { status, sentAt, receivedAt, ... } }
 */
export function buildOverview(entries, cards = {}) {
  return [...entries]
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
    .map((e) => ({
      uid: e.uid,
      handle: e.handle,
      raincoat: !!e.raincoat,
      picks: [...e.picks].sort(compareSlotIds).map((slot) => ({
        slot,
        hostToMember: cardStatus(cards, slot, 'h2m'),
        memberToHost: cardStatus(cards, slot, 'm2h'),
        h2m: cards[cardId(slot, 'h2m')] || null,
        m2h: cards[cardId(slot, 'm2h')] || null,
      })),
    }));
}

/**
 * 某人在這個計畫的待辦：要寄的、要收的。
 * 主揪：每個編號寄一張給片友、收一張。片友：自己的編號各寄一張給主揪、收一張。
 * 贈片只有主揪寄給片友這一個方向。
 * locked：代寫片裡，片友還沒收到空白片、現在還不能寄回的
 */
export function myCards(plan, entries, cards, uid) {
  const out = [];
  for (const e of entries) {
    const isHost = uid === plan.hostUid;
    if (!isHost && e.uid !== uid) continue;
    for (const slot of [...e.picks].sort(compareSlotIds)) {
      const sendDir = isHost ? 'h2m' : 'm2h';
      const recvDir = isHost ? 'm2h' : 'h2m';
      const peer = isHost ? { uid: e.uid, handle: e.handle, raincoat: !!e.raincoat } : { uid: plan.hostUid, handle: plan.hostHandle, raincoat: false };
      const dirs = cardDirs(plan);
      if (dirs.includes(sendDir)) out.push({ kind: 'send', id: cardId(slot, sendDir), slot, dir: sendDir, peer, raincoat: isHost && !!e.raincoat, card: cards[cardId(slot, sendDir)] || null, status: cardStatus(cards, slot, sendDir) });
      if (dirs.includes(recvDir)) out.push({ kind: 'receive', id: cardId(slot, recvDir), slot, dir: recvDir, peer, card: cards[cardId(slot, recvDir)] || null, status: cardStatus(cards, slot, recvDir) });
    }
  }
  return {
    toSend: out.filter((c) => c.kind === 'send' && c.status === 'pending' && !waitsForBlank(plan, cards, c.id)),
    locked: out.filter((c) => c.kind === 'send' && c.status === 'pending' && waitsForBlank(plan, cards, c.id)),
    sent: out.filter((c) => c.kind === 'send' && c.status !== 'pending'),
    toReceive: out.filter((c) => c.kind === 'receive' && c.status !== 'received'),
    received: out.filter((c) => c.kind === 'receive' && c.status === 'received'),
  };
}

/** 整個計畫的進度：共幾張、寄出幾張、收到幾張（贈片每個編號只有一張，所以要給 plan） */
export function planProgress(entries, cards, plan) {
  const total = entries.reduce((n, e) => n + e.picks.length * cardDirs(plan).length, 0);
  const vals = Object.values(cards);
  return {
    total,
    sent: vals.filter((c) => c.status === 'sent' || c.status === 'received').length,
    received: vals.filter((c) => c.status === 'received').length,
  };
}

/** 片友能不能取消報名：還沒有任何一張寄出或收到才可以 */
export function canCancel(entry, cards) {
  return !entry.picks.some((slot) => cards[cardId(slot, 'h2m')] || cards[cardId(slot, 'm2h')]);
}

export const STATUS_LABEL = { pending: '待寄出', sent: '已寄出', received: '已收到' };

/** 計畫完成：有人報名、而且每張片都已收到 */
export function planDone(entries, cards, plan) {
  const p = planProgress(entries, cards, plan);
  return p.total > 0 && p.received === p.total;
}

/**
 * 某人的地址在這個計畫裡還用不用得到（刪除收件資料時，用得到的要先留著，不然對方寄不出來）。
 * 還有片要寄給我、而且還沒收到（也沒標記可能遺失）就用得到；主揪在開放報名時也用得到。
 */
export function addressNeeded(plan, entries, cards, uid, now = new Date()) {
  const isHost = uid === plan.hostUid;
  const dir = isHost ? 'm2h' : 'h2m';
  if (!cardDirs(plan).includes(dir)) return false; // 贈片的主揪不用收片
  if (isHost && signupState(plan, entries.flatMap((e) => e.picks), now) === 'open') return true;
  return entries.filter((e) => isHost || e.uid === uid)
    .some((e) => e.picks.some((slot) => {
      const c = cards[cardId(slot, dir)];
      return c?.status !== 'received' && !c?.lost;
    }));
}

/** 刪除帳號的人，在已完成的計畫裡顯示的名字 */
export const ANON_HANDLE = '已離開的片友';

/** 某人在這個計畫裡還有片沒寄或沒收到（標記可能遺失的不算）：這時候不能刪除帳號 */
export function exchangeOpen(plan, entries, cards, uid) {
  return entries.filter((e) => uid === plan.hostUid || e.uid === uid)
    .some((e) => e.picks.some((slot) => cardDirs(plan).some((dir) => {
      const c = cards[cardId(slot, dir)];
      return c?.status !== 'received' && !c?.lost;
    })));
}

/** 收片相簿：所有已收到的片（有照片或留言的），新的在前 */
export function albumItems(entries, cards, plan) {
  const handle = Object.fromEntries(entries.map((e) => [e.uid, e.handle]));
  handle[plan.hostUid] = plan.hostHandle;
  return Object.values(cards)
    .filter((c) => c.status === 'received' && (c.receivedPhotoId || c.message))
    .map((c) => ({ slot: c.slot, dir: c.dir, from: handle[c.from] || '片友', to: handle[c.to] || '片友', date: c.receivedAt, photoId: c.receivedPhotoId, message: c.message }))
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || compareSlotIds(a.slot, b.slot));
}

/** 公開方式：public＝出現在「公開計畫」頁；private＝只有拿到連結的人看得到。舊計畫沒有這個欄位，當作私人。 */
export const VISIBILITY_LABEL = { public: '公開', private: '私人' };
export function isPublicPlan(plan) { return plan?.visibility === 'public'; }

/**
 * 「公開計畫」頁要列的：公開、而且現在還能報名的計畫，新開的在前。
 * @param plans 計畫列表
 * @param slotsByPlan { [planId]: 已被報走的編號 }
 */
export function openPublicPlans(plans, slotsByPlan, now = new Date()) {
  return plans
    .filter((p) => isPublicPlan(p) && signupState(p, slotsByPlan[p.id] || [], now) === 'open')
    .map((p) => ({ ...p, remaining: totalRemaining(p.styles, slotsByPlan[p.id] || []) }))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

/** 計畫完成日：最後一張片回報收到的日期（還沒完成就是 null） */
export function planDoneDate(entries, cards, plan) {
  if (!planDone(entries, cards, plan)) return null;
  return Object.values(cards).map((c) => c.receivedAt || '').sort().pop() || null;
}

/**
 * 「公開計畫」頁的另外兩區（只看公開的計畫）：
 * - ongoing 進行中：報名已滿或已截止、有人報名、還沒全部收到。新開的在前。
 *   status 是 'full'（額滿）或 'closed'（截止）。
 * - done 已完成：每張片都收到了，附 doneDate（最後一張收到的日期），最近完成的在前。
 * 「公開中」用 openPublicPlans。
 * @param plans 計畫列表
 * @param dataByPlan { [planId]: { slots: string[], entries, cards } }
 */
export function closedPublicPlans(plans, dataByPlan, now = new Date()) {
  const ongoing = [];
  const done = [];
  for (const p of plans) {
    if (!isPublicPlan(p)) continue;
    const d = dataByPlan[p.id] || {};
    const state = signupState(p, d.slots || [], now);
    if (state === 'open') continue;
    const entries = d.entries || [];
    const cards = d.cards || {};
    if (!entries.length) continue;
    const doneDate = planDoneDate(entries, cards, p);
    if (doneDate) done.push({ ...p, doneDate });
    else ongoing.push({ ...p, status: state });
  }
  ongoing.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  done.sort((a, b) => b.doneDate.localeCompare(a.doneDate) || (b.createdAt || 0) - (a.createdAt || 0));
  return { ongoing, done };
}

/**
 * 款式改名：只換 name，代號與數量照舊（編號已經發出去了，不能動）。
 * @param {{code:string, name?:string, quantity:number}[]} styles
 * @param {Record<string,string>} names 例如 { A: '聖誕樹款' }
 */
export function renameStyles(styles, names = {}) {
  return styles.map((s) => {
    const name = typeof names[s.code] === 'string' ? names[s.code].trim().slice(0, 40) : (s.name || '');
    return { code: s.code, name, quantity: s.quantity };
  });
}

/** 某款已經發出去的最大號碼；還沒有人拿就是 0（數量不能改得比它小） */
export function highestTaken(code, takenSlotIds) {
  return Math.max(0, ...takenSlotIds.map(parseSlotId).filter((p) => p && p.code === code).map((p) => p.n));
}

export const MAX_QUANTITY = 99;
export const MAX_STYLES = 10; // 改的話 firestore.rules 也要一起改

function checkQuantity(quantity) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) throw new Error(`數量要填 1～${MAX_QUANTITY}`);
}

/**
 * 新增款式要用的代號：接在留下來的最後一款後面（中間刪掉的代號不補，片友才不會搞混）。
 * @param {string[]} keptCodes 留下來的款式代號
 * @param {number} count 要新增幾款
 */
export function nextStyleCodes(keptCodes, count) {
  const last = Math.max(-1, ...keptCodes.map((c) => c.charCodeAt(0) - 65));
  if (last + count > 25) throw new Error('款式代號已經用到 Z，不能再新增了');
  return Array.from({ length: count }, (_, i) => styleCode(last + 1 + i));
}

/**
 * 主揪編輯款式：改名字和數量、刪除、新增。留下來的款式代號照舊（編號已經發出去了）。
 * 數量不能少於已經發出去的最大號碼；有人報名的款式不能刪。
 * @param {{ names?: Record<string,string>, quantities?: Record<string,number>, removed?: string[],
 *   added?: {code:string, name?:string, quantity:number}[] }} edits 沒列到的款式照舊；added 的代號用 nextStyleCodes 算
 * @param {string[]} takenSlotIds 已被報走的編號
 */
export function editStyles(styles, { names, quantities = {}, removed = [], added = [] }, takenSlotIds) {
  for (const code of removed) {
    if (highestTaken(code, takenSlotIds)) throw new Error(`${code} 款已經有人報名，不能刪除`);
  }
  const kept = styles.filter((s) => !removed.includes(s.code));
  const total = kept.length + added.length;
  if (total < 1) throw new Error('至少要一款');
  if (total > MAX_STYLES) throw new Error(`最多 ${MAX_STYLES} 款`);
  // 代號對不上＝編輯的時候計畫被另一個視窗改過
  const codes = nextStyleCodes(kept.map((s) => s.code), added.length);
  if (added.some((s, i) => s.code !== codes[i])) throw new Error('計畫剛剛被改過，請重新整理後再編輯');
  const edited = renameStyles(kept, names).map((s) => {
    const quantity = quantities[s.code] ?? s.quantity;
    if (quantity === s.quantity) return s;
    checkQuantity(quantity);
    const top = highestTaken(s.code, takenSlotIds);
    if (quantity < top) throw new Error(`${s.code} 款已經發到 ${s.code}${top}，數量不能少於 ${top} 張`);
    return { ...s, quantity };
  });
  added.forEach((s) => checkQuantity(s.quantity));
  return [...edited, ...renameStyles(added, Object.fromEntries(added.map((s) => [s.code, s.name || ''])))];
}

/**
 * 玩法，一個計畫一種（舊計畫沒有這欄＝指定款式）：
 * - styles 指定款式：看圖選款
 * - blind 盲片交換：不放圖、收到才知道是哪張
 * - same 同片交換：雙方互寄同一款
 * - write 代寫片：主揪先寄空白片，片友收到後寫好寄回；寄回期限從收到那天起算
 * - gift 贈片：主揪寄給片友，片友不用回寄，按「收到了」就完成
 */
export const PLAN_KINDS = ['styles', 'blind', 'same', 'write', 'gift'];
export const KIND_LABEL = { styles: '指定款式', blind: '盲片交換', same: '同片交換', write: '代寫片', gift: '贈片' };
export const BACK_DAYS = 14; // 代寫片的寄回天數，主揪開計畫時可以改（1～60）
export const MAX_BACK_DAYS = 60;
export function planKind(plan) {
  return PLAN_KINDS.includes(plan?.kind) ? plan.kind : 'styles';
}
/** 這個類別可以選的玩法：同片交換、代寫片只有明信片有 */
export function kindsFor(category) {
  return category === 'postcard' ? PLAN_KINDS : ['styles', 'blind', 'gift'];
}
/** 依玩法篩選；kind 是 'all' 或不認得的值就全部回傳 */
export function filterByKind(plans, kind) {
  return PLAN_KINDS.includes(kind) ? plans.filter((p) => planKind(p) === kind) : plans;
}
export function isGift(plan) { return planKind(plan) === 'gift'; }
/** 每個編號要寄的方向：一般是雙方各寄一張，贈片只有主揪寄給片友 */
export function cardDirs(plan) { return isGift(plan) ? ['h2m'] : ['h2m', 'm2h']; }
export function isWrite(plan) { return planKind(plan) === 'write'; }
export function backDays(plan) { return plan?.backDays || BACK_DAYS; }
/** 代寫片：片友要寄回的這張，還在等主揪的空白片（片友還沒按「收到了」），所以還不能寄、也不算期限 */
export function waitsForBlank(plan, cards, cid) {
  if (!isWrite(plan) || !cid.endsWith('-m2h')) return false;
  return cards?.[cid.replace(/m2h$/, 'h2m')]?.status !== 'received';
}
/**
 * 收件人能不能撤回「已收到」：按錯時可以退回。
 * 代寫片的片友已經把這張寄回去了，就代表真的收到，不能撤回。
 */
export function canUndoReceived(plan, cards, cid) {
  if (cards?.[cid]?.status !== 'received') return false;
  return !(isWrite(plan) && cid.endsWith('-h2m') && cards[cid.replace(/h2m$/, 'm2h')]);
}
export function isBlind(plan) {
  return plan?.kind === 'blind';
}

/** 計畫類別：明信片、卡片、信件交換。舊計畫沒有這欄＝明信片 */
export const CATEGORIES = ['postcard', 'card', 'letter'];
export const CATEGORY_LABEL = { postcard: '明信片', card: '卡片', letter: '信件' };
/** 片子的叫法（表單、圖說用）：明信片／卡片／信 */
export const CATEGORY_NOUN = { postcard: '明信片', card: '卡片', letter: '信' };
export const CATEGORY_EN = { postcard: 'Postcard', card: 'Card', letter: 'Letter' };
export function planCategory(plan) {
  return CATEGORIES.includes(plan?.category) ? plan.category : 'postcard';
}
/** 依類別篩選；cat 是 'all' 或不認得的值就全部回傳 */
export function filterByCategory(plans, cat) {
  return CATEGORIES.includes(cat) ? plans.filter((p) => planCategory(p) === cat) : plans;
}

/**
 * 「我的計畫」卡片上的待辦摘要。
 * - toSend：還沒寄的張數；overdue：其中已過期限的張數（dueOf(cardId) 回傳期限 yyyy-mm-dd）
 * - toConfirm：對方已寄出、等我按「收到了」的張數
 * - waiting：對方還沒寄的張數
 * - done：整個計畫每張都收到了；empty：還沒有人報名
 * - hasTodo：有要我動手的事（要寄或要按收到）
 */
export function myTodo(plan, entries, cards, uid, { dueOf = () => plan.sendBy, today = '' } = {}) {
  const m = myCards(plan, entries, cards, uid);
  const toSend = m.toSend.length;
  const overdue = today ? m.toSend.filter((c) => today > dueOf(c.id)).length : 0;
  const toConfirm = m.toReceive.filter((c) => c.status === 'sent').length;
  return {
    toSend, overdue, toConfirm,
    waiting: m.toReceive.length - toConfirm,
    done: planDone(entries, cards, plan),
    empty: !entries.length,
    hasTodo: toSend + toConfirm > 0,
  };
}
