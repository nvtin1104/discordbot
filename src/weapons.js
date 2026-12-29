import catalog from './catalog/vu-khi.json' with { type: 'json' };
import { config } from './config.js';
import { effectText } from './powers.js';
import { moveText } from './skills.js';
import { ELEMENTS, TECHNIQUES } from './techniques.js';

/** Loại vũ khí: { name, emoji, bonus, time }. */
export const WEAPON_TYPES = catalog.types;
/** Hạng từ thấp đến cao: Pháp khí, Linh khí, Pháp bảo, Tiên khí, Thần khí. */
export const WEAPON_CLASSES = catalog.classes;
/** Các hệ của vũ khí, `vo` là vô hệ. */
export const WEAPON_ELEMENTS = Object.keys(catalog.names);
const SPIRIT_SKILLS = catalog.skills;

export const weaponKey = (type, element, realm) => `${type}_${element}_${realm}`;
const entry = (weapon) => [weapon.key, { ...weapon, rank: catalog.classByRealm[weapon.realm] }];
/** Mọi vũ khí: khóa -> { key, name, type, element, realm, rank, unique, skill?, base? }. Khóa được lưu trong cơ sở dữ liệu. */
export const WEAPONS = Object.fromEntries([
  ...Object.keys(WEAPON_TYPES).flatMap((type) =>
    WEAPON_ELEMENTS.flatMap((element) =>
      catalog.names[element].map((name, realm) =>
        entry({ key: weaponKey(type, element, realm), name: `${name} ${WEAPON_TYPES[type].name}`, type, element, realm, unique: false }),
      ),
    ),
  ),
  ...Object.entries(catalog.uniques).map(([key, weapon]) => entry({ key, ...weapon, unique: true })),
]);
export const isWeapon = (key) => Object.hasOwn(WEAPONS, key);
export const classOf = (model) => WEAPON_CLASSES[WEAPONS[model].rank];
export const elementLabel = (element) => (element === 'vo' ? '☯️ Vô hệ' : `${ELEMENTS[element].emoji} Hệ ${ELEMENTS[element].name}`);

/** Vũ khí cùng hệ với công pháp chủ tu. */
export const resonates = (row, model) => (TECHNIQUES[row.technique].element ?? 'vo') === WEAPONS[model].element;

const spiritRate = (tier) => 1 + (tier - 1) * config.weapon.spiritBonus;
/** Linh tính của một món, hoặc null: { exp, tier, name, next }. Cột `spirit` là 0 khi chưa có linh tính, có rồi thì là kinh nghiệm cộng 1. */
export function spiritOf({ spirit = 0 }) {
  if (!spirit) return null;
  const { spiritExp, spiritNames } = config.weapon;
  const exp = spirit - 1;
  const tier = spiritExp.filter((need) => exp >= need).length;
  return { exp, tier, name: spiritNames[tier - 1], next: spiritExp[tier] ?? null };
}

/** Phần trăm cộng thêm của vũ khí phàm phẩm chưa nâng cấp, tính cả cảnh giới, linh tính và cộng hưởng với `row`. */
export function weaponBonus(row, item) {
  const { type, realm, unique } = WEAPONS[item.model];
  const { realmBonus, uniqueBonus, resonance } = config.weapon;
  const rate = (1 + realm * realmBonus) * (unique ? uniqueBonus : 1) * (resonates(row, item.model) ? resonance : 1) * spiritRate(spiritOf(item)?.tier ?? 1);
  return Object.fromEntries(Object.entries(WEAPON_TYPES[type].bonus).map(([key, value]) => [key, value * rate]));
}

/** Các kỹ năng khí linh mà vũ khí này có thể sinh ra. */
export const spiritPool = (model) => (WEAPONS[model].unique ? [WEAPONS[model].base] : catalog.pools[WEAPONS[model].element]);

/** Kỹ năng khí linh ở bậc linh tính hiện tại: { name, active, ...tác dụng }, hoặc null. */
export function spiritSkill(item) {
  const spirit = spiritOf(item);
  if (!spirit || !Object.hasOwn(SPIRIT_SKILLS, item.skill)) return null;
  const { name, type, ...effects } = SPIRIT_SKILLS[item.skill];
  const { unique, skill } = WEAPONS[item.model];
  const rate = spiritRate(spirit.tier) * (unique ? config.weapon.uniqueBonus : 1);
  const active = type === 'active';
  return {
    name: unique ? skill : name,
    active,
    ...(active && { cooldown: config.weapon.cooldown, cost: config.weapon.cost }),
    ...Object.fromEntries(Object.entries(effects).map(([key, value]) => [key, value * rate])),
  };
}
export function spiritText(item) {
  const { name, active, ...effects } = spiritSkill(item);
  return `✨ ${name} (${active ? moveText(effects) : effectText(effects)})`;
}
