import catalog from './catalog/danh-vong.json' with { type: 'json' };
import { number } from './format.js';

export const RENOWN = catalog.renown;
export const MIND = catalog.mind;

/** Bậc đang có: { level (từ 0), next (điểm cần cho bậc sau, null nếu đã cao nhất), name, ... }. */
function rankOf(levels, points = 0) {
  const level = levels.findLastIndex((item) => points >= item.points);
  return { ...levels[level], level, next: levels[level + 1]?.points ?? null };
}
/** Bậc danh vọng: thêm `discount` (% giảm giá) và `luck` (% dễ gặp cơ duyên, thương nhân). */
export const renownOf = (row) => rankOf(RENOWN.levels, row.danh_vong);
/** Bậc tâm tính: thêm `speed` (% tốc độ tu luyện) và `exp` (% thuần thục). */
export const mindOf = (row) => rankOf(MIND.levels, row.tam_tinh);

/** Giá một món sau khi giảm theo danh vọng. */
export const priceFor = (row, price) => Math.ceil(price * (1 - renownOf(row).discount / 100));
/** Hệ số tỉ lệ gặp cơ duyên và thương nhân theo danh vọng. */
export const luckRate = (row) => 1 + renownOf(row).luck / 100;

/** Thuần thục sau khi cộng theo tâm tính. Phần lẻ thành tỉ lệ được thêm 1. */
export function mindful(row, exp, random) {
  const extra = (exp * mindOf(row).exp) / 100;
  const whole = Math.floor(extra);
  return exp + whole + (extra > whole && random() < extra - whole ? 1 : 0);
}

const pointsText = (points, next) => (next === null ? number(points) : `${number(points)}/${number(next)}`);
export function renownText(row) {
  const { name, next, discount, luck } = renownOf(row);
  return `${name} (${pointsText(row.danh_vong, next)}): giảm ${discount}% giá, +${luck}% cơ duyên`;
}
export function mindText(row) {
  const { name, next, speed, exp } = mindOf(row);
  return `${name} (${pointsText(row.tam_tinh, next)}): +${speed}% tu luyện, +${exp}% thuần thục`;
}
