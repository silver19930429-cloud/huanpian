/** 判斷使用者在哪種瀏覽器裡，決定「加到主畫面」要顯示哪一種步驟 */
export function a2hEnv(ua = navigator.userAgent) {
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && (globalThis.navigator?.maxTouchPoints || 0) > 1);
  if (/\bLine\//i.test(ua)) return 'line';
  if (/FBAN|FBAV|FB_IAB|Instagram|Threads|Barcelona/i.test(ua)) return 'inapp';
  if (ios) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}
