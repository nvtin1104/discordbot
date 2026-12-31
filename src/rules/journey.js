import { config } from '../config.js';
import { fighter } from './combat.js';
import { luckOf } from './physiques.js';

export const ARMOR = ['vu_khi', 'ao', 'mu', 'giay', 'dai', 'ngoc'];

/** Tinh lực hiện có và lúc hồi đầy: { now, max, fullAt }. */
export function willOf(row, now) {
  const { will, willRealm, willTier, regenMs } = config.journey;
  const max = will + row.realm * willRealm + (row.best_tier - 1) * willTier + (row.will_bonus ?? 0);
  const back = Math.max(0, Math.floor((now - row.will_at) / regenMs));
  const used = Math.max(0, row.will_used - back);
  const at = used ? row.will_at + back * regenMs : now;
  return { now: max - used, used, at, max, fullAt: at + used * regenMs };
}

/** Hệ số thưởng khi nhiều người cùng online 1 phòng voice tu luyện và lịch luyện chung. */
export function coCultivateBonus(peers = 1) {
  const extra = Math.max(0, peers - 1);
  if (!extra) return { peers: 1, speed: 0, combat: 0, reward: 0, fortuneChance: 0, willGainChance: 0, gradeShift: 0 };
  const cfg = config.journey.coCultivate;
  return {
    peers,
    speed: Math.min(cfg.maxSpeedBonus, extra * cfg.speedPerPeer),
    combat: Math.min(cfg.maxCombatBonus, extra * cfg.combatPerPeer),
    reward: Math.min(cfg.maxRewardBonus, extra * cfg.rewardPerPeer),
    fortuneChance: cfg.fortuneChance,
    willGainChance: cfg.willGainChance,
    gradeShift: cfg.gradeShift,
  };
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
