import catalog from '../catalog/danh-vong.json' with { type: 'json' };
import { number } from '../format.js';
import { attributeBonus } from './attributes.js';
import { flyingSwordEffect } from './gear.js';

export const RENOWN = catalog.renown;
export const MIND = catalog.mind;

/** Bậc đang có: { level (từ 0), next (điểm cần cho bậc sau, null nếu đã cao nhất), name, ... }. */
function rankOf(levels, points = 0) {
  const level = levels.findLastIndex((item) => points >= item.points);
  return { ...levels[level], level, next: levels[level + 1]?.points ?? null };
}
/** Bậc danh vọng: thêm `discount` (% giảm giá) và `luck` (% dễ gặp cơ duyên, thương nhân). */
export const renownOf = (row) => rankOf(RENOWN.levels, row.danh_vong);
/** Bậc tâm tính: thêm `speed` (% tốc độ tu luyện) và `chance` (% tỉ lệ đột phá). */
export const mindOf = (row) => rankOf(MIND.levels, row.tam_tinh);

/** Giá một món sau khi giảm theo danh vọng. */
export const priceFor = (row, price) => Math.ceil(price * (1 - renownOf(row).discount / 100));
/** Hệ số tỉ lệ gặp cơ duyên và thương nhân theo danh vọng. */
export const luckRate = (row) => (1 + renownOf(row).luck / 100) * (1 + attributeBonus(row, 'fortuneRate') + flyingSwordEffect(row, 'luck'));

const pointsText = (points, next) => (next === null ? number(points) : `${number(points)}/${number(next)}`);
export function renownText(row) {
  const { name, next, discount, luck } = renownOf(row);
  return `${name} (${pointsText(row.danh_vong, next)}): giảm ${discount}% giá, +${luck}% cơ duyên`;
}
export function mindText(row) {
  const { name, next, speed, chance } = mindOf(row);
  return `${name} (${pointsText(row.tam_tinh, next)}): +${speed}% tu luyện, +${chance}% đột phá`;
}
