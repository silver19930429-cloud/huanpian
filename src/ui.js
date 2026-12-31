// 小工具：建立 DOM、提示訊息、日期格式。

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

let toastTimer;
/** action：{ label, run }，提示右邊多一顆按鈕（例如「復原」），留久一點讓人來得及按 */
export function toast(msg, kind = 'info', action = null) {
  let el = document.getElementById('hp-toast');
  if (!el) {
    el = h('div', { id: 'hp-toast', role: 'status', 'aria-live': 'polite' });
    document.body.append(el);
  }
  el.replaceChildren(msg);
  if (action) {
    el.append(h('button', {
      type: 'button', class: 'hp-toast__btn',
      onclick: () => { el.classList.remove('is-shown'); action.run(); },
    }, action.label));
  }
  el.className = `hp-toast hp-toast--${kind}${action ? ' hp-toast--action' : ''} is-shown`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-shown'), action ? 7000 : 3200);
}

/**
 * 送出中：按鈕不能再按，文字換成「傳送中…」，超過 5 秒改說網路比較慢。
 * 回傳 done()：失敗時呼叫，把按鈕變回原樣。
 */
export function sending(btn, label = '傳送中…') {
  const before = btn.textContent;
  btn.disabled = true;
  btn.dataset.sending = '1';
  btn.textContent = label;
  const slow = setTimeout(() => { btn.textContent = '網路比較慢，還在試…'; }, 5000);
  return () => {
    clearTimeout(slow);
    delete btn.dataset.sending;
    btn.disabled = false;
    btn.textContent = before;
  };
}

export { fmtDate } from './logic/date.js';

export function todayStr(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 表單欄位：標籤＋輸入框＋說明 */
export function field(label, input, hint) {
  const id = input.id || `f-${Math.random().toString(36).slice(2, 8)}`;
  input.id = id;
  return h('div', { class: 'hp-field' },
    h('label', { for: id }, label),
    input,
    hint ? h('p', { class: 'hp-field__hint' }, hint) : null,
  );
}

/**
 * 送出後別人看得到、會發通知的表單用：真的按下按鈕才送出。
 * 瀏覽器預設在輸入框按 Enter（手機鍵盤的「前往」）就會送出整張表單，所以按鈕不用 submit，自己檢查必填再送。
 * 用法：onsubmit: onlyByButton(按鈕, async () => { … })
 */
export function onlyByButton(button, run) {
  button.type = 'button';
  button.addEventListener('click', () => { if (button.form.reportValidity()) run(); });
  return (e) => e.preventDefault();
}

/** 把使用者選的圖片縮小成 JPEG data URL（最長邊 1000px，盡量小於 600KB） */
export async function compressImage(file, maxSide = 1000) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('這個檔案不是圖片，或格式不支援'));
      i.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    for (const q of [0.8, 0.7, 0.6, 0.5, 0.4]) {
      const data = c.toDataURL('image/jpeg', q);
      if (data.length < 600_000) return data;
    }
    throw new Error('圖片太大，請換一張小一點的');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * 網站內建的確認視窗（取代瀏覽器的 confirm()，有些 App 內建瀏覽器會擋掉 confirm）。
 * message 可以是一段字，或好幾段（陣列）。回傳 Promise<boolean>。
 */
export function askConfirm(message, okLabel = '確定') {
  return new Promise((resolve) => {
    const done = (v) => { dlg.close(); dlg.remove(); resolve(v); };
    const dlg = h('dialog', { class: 'hp-dialog', onclose: () => resolve(false) },
      [message].flat().filter(Boolean).map((t) => h('p', {}, t)),
      h('div', { class: 'hp-row hp-dialog__actions' },
        h('button', { type: 'button', class: 'hp-btn', onclick: () => done(false) }, '取消'),
        h('button', { type: 'button', class: 'hp-btn hp-btn--danger', onclick: () => done(true) }, okLabel),
      ),
    );
    document.body.append(dlg);
    dlg.showModal();
  });
}
