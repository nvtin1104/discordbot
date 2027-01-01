import catalog from '../catalog/luyen-khi.json' with { type: 'json' };
import { professionProgress } from './alchemy.js';
import { config } from '../config.js';
import { GEAR_GRADES, SLOTS, gearName } from './gear.js';
import { FLYING_SWORDS, flyingSwordRankOf, isFlyingSword, isRareSwordElement } from './flying-swords.js';
import { ITEMS, itemLabel, oreKeys } from './items.js';
import { WEAPONS, WEAPON_TYPES, classOf, isRare, isWeapon } from './weapons.js';

const ARMOR = Object.keys(catalog.armor.time);
/** Đồ dùng luyện được: phụ trợ, trận bàn, Phích Lịch Châu. Khóa vật phẩm cũng là khóa khí phổ. */
const TOOLS = Object.keys(catalog.tools);
const UNIQUES = [
  ...Object.keys(WEAPONS).filter((key) => WEAPONS[key].unique),
  ...Object.keys(FLYING_SWORDS).filter((key) => FLYING_SWORDS[key].unique),
];
/** Khí phổ thường: mỗi loại vũ khí một quyển dùng cho mọi cảnh giới và hệ, phi kiếm, mỗi ô trang bị và mỗi đồ dùng một quyển. Khóa được lưu trong cơ sở dữ liệu. */
export const COMMON_BLUEPRINTS = [...Object.keys(WEAPON_TYPES), 'phi_kiem', ...ARMOR, ...TOOLS];
/** Mọi khí phổ, bản vẽ độc bản dùng khóa của vũ khí hoặc phi kiếm đó. */
export const BLUEPRINTS = [...COMMON_BLUEPRINTS, ...UNIQUES];
export const isBlueprint = (key) => BLUEPRINTS.includes(key);
export const isUnique = (blueprint) => isWeapon(blueprint) || isFlyingSword(blueprint);
export const isFlyingSwordBlueprint = (blueprint) => blueprint === 'phi_kiem';
export const isTool = (blueprint) => TOOLS.includes(blueprint);
export const blueprintWorldLevel = (blueprint) => catalog.tools[blueprint]?.worldLevel ?? 0;
export const isArmor = (blueprint) => ARMOR.includes(blueprint);
export const blueprintPrice = (key) => (isUnique(key) ? config.forge.uniquePrice : config.forge.price);
/** Emoji và tên của thứ luyện được từ khí phổ. */
export const blueprintEmoji = (key) =>
  isTool(key)
    ? ITEMS[key].emoji
    : isArmor(key) || key === 'phi_kiem' || isFlyingSword(key)
    ? SLOTS[isFlyingSword(key) ? 'phi_kiem' : key].emoji
    : WEAPON_TYPES[isUnique(key) ? WEAPONS[key].type : key].emoji;
export const blueprintName = (key) =>
  isTool(key)
    ? ITEMS[key].name
    : isArmor(key) || key === 'phi_kiem'
    ? SLOTS[key].name
    : isFlyingSword(key)
    ? FLYING_SWORDS[key].name
    : isUnique(key)
    ? WEAPONS[key].name
    : WEAPON_TYPES[key].name;
export const blueprintLabel = (key) => `📐 ${isUnique(key) ? 'Bản vẽ độc bản' : 'Khí phổ'} ${blueprintName(key)}`;

/** Phẩm luyện khí sư, từ 1 đến 9. */
export const forgeLevel = (exp) => config.forge.levelExp.filter((need) => exp >= need).length;
export const forgeProgress = (exp) => professionProgress(exp, config.forge.levelExp);
/** Bậc thông thạo của một khí phổ, từ 1 đến 5. */
export const forgeMastery = (exp) => config.forge.masteryExp.filter((need) => exp >= need).length;

/** Khóa món định luyện: vũ khí thì là khóa vũ khí, trang bị thì là ô và phẩm cấp, ví dụ `ao@2`. */
export const armorTarget = (slot, grade) => `${slot}@${grade}`;

