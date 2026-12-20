// 讀 Firebase 設定。沒有設定（或網址帶 ?demo=1）就用「展示模式」：資料只存在這台瀏覽器。
const env = import.meta.env;
const read = (k) => (env[k] || '').trim(); // 貼上時多的空白、換行自動去掉

export const firebaseConfig = {
  apiKey: read('VITE_FIREBASE_API_KEY'),
  authDomain: read('VITE_FIREBASE_AUTH_DOMAIN'),
  projectId: read('VITE_FIREBASE_PROJECT_ID'),
  appId: read('VITE_FIREBASE_APP_ID'),
};

const forcedDemo = new URLSearchParams(location.search).has('demo');
export const DEMO = forcedDemo || !firebaseConfig.apiKey || !firebaseConfig.projectId;

/** 贊助連結（頁尾小字「贊助幻片」）。留空就不顯示 */
export const SPONSOR_URL = 'https://portaly.cc/Duoduo0429/support';
