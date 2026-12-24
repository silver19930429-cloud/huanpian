// 字體樣式檔很大（中文字體切成很多片），放到背景載入：畫面先用手機內建字體顯示，字體到了再換上。
// 要獨立成一個檔案並在 main.js 最前面載入，才不會排在 Firebase 後面。
import('./fonts.js').catch((e) => console.warn('fonts', e?.message));
