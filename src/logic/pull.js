// 下拉重新整理的距離計算（純函式，方便測試）。
// 手指往下拉的距離會打折（越拉越重），拉超過 THRESHOLD 放開才重新整理。
export const THRESHOLD = 70; // 指示圈要被拉下來的距離（px）
export const MAX = 110;      // 指示圈最多拉到這裡

/** 手指移動 dy（px）→ 指示圈實際下移的距離 */
export function pullDistance(dy) {
  if (!(dy > 0)) return 0;
  return Math.min(MAX, dy * 0.5);
}

/** 目前狀態：'idle'（還沒拉）、'pull'（拉不夠）、'ready'（放開就重新整理） */
export function pullState(distance) {
  if (distance <= 0) return 'idle';
  return distance >= THRESHOLD ? 'ready' : 'pull';
}
