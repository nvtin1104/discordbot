import catalog from './catalog/luyen-khi.json' with { type: 'json' };
import { config } from './config.js';
import { GEAR_GRADES, SLOTS } from './gear.js';
import { WEAPONS, WEAPON_TYPES, isWeapon } from './weapons.js';

const ARMOR = Object.keys(catalog.armor.time);
const UNIQUES = Object.keys(WEAPONS).filter((key) => WEAPONS[key].unique);
/** Khí phổ thường: mỗi loại vũ khí một quyển dùng cho mọi cảnh giới và hệ, mỗi ô trang bị một quyển. Khóa được lưu trong cơ sở dữ liệu. */
export const COMMON_BLUEPRINTS = [...Object.keys(WEAPON_TYPES), ...ARMOR];
/** Mọi khí phổ, bản vẽ độc bản dùng khóa của vũ khí đó. */
export const BLUEPRINTS = [...COMMON_BLUEPRINTS, ...UNIQUES];
export const isBlueprint = (key) => BLUEPRINTS.includes(key);
export const isUnique = (blueprint) => isWeapon(blueprint);
export const isArmor = (blueprint) => ARMOR.includes(blueprint);
export const blueprintPrice = (key) => (isUnique(key) ? config.forge.uniquePrice : config.forge.price);
/** Emoji và tên của thứ luyện được từ khí phổ. */
export const blueprintEmoji = (key) => (isArmor(key) ? SLOTS[key].emoji : WEAPON_TYPES[isUnique(key) ? WEAPONS[key].type : key].emoji);
export const blueprintName = (key) => (isArmor(key) ? SLOTS[key].name : isUnique(key) ? WEAPONS[key].name : WEAPON_TYPES[key].name);
export const blueprintLabel = (key) => `📐 ${isUnique(key) ? 'Bản vẽ độc bản' : 'Khí phổ'} ${blueprintName(key)}`;

/** Phẩm luyện khí sư, từ 1 đến 9. */
export const forgeLevel = (exp) => config.forge.levelExp.filter((need) => exp >= need).length;
/** Bậc thông thạo của một khí phổ, từ 1 đến 5. */
export const forgeMastery = (exp) => config.forge.masteryExp.filter((need) => exp >= need).length;

/** Khóa món định luyện: vũ khí thì là khóa vũ khí, trang bị thì là ô và phẩm cấp, ví dụ `ao@2`. */
export const armorTarget = (slot, grade) => `${slot}@${grade}`;

/** Mọi thứ cần để luyện một món, hoặc null nếu không có món đó: { target, blueprint, piece, level, minutes, chance, will, exp, items }. */
export function planOf(target) {
  if (isWeapon(target)) {
    const { type, element, realm, rank, unique } = WEAPONS[target];
    const { crystals, items: base, ...rest } = catalog.ranks[rank];
    const items = { ...base };
    if (element === 'vo') items.huyen_thiet += crystals;
    else items[`thach_${element}`] = crystals;
    if (unique) for (const [item, count] of Object.entries(catalog.unique.items)) items[item] = (items[item] ?? 0) + count;
    return {
      ...rest,
      target,
      blueprint: unique ? target : type,
      piece: { slot: 'vu_khi', grade: 0, level: 0, model: target },
      level: catalog.weapon.level[realm] + (unique ? catalog.unique.level : 0),
      minutes: catalog.weapon.minutes[realm] * WEAPON_TYPES[type].time * (unique ? catalog.unique.time : 1),
      chance: rest.chance + (unique ? catalog.unique.chance : 0),
      items,
    };
  }
  const [slot, text] = String(target).split('@');
  const grade = Number(text);
  if (!isArmor(slot) || !text || !GEAR_GRADES[grade] || target !== armorTarget(slot, grade)) return null;
  const { crystals, ...rest } = catalog.ranks[grade];
  return {
    ...rest,
    target,
    blueprint: slot,
    piece: { slot, grade, level: 0 },
    level: catalog.armor.level[grade],
    minutes: catalog.armor.minutes[grade] * catalog.armor.time[slot],
  };
}

/** Tỉ lệ thành công. */
export function forgeChance({ chance, level: need }, level, mastery) {
  const { levelChance, masteryChance, maxChance } = config.forge;
  return Math.min(chance + Math.max(0, level - need) * levelChance + (mastery - 1) * masteryChance, maxChance);
}
/** Trọng số phẩm chất vũ khí ra lò: [[phẩm, trọng số]]. Áo, mũ, giày, nhẫn, túi luôn ra đúng phẩm đã chọn. */
export function forgeGrades({ level: need }, level, mastery) {
  const { quality, levelQuality, masteryQuality } = config.forge;
  const skill = 1 + Math.max(0, level - need) * levelQuality + (mastery - 1) * masteryQuality;
  return quality.map((weight, grade) => [grade, weight * skill ** grade]);
}
