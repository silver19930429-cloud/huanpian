// 依設定選擇資料來源：展示模式（本機）或 Firebase。兩邊介面相同。
import { DEMO } from '../config.js';

export const store = DEMO ? await import('./local.js') : await import('./firebase.js');