/** Đổi khoáng chính của một hạng sang khoáng thay thế. */
function swapped({ ore, alt, items }) {
  const { [ore]: count, ...rest } = items;
  return { ...rest, [alt]: count };
}
function addTo(items, extra) {
  for (const [item, count] of Object.entries(extra)) items[item] = (items[item] ?? 0) + count;
}

/**
 * Mọi thứ cần để luyện một món, hoặc null nếu không có món đó: { target, blueprint, piece, goods, level, minutes, chance, will, exp, items }.
 * Trang bị thì có `piece`, đồ dùng thì có `goods`: { item, count }. `items` ghi khóa gốc của khoáng thạch, phẩm chất nào cũng dùng được.
 */
export function planOf(target) {
  if (isTool(target)) {
    const { rank, level, minutes, count, items, worldLevel } = catalog.tools[target];
    const { chance, will, exp } = catalog.ranks[rank];
    return { chance, will, exp, target, blueprint: target, piece: null, goods: { item: target, count }, level, minutes, items: { ...items }, ...(worldLevel ? { worldLevel } : {}) };
  }
  if (isFlyingSword(target)) {
    const { element, realm, forgeRank, unique } = FLYING_SWORDS[target];
    const { crystals, chance, will, exp } = catalog.ranks[forgeRank];
    const items = isRareSwordElement(element) ? swapped(catalog.ranks[forgeRank]) : { ...catalog.ranks[forgeRank].items };
    if (element === 'vo') items.huyen_thiet += crystals;
    else items[`thach_${element}`] = crystals;
    if (isRareSwordElement(element) && forgeRank >= 2) addTo(items, { [catalog.rare[element]]: 1 });
    if (unique) addTo(items, catalog.unique.items);
    return {
      will,
      exp,
      target,
      blueprint: unique ? target : 'phi_kiem',
      piece: { slot: 'phi_kiem', grade: 0, level: 0, model: target },
      level: catalog.weapon.level[realm] + (unique ? catalog.unique.level : 0),
      minutes: catalog.weapon.minutes[realm] * config.flyingSword.time * (unique ? catalog.unique.time : 1),
      chance: chance + (unique ? catalog.unique.chance : 0),
      items,
    };
  }
  if (isWeapon(target)) {
    const { type, element, realm, rank, unique } = WEAPONS[target];
    const { crystals, chance, will, exp } = catalog.ranks[rank];
    const items = isRare(element) ? swapped(catalog.ranks[rank]) : { ...catalog.ranks[rank].items };
    if (element === 'vo') items.huyen_thiet += crystals;
    else items[`thach_${element}`] = crystals;
    if (isRare(element) && rank >= 2) addTo(items, { [catalog.rare[element]]: 1 });
    if (unique) addTo(items, catalog.unique.items);
    return {
      will,
      exp,
      target,
      blueprint: unique ? target : type,
      piece: { slot: 'vu_khi', grade: 0, level: 0, model: target },
      level: catalog.weapon.level[realm] + (unique ? catalog.unique.level : 0),
      minutes: catalog.weapon.minutes[realm] * WEAPON_TYPES[type].time * (unique ? catalog.unique.time : 1),
      chance: chance + (unique ? catalog.unique.chance : 0),
      items,
    };
  }
  const [slot, text] = String(target).split('@');
  const grade = Number(text);
  if (!isArmor(slot) || !text || !GEAR_GRADES[grade] || target !== armorTarget(slot, grade)) return null;
  const { chance, will, exp, items: base } = catalog.ranks[grade];
  const extra = catalog.armor.extra[slot];
  const items = extra ? swapped(catalog.ranks[grade]) : { ...base };
  if (extra) addTo(items, extra[grade]);
  return {
    chance,
    will,
    exp,
    items,
    target,
    blueprint: slot,
    piece: { slot, grade, level: 0 },
    level: catalog.armor.level[grade],
    minutes: catalog.armor.minutes[grade] * catalog.armor.time[slot],
  };
}

