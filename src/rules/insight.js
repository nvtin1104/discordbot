import { config } from '../config.js';
import { attributeBonus } from './attributes.js';
import { number } from '../format.js';
import { ITEMS, itemLabel } from './items.js';

/** Các loại đan ngộ tính, từ thấp đến cao. Khóa cũng là tên cột lưu số viên đã dùng cả đời. */
export const INSIGHT_PILLS = Object.keys(ITEMS).filter((key) => ITEMS[key].use?.insight);

/** Phần thuần thục thêm nhờ ngộ tính. */
export const learnBonus = (row) => row.ngo_tinh * config.stats.learn + attributeBonus(row, 'learn');
/** Thuần thục sau khi cộng theo ngộ tính. Phần lẻ thành tỉ lệ được thêm 1. */
export function enlightened(row, exp, random) {
  const total = Math.round(exp * (1 + learnBonus(row)) * 1e6) / 1e6;
  const whole = Math.floor(total);
  return whole + (total > whole && random() < total - whole ? 1 : 0);
}

/** Số viên đã dùng của các loại đan ngộ tính. */
export const insightText = (row) =>
  INSIGHT_PILLS.map((key) => `${itemLabel(key)} ${number(row[key])}/${ITEMS[key].use.limit}`).join(', ');
