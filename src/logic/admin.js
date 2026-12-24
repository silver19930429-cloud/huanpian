// 意見回饋與站長公告：檢查內容、組通知文字（前端、伺服器、展示模式共用）

export const FEEDBACK_MAX = 1000;
/** 沒登入的人送的意見回饋，全站一天最多幾則（擋洗版） */
export const GUEST_FEEDBACK_DAILY = 50;
/** 沒登入的人送的回饋，站長看到的名字 */
export const GUEST_NAME = '沒登入的訪客';
export const NEWS_TITLE_MAX = 40;
export const NEWS_BODY_MAX = 500;

/** 意見回饋內容：去掉前後空白，不能空白、不能太長。回傳整理好的文字 */
export function checkFeedback(text) {
  const t = String(text ?? '').trim();
  if (!t) throw new Error('請先寫下你的意見');
  if (t.length > FEEDBACK_MAX) throw new Error(`最多 ${FEEDBACK_MAX} 個字`);
  return t;
}

/** 站長公告：標題和內容都要有，各有字數上限 */
export function checkNews({ title, body } = {}) {
  const t = String(title ?? '').trim();
  const b = String(body ?? '').trim();
  if (!t) throw new Error('請填公告標題');
  if (!b) throw new Error('請填公告內容');
  if (t.length > NEWS_TITLE_MAX) throw new Error(`標題最多 ${NEWS_TITLE_MAX} 個字`);
  if (b.length > NEWS_BODY_MAX) throw new Error(`內容最多 ${NEWS_BODY_MAX} 個字`);
  return { title: t, body: b };
}

/** 有人送意見回饋時，給站長的通知 */
export function feedbackNotice({ who, text }) {
  const short = text.length > 80 ? `${text.slice(0, 80)}…` : text;
  return { title: `${who} 送來一則意見回饋`, body: short, url: '#/admin' };
}

/** 站長公告：每位使用者收到的通知 */
export function newsNotice({ title, body }) {
  return { title: `站長公告：${title}`, body, url: '#/notices' };
}
