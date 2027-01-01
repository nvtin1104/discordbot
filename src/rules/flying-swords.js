import catalog from '../catalog/phi-kiem.json' with { type: 'json' };
import { config } from '../config.js';
import { number } from '../format.js';
import { TECHNIQUES } from './techniques.js';
import { spiritOf } from './weapons.js';

/** 6 bậc Phi Kiếm từ Phàm Kiếm đến Thần Kiếm. */
export const FLYING_SWORD_RANKS = catalog.ranks;
/** 9 thuộc tính Phi Kiếm. */
export const FLYING_SWORD_ELEMENTS = Object.keys(catalog.elements);
/** 10 chỉ số ẩn của Phi Kiếm. */
export const HIDDEN_STATS = catalog.hiddenStats;

export const flyingSwordKey = (element, realm) => `pk_${element}_${realm}`;

const entry = (sword) => [
  sword.key,
  {
    ...sword,
    rank: catalog.rankByRealm[sword.realm],
    forgeRank: catalog.forgeRankByRealm[sword.realm],
  },
];

/** Mọi Phi Kiếm: khóa -> { key, name, element, realm, rank, forgeRank, unique, hidden?, hiddenName? }. */
export const FLYING_SWORDS = Object.fromEntries([
  ...FLYING_SWORD_ELEMENTS.flatMap((element) =>
    catalog.names[element].map((name, realm) =>
      entry({ key: flyingSwordKey(element, realm), name: `${name} Phi Kiếm`, element, realm, unique: false }),
    ),
  ),
  ...Object.entries(catalog.uniques).map(([key, sword]) => entry({ key, ...sword, unique: true })),
]);

export const isFlyingSword = (key) => Object.hasOwn(FLYING_SWORDS, key);
export const flyingSwordRankOf = (model) => FLYING_SWORD_RANKS[FLYING_SWORDS[model].rank];
export const isRareSwordElement = (element) => Boolean(catalog.elements[element]?.parent);

export const flyingSwordElementLabel = (element) => {
  const info = catalog.elements[element];
  return element === 'vo' ? `${info.emoji} Vô hệ` : `${info.emoji} Hệ ${info.name}`;
};

/** Phi Kiếm cùng hệ với công pháp chủ tu (dị hệ tính theo hệ gốc). */
export function flyingSwordResonates(row, model) {
  const { element } = FLYING_SWORDS[model];
  const parent = catalog.elements[element]?.parent ?? element;
  return (TECHNIQUES[row.technique].element ?? 'vo') === parent;
}

const spiritRate = (tier) => 1 + (tier - 1) * config.flyingSword.spiritBonus;

/** Các chỉ số ẩn có thể thức tỉnh của một thanh Phi Kiếm. */
export const hiddenPool = (model) => (FLYING_SWORDS[model].unique ? [FLYING_SWORDS[model].hidden] : catalog.hiddenPools[FLYING_SWORDS[model].element]);

/**
 * Chỉ số gốc của Phi Kiếm (trước khi nhân phẩm chất, cấp nâng, cấp ô).
 * Gồm cả chỉ số chiến đấu (attack, haste, crit, defense, hp, dodge, guard, energy)
 * và chỉ số đặc trưng Phi Kiếm (speed, maxWill, journeyCost, willRegen).
 */
export function flyingSwordBonus(row, item) {
  const { element, realm, unique } = FLYING_SWORDS[item.model];
  const rank = flyingSwordRankOf(item.model);
  const { realmBonus, uniqueBonus, resonance } = config.flyingSword;
  const rate =
    (1 + realm * realmBonus) *
    (unique ? uniqueBonus : 1) *
    (flyingSwordResonates(row, item.model) ? resonance : 1) *
    spiritRate(spiritOf(item)?.tier ?? 1);

  const raw = {
    attack: rank.attack,
    haste: rank.haste,
    speed: rank.speed,
    maxWill: rank.maxWill,
    journeyCost: rank.costReduce,
  };
  for (const [key, value] of Object.entries(catalog.elements[element]?.bonus ?? {})) {
    raw[key] = (raw[key] ?? 0) + value;
  }
  return Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, value * rate]));
}

/** Chỉ số ẩn đã thức tỉnh của một thanh Phi Kiếm: { key, name, effects }, hoặc null nếu chưa thức tỉnh. */
export function hiddenStatOf(item) {
  if (!item?.model || !isFlyingSword(item.model) || !item.skill || !Object.hasOwn(HIDDEN_STATS, item.skill)) return null;
  const sword = FLYING_SWORDS[item.model];
  const base = HIDDEN_STATS[item.skill];
  const rankScale = 1 + sword.rank * 0.25;
  const gradeScale = 1 + (item.grade ?? 0) * 0.15;
  const levelScale = 1 + (item.level ?? 0) * 0.03;
  const rate = base.fixed
    ? 1
    : rankScale * gradeScale * levelScale * (sword.unique ? config.flyingSword.uniqueBonus : 1) * spiritRate(spiritOf(item)?.tier ?? 1);
  return {
    key: item.skill,
    name: sword.unique ? sword.hiddenName : base.name,
    effects: Object.fromEntries(Object.entries(base.effects).map(([key, value]) => [key, value * rate])),
  };
}

const HIDDEN_LABELS = {
  journeyCost: (v) => `-${percent(v)} tinh lực lịch luyện`,
  flee: (v) => `+${percent(v)} bỏ trốn`,
  willRegen: (v) => `+${percent(v)} hồi tinh lực`,
  speed: (v) => `+${decimal(v)}% tốc độ tu luyện`,
  pierce: (v) => `+${percent(v)} xuyên thủ`,
  dodge: (v) => `+${decimal(v)}% né đòn`,
  haste: (v) => `+${decimal(v)}% tốc đánh`,
  execute: (v) => `+${percent(v)} sát thương kết liễu`,
  ward: (v) => `khiên đầu trận ${percent(v)} HP`,
  lootChance: (v) => `+${percent(v)} tỉ lệ rơi đồ`,
  luck: (v) => `+${number(Math.round(v * 10000) / 100)}% may mắn`,
  maxWill: (v) => `+${number(Math.round(v))} tinh lực tối đa`,
  lifesteal: (v) => `+${percent(v)} hút máu`,
  wearReduction: (v) => `-${percent(v)} hao mòn trang bị`,
  reflect: (v) => `+${percent(v)} phản sát thương`,
};

const decimal = (value) => number(Math.round(value * 10) / 10);
const percent = (value) => `${decimal(value * 100)}%`;

/** Chuỗi mô tả chỉ số ẩn của một thanh Phi Kiếm. */
export function hiddenStatText(item) {
  const hidden = hiddenStatOf(item);
  if (!hidden) return '';
  const parts = Object.entries(hidden.effects).map(([key, value]) => HIDDEN_LABELS[key](value));
  return `🔮 ${hidden.name} (${parts.join(', ')})`;
}
