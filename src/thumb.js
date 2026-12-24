// 公開計畫列表用的小縮圖：原圖一張可能好幾百 KB，列表只顯示手機螢幕寬度的一小格，另存一份小的。
const SIDE = 400; // 手機螢幕很細，要比畫面上的格子大 2～3 倍才清楚

/** 把款式圖（data URL）縮成小縮圖；做不出來就丟錯，呼叫的人改用原圖 */
export async function makeThumb(dataUrl) {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const scale = Math.min(1, SIDE / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * scale));
  c.height = Math.max(1, Math.round(img.height * scale));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.75);
}
