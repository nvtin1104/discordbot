import { config } from './config.js';

/** XP cần để từ level n lên level n + 1. */
export const xpForNext = (level) => 5 * level ** 2 + 50 * level + 100;

/** Đổi tổng XP thành level, XP đã có trong level đó và XP cần để lên tiếp. */
export function levelFromXp(xp) {
  let level = 0;
  let current = xp;
  while (current >= xpForNext(level)) {
    current -= xpForNext(level);
    level += 1;
  }
  return { level, current, needed: xpForNext(level) };
}

/** Điểm thưởng cho mọi level vừa vượt qua. */
export function levelReward(before, after) {
  let points = 0;
  for (let level = before + 1; level <= after; level += 1) points += level * config.levelUpPoints;
  return points;
}
