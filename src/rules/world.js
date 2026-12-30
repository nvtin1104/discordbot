import { vietnamDay } from './attendance.js';
import catalog from '../catalog/the-gioi.json' with { type: 'json' };

/** Các cấp có tên riêng của thế giới từ thấp đến cao, cấp 1 là phần tử đầu. Sau đó còn các cấp nối tiếp không giới hạn. */
export const WORLD_LEVELS = catalog.levels;
const { beyond } = catalog;

/** Tên, mốc linh khí, tốc độ và thưởng của một cấp thế giới (từ 1), kể cả các cấp nối tiếp. */
export function worldInfo(level) {
  if (level <= WORLD_LEVELS.length) return WORLD_LEVELS[level - 1];
  const last = WORLD_LEVELS.at(-1);
  const step = level - WORLD_LEVELS.length;
  return {
    name: `${beyond.name} tầng ${step}`,
    qi: Math.round(last.qi * beyond.growth ** step),
    speed: last.speed + beyond.speed * step,
    points: last.points + beyond.points * step,
    items: beyond.items,
  };
}

/** Cấp thế giới (từ 1) theo tổng linh khí cả máy chủ đã tu được. */
export function worldLevel(qi) {
  let level = WORLD_LEVELS.findLastIndex((item) => qi >= item.qi) + 1;
  while (level >= WORLD_LEVELS.length && qi >= worldInfo(level + 1).qi) level += 1;
  return level;
}

/** Năm thứ mấy của thế giới (từ 1), mỗi năm là `yearDays` ngày thật, sang năm lúc 0h giờ Việt Nam. `born` là lúc khai thiên. */
export function worldYear(born, now) {
  const day = (at) => Date.parse(vietnamDay(at)) / 86_400_000;
  return Math.max(0, Math.floor((day(now) - day(born)) / catalog.settings.yearDays)) + 1;
}

/** Hệ số nhân linh khí của một cấp thế giới. */
export const worldRate = (level) => 1 + worldInfo(level).speed / 100;