/** Tên thứ luyện ra. */
export const planName = ({ piece, goods }) => (piece ? gearName(piece) : `${itemLabel(goods.item)} ×${goods.count}`);

/** Phụ trợ bỏ kèm khi khai lò. */
export const AIDS = Object.keys(ITEMS).filter((key) => ITEMS[key].aid);
/** Lựa chọn khi khai lò gói trong một số để nhét vào custom_id: bit 0 là dùng khoáng phẩm cao trước, mỗi bit sau là một phụ trợ. */
export const RICH = 1;
export const aidBit = (key) => 2 << AIDS.indexOf(key);
/** Dẫn Linh Hương chỉ có ích khi món đó có thể sinh linh tính hoặc chỉ số ẩn mà chưa chắc có. */
const fits = ({ piece }, key) => {
  if (!ITEMS[key].aid.spirit) return true;
  if (!piece?.model) return false;
  if (isFlyingSword(piece.model)) return !FLYING_SWORDS[piece.model].unique && flyingSwordRankOf(piece.model).spirit.some(Boolean);
  return !WEAPONS[piece.model].unique && classOf(piece.model).spirit.some(Boolean);
};
export const aidsFor = (plan) => AIDS.filter((key) => fits(plan, key));
export const pickedAids = (plan, picks) => aidsFor(plan).filter((key) => picks & aidBit(key));

/**
 * Lấy nguyên liệu từ túi: { used: { khóa: số lượng }, lack, fine }. `rich` thì dùng khoáng phẩm cao trước, không thì phẩm thấp trước.
 * `fine` là phẩm chất trung bình của khoáng đã lấy, 0 là toàn hạ phẩm, 3 là toàn cực phẩm.
 */
export function gatherOres(items, stock, rich) {
  const used = {};
  let [lack, units, sum] = [false, 0, 0];
  for (const [item, need] of Object.entries(items)) {
    let left = need;
    for (const key of rich ? oreKeys(item).toReversed() : oreKeys(item)) {
      const count = Math.min(left, stock[key] ?? 0);
      if (!count) continue;
      used[key] = count;
      left -= count;
      if (!ITEMS[key].purity) continue;
      units += count;
      sum += count * (ITEMS[key].purity - 1);
    }
    lack ||= left > 0;
  }
  return { used, lack, fine: units ? sum / units : 0 };
}
/** Tổng tác dụng của khoáng tốt và phụ trợ: { chance, fine, spirit, time, refund }. */
export function forgeBoost(fine, aids) {
  const total = (key) => aids.reduce((sum, aid) => sum + (ITEMS[aid].aid[key] ?? 0), 0);
  return { chance: fine * config.forge.oreChance + total('chance'), fine: fine + total('fine'), spirit: total('spirit'), time: total('time'), refund: total('refund') };
}
export const NO_BOOST = forgeBoost(0, []);

/** Tỉ lệ thành công. */
export function forgeChance({ chance, level: need }, level, mastery, boost = NO_BOOST, attributeChance = 0) {
  const { levelChance, masteryChance, maxChance } = config.forge;
  return Math.min(chance + Math.max(0, level - need) * levelChance + (mastery - 1) * masteryChance + boost.chance + attributeChance, maxChance);
}
/** Trọng số phẩm chất vũ khí ra lò: [[phẩm, trọng số]]. Áo, mũ, giày, nhẫn, túi luôn ra đúng phẩm đã chọn. */
export function forgeGrades({ level: need }, level, mastery, boost = NO_BOOST) {
  const { quality, levelQuality, masteryQuality, oreQuality } = config.forge;
  const skill = 1 + Math.max(0, level - need) * levelQuality + (mastery - 1) * masteryQuality + boost.fine * oreQuality;
  return quality.map((weight, grade) => [grade, weight * skill ** grade]);
}
