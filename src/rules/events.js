import { config } from '../config.js';
import { luckOf } from './physiques.js';

/** Loại sự kiện nhóm. Khóa cũng là tên mục trong config. */
export const EVENT_KINDS = ['drop', 'secretRealm', 'raid', 'cave', 'legacy', 'body', 'trial', 'mentor'];
/** Sự kiện mà mỗi người tự thử riêng, có thể thất bại. */
export const TRIAL_KINDS = ['cave', 'legacy', 'body', 'trial', 'mentor'];

/** Tỉ lệ thành công của một người trong một sự kiện thuộc TRIAL_KINDS. */
export function trialChance(row, kind) {
  const { chance, stat, statChance, maxChance } = config[kind];
  return Math.min(maxChance, chance + (stat === 'khi_van' ? luckOf(row) : row[stat]) * statChance);
}

/** Hệ số nhân quỹ thưởng chung của bí cảnh và tập kích theo số người: đông thì quỹ lớn hơn nhưng phần mỗi người vẫn giảm nhẹ. */
export const crowdRate = (count) => Math.max(count, 1) ** config.world.crowd;
