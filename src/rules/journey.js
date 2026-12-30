import { config } from '../config.js';
import { fighter } from './combat.js';
import { luckOf } from './physiques.js';

export const ARMOR = ['vu_khi', 'ao', 'mu', 'giay', 'dai', 'ngoc'];

/** Tinh lực hiện có và lúc hồi đầy: { now, max, fullAt }. */
export function willOf(row, now) {
  const { will, willRealm, willTier, regenMs } = config.journey;
  const max = will + row.realm * willRealm + (row.best_tier - 1) * willTier;
  const back = Math.max(0, Math.floor((now - row.will_at) / regenMs));
  const used = Math.max(0, row.will_used - back);
  const at = used ? row.will_at + back * regenMs : now;
  return { now: max - used, used, at, max, fullAt: at + used * regenMs };
}

/** Các cột cần đổi khi tốn thêm tinh lực, không xuống dưới 0. */
export function tired(row, amount, now) {
  const { used, at, max } = willOf(row, now);
  return { will_used: Math.min(max, used + amount), will_at: at };
}

/** Tỉ lệ chạy thoát: tốc đánh (giày, công pháp) và khí vận giúp chạy dễ hơn. */
export const fleeChance = (row, kind, now) => {
  const { kinds, luckFlee, maxFlee } = config.journey;
  return Math.min(kinds[kind].flee + (fighter(row, now).haste - 100) / 100 + luckOf(row) * luckFlee, maxFlee);
};
