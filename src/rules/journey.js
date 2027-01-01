import { config } from '../config.js';
import { attributeBonus } from './attributes.js';
import { fighter } from './combat.js';
import { flyingSwordEffect } from './gear.js';
import { luckOf } from './physiques.js';

export const ARMOR = ['vu_khi', 'phi_kiem', 'ao', 'mu', 'giay', 'dai', 'ngoc'];

/** Tinh lực hiện có và lúc hồi đầy: { now, max, fullAt }. */
export function willOf(row, now) {
  const { will, willRealm, willTier } = config.journey;
  const regenMs = Math.max(1, Math.ceil(config.journey.regenMs / (1 + attributeBonus(row, 'willRegen') + flyingSwordEffect(row, 'willRegen'))));
  const max =
    will +
    row.realm * willRealm +
    (row.best_tier - 1) * willTier +
    (row.will_bonus ?? 0) +
    attributeBonus(row, 'maxWill') +
    Math.round(flyingSwordEffect(row, 'maxWill'));
  const back = Math.max(0, Math.floor((now - row.will_at) / regenMs));
  const used = Math.max(0, row.will_used - back);
  const at = used ? row.will_at + back * regenMs : now;
  return { now: max - used, used, at, max, fullAt: at + used * regenMs };
}

/** Chi phí tinh lực của một chuyến lịch luyện, giữ tối thiểu 1. */
export const journeyCost = (row) =>
  Math.max(1, Math.round(config.journey.cost * (1 - Math.min(0.85, attributeBonus(row, 'journeyCost') + flyingSwordEffect(row, 'journeyCost')))));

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

/** Tỉ lệ chạy thoát: tốc đánh (giày, công pháp), phi kiếm và khí vận giúp chạy dễ hơn. */
export const fleeChance = (row, kind, now) => {
  const { kinds, luckFlee, maxFlee } = config.journey;
  return Math.min(kinds[kind].flee + (fighter(row, now).haste - 100) / 100 + luckOf(row) * luckFlee + flyingSwordEffect(row, 'flee'), maxFlee);
};
