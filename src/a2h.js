// 加到裝置主畫面（做法同「教練點點名」）：
// 能直接安裝的瀏覽器（Android Chrome、電腦 Chrome/Edge）跳出安裝視窗；
// iPhone、LINE、FB/IG 內建瀏覽器則顯示圖解步驟。
import { h, toast } from './ui.js';
import { a2hEnv } from './logic/a2hEnv.js';

let installEvt = null;
let openDlg = null;

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvt = e;
  if (openDlg) showA2h(); // 步驟視窗開著時換成「一鍵安裝」
});
window.addEventListener('appinstalled', () => {
  installEvt = null;
  closeDlg();
  toast('已加到主畫面，之後點「幻片」圖示就能打開');
  document.querySelectorAll('[data-a2h]').forEach((b) => { b.hidden = true; });
});

export function a2hInstalled() {
  return !!(window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true);
}

const svg = (paths, label) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  el.setAttribute('viewBox', '0 0 24 24');
  el.setAttribute('class', 'hp-a2h__ic');
  el.setAttribute('fill', 'none');
  el.setAttribute('stroke', 'currentColor');
  el.setAttribute('stroke-width', '2');
  el.setAttribute('stroke-linecap', 'round');
  el.setAttribute('stroke-linejoin', 'round');
  if (label) { el.setAttribute('role', 'img'); el.setAttribute('aria-label', label); } else el.setAttribute('aria-hidden', 'true');
  el.innerHTML = paths;
  return el;
};
const shareIcon = () => svg('<path d="M12 15V3"/><path d="m7 8 5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>', '分享');
const plusIcon = () => svg('<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8M8 12h8"/>');
const key = (t) => h('span', { class: 'hp-a2h__key' }, t);
const steps = (...items) => h('ol', { class: 'hp-a2h__steps' }, items.map((x) => h('li', {}, h('span', {}, x))));

function appPreview(env) {
  return h('div', { class: 'hp-a2h__app' },
    h('img', { src: './icon-192-v2.png', alt: '', width: 56, height: 56 }),
    h('div', {},
      h('strong', {}, '幻片'),
      h('p', { class: 'hp-muted' }, `加好後，${env === 'desktop' ? '電腦桌面' : '手機主畫面'}會多一個貓咪圖示，點一下就直接打開，不用再找網址。`)),
  );
}

const btn = (label, onclick, primary = false) => h('button', { type: 'button', class: `hp-btn${primary ? ' hp-btn--primary' : ''}`, onclick }, label);
const okRow = () => h('div', { class: 'hp-row hp-dialog__actions' }, btn('知道了', closeDlg, true));

function content(env) {
  const app = appPreview(env);
  if (env === 'line') {
    const u = new URL(location.href);
    u.searchParams.set('openExternalBrowser', '1');
    u.searchParams.set('addhome', '1');
    return [h('h2', {}, '先用手機瀏覽器打開'), app,
      h('p', {}, 'LINE 裡面沒辦法加到主畫面。按下面的按鈕，會改用 Safari 或 Chrome 打開，打開後照著畫面上的步驟做就好。'),
      h('div', { class: 'hp-row hp-dialog__actions' },
        btn('先不用', closeDlg),
        h('a', { class: 'hp-btn hp-btn--primary', href: u.href }, '用瀏覽器打開'))];
  }
  if (env === 'inapp') {
    return [h('h2', {}, '先用手機瀏覽器打開'), app,
      h('p', {}, '這個 App 裡面沒辦法加到主畫面，要先換到 Safari 或 Chrome：'),
      steps(['點右上角的 ', key('⋯')], '選「用瀏覽器開啟」或「在 Safari 中開啟」', '打開後，再按一次「加到裝置主畫面」'),
      okRow()];
  }
  if (installEvt) {
    return [h('h2', {}, '加到裝置主畫面'), app,
      h('div', { class: 'hp-row hp-dialog__actions' }, btn('先不用', closeDlg), btn('加到主畫面', install, true))];
  }
  if (env === 'ios') {
    const otherBrowser = /CriOS|FxiOS|EdgiOS/i.test(navigator.userAgent);
    return [h('h2', {}, '加到 iPhone 主畫面'), app,
      steps([`點${otherBrowser ? '網址列右邊' : '畫面下方（或網址列旁）'}的「分享」`, shareIcon()],
        ['往下滑，點「加入主畫面」', plusIcon()],
        '點右上角的「加入」，就完成了'),
      h('p', { class: 'hp-muted' }, '第一次從主畫面打開時，要再登入一次（iPhone 會把它當成另一個 App）。'),
      okRow()];
  }
  if (env === 'android') {
    return [h('h2', {}, '加到手機主畫面'), app,
      steps(['點右上角的 ', key('⋮'), ' 選單'], '點「加到主畫面」或「安裝應用程式」', '再按一次「安裝」或「新增」，就完成了'),
      okRow()];
  }
  return [h('h2', {}, '做成電腦上的小工具'), app,
    steps(['點 Chrome 右上角的 ', key('⋮'), ' 選單'],
      '往下找「投放、儲存及分享」，點「安裝網頁為應用程式」（Edge 是「應用程式」→「將此網站安裝為應用程式」）',
      '按「安裝」，桌面和開始選單就會出現「幻片」'),
    h('p', { class: 'hp-muted' }, '如果選單裡只有「建立捷徑」：點它、勾「以視窗開啟」再按「建立」，效果一樣。'),
    h('p', { class: 'hp-muted' }, '手機上用：用手機打開這個網址，再按一次這顆按鈕，會告訴你怎麼加。'),
    okRow()];
}

function closeDlg() {
  if (!openDlg) return;
  const d = openDlg;
  openDlg = null;
  d.close();
  d.remove();
}

export function showA2h() {
  if (a2hInstalled()) { toast('你現在就是從主畫面打開的，已經加好了'); return; }
  const env = a2hEnv();
  if (openDlg) { openDlg.replaceChildren(...content(env)); return; }
  const dlg = h('dialog', { class: 'hp-dialog hp-a2h', 'aria-label': '加到裝置主畫面', onclose: () => { if (openDlg === dlg) { openDlg = null; dlg.remove(); } } }, content(env));
  document.body.append(dlg);
  openDlg = dlg;
  dlg.showModal();
}

async function install() {
  const e = installEvt;
  if (!e) { showA2h(); return; }
  installEvt = null;
  closeDlg();
  try {
    e.prompt();
    const r = await e.userChoice;
    if (r?.outcome === 'dismissed') toast('沒關係，之後想加再按一次');
  } catch { showA2h(); }
}

/** 「加到裝置主畫面」按鈕；已經從主畫面打開就不顯示 */
export function a2hButton(extraClass = '') {
  return h('button', {
    type: 'button', class: `hp-btn ${extraClass}`.trim(), 'data-a2h': '', hidden: a2hInstalled(), onclick: showA2h,
  }, '加到裝置主畫面');
}

/** 從 LINE 改用瀏覽器打開時網址會帶 addhome=1，打開後直接顯示步驟 */
export function handleAddHomeParam() {
  const u = new URL(location.href);
  if (u.searchParams.get('addhome') !== '1') return;
  u.searchParams.delete('addhome');
  u.searchParams.delete('openExternalBrowser');
  history.replaceState(null, '', u.pathname + u.search + u.hash);
  setTimeout(showA2h, 800);
}
