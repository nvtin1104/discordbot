import catalog from './catalog/the-gioi.json' with { type: 'json' };

/** Các cấp của thế giới từ thấp đến cao, cấp 1 là phần tử đầu. */
export const WORLD_LEVELS = catalog.levels;

/** Cấp thế giới (từ 1) theo tổng linh khí cả máy chủ đã tu được. */
export const worldLevel = (qi) => WORLD_LEVELS.findLastIndex((level) => qi >= level.qi) + 1;

/** Hệ số nhân linh khí của một cấp thế giới. */
export const worldRate = (level) => 1 + WORLD_LEVELS[level - 1].speed / 100;
