import catalog from '../catalog/trang-bi.json' with { type: 'json' };
import { config } from '../config.js';
import { ITEMS } from './items.js';
import { FLYING_SWORDS, flyingSwordBonus, flyingSwordRankOf, hiddenStatOf, isFlyingSword } from './flying-swords.js';
import { WEAPONS, WEAPON_TYPES, classOf, spiritOf, weaponBonus } from './weapons.js';

/**
 * Các ô trang bị. `bonus` là phần trăm cộng thêm của món phàm phẩm chưa nâng cấp, `capacity` là sức chứa của nó.
 * `names` theo phẩm cấp. Riêng ô vũ khí không có hai mục này, mỗi món ghi khóa ở `model` (xem weapons.js). `size` là kích thước khi cất trong túi, đang mặc thì không tính.
 */
export const SLOTS = catalog.slots;
/** Ô chứa đan dụ yêu, nâng cấp để mang được nhiều hơn. */
export const LURE_SLOT = catalog.lureSlot;
export const ALL_SLOTS = { ...SLOTS, dan: LURE_SLOT };

/** Phẩm cấp. `realm` là cảnh giới cần có để mặc áo, mũ, giày, nhẫn, túi. `rate` nhân chỉ số, `capacity` nhân sức chứa, `sell` là giá thu mua. */
export const GEAR_GRADES = catalog.grades;
/** Đồ có sẵn khi bắt đầu. */
export const STARTER = catalog.starter;

/** Các loại đan dụ yêu theo số lưu ở cột `lure`, 0 là chưa lắp. */
export const LURES = catalog.lures;

export const maxDurability = ({ grade, model }) =>
  Math.round(GEAR_GRADES[grade].durability * (model ? (isFlyingSword(model) ? flyingSwordRankOf(model).durability : classOf(model).durability) : 1));
export function gearName({ slot, grade, level, model, spirit, skill }) {
  const [emoji, name] = model
    ? isFlyingSword(model)
      ? [SLOTS.phi_kiem.emoji, FLYING_SWORDS[model].name]
      : [WEAPON_TYPES[WEAPONS[model].type].emoji, WEAPONS[model].name]
    : [SLOTS[slot].emoji, SLOTS[slot].names[grade]];
  const mark = spiritOf({ spirit }) ? ' ✨' : isFlyingSword(model) && skill ? ' 🔮' : '';
  return `${emoji} ${name}${level ? ` +${level}` : ''}${mark}`;
}
/** Phẩm cấp của một món, vũ khí và phi kiếm thì kèm hạng/bậc. */
export const gradeName = ({ grade, model }) => {
  if (!model) return GEAR_GRADES[grade].name;
  const rank = isFlyingSword(model) ? flyingSwordRankOf(model) : classOf(model);
  return `${rank.emoji} ${rank.name} ${GEAR_GRADES[grade].name}`;
};
/** Cảnh giới cần có để mặc. */
export const realmNeed = ({ grade, model }) => (model ? (isFlyingSword(model) ? FLYING_SWORDS[model].realm : WEAPONS[model].realm) : GEAR_GRADES[grade].realm);
export const sellPrice = ({ grade, model }) =>
  Math.round(GEAR_GRADES[grade].sell * (model ? (isFlyingSword(model) ? flyingSwordRankOf(model).sell : classOf(model).sell) : 1));
/** Món bán ở cửa hàng của một ô. */
export const shopPiece = (slot) => ({
  slot,
  grade: 0,
  level: 0,
  model: SLOTS[slot].names ? null : slot === 'phi_kiem' ? config.flyingSword.starter : config.weapon.starter,
});
export const sizeOf = (item) => ITEMS[item].size ?? 1;
/** Vật phẩm đặc biệt không gộp chung 1 slot (bảo vật, đan ngộ tính, bí thuật/công pháp đặc biệt, đan tẩy tủy/hoán cốt, đan phẩm 5+). */
export function isSpecialItem(item) {
  const def = ITEMS[item];
  if (!def) return false;
  if (def.auto || def.use?.insight || def.use?.technique || def.use?.physique || def.use?.root) return true;
  if (def.grade && def.grade >= 5) return true;
  return Boolean(Object.hasOwn(config.journey.treasures, item));
}
/** Dung lượng chiếm trong túi: vật phẩm không đặc biệt cùng loại chỉ chiếm 1 slot. */
export function itemSpaceOf(item, count) {
  const size = sizeOf(item);
  if (!size || count <= 0) return 0;
  return isSpecialItem(item) ? size * count : size;
}
export const slotLevel = (row, slot) => row[`slot_${slot}`];

/** Hệ số của một món đang mặc, tính cả cấp ô. Hỏng thì mất tác dụng. */
const factor = (row, item, rate) =>
  item.durability > 0 ? rate * (1 + item.level * config.gear.levelBonus) * (1 + (slotLevel(row, item.slot) ?? 0) * config.gear.slotBonus) : 0;

/** Phần trăm cộng thêm của một món đang mặc: { hp?, attack?, defense?, haste?, crit?, energy?, dodge?, guard?, speed?, maxWill?, journeyCost?, willRegen? }. */
export function pieceBonus(row, item) {
  if (item.model && isFlyingSword(item.model)) {
    const raw = flyingSwordBonus(row, item);
    const mainFactor = factor(row, item, 1 + item.grade * 0.35);
    const softFactor = factor(row, item, 1 + item.grade * 0.12);
    return Object.fromEntries(
      Object.entries(raw).map(([key, value]) => [key, value * (key === 'journeyCost' || key === 'willRegen' ? softFactor : mainFactor)]),
    );
  }
  return Object.fromEntries(
    Object.entries(item.model ? weaponBonus(row, item) : (SLOTS[item.slot].bonus ?? {})).map(([key, value]) => [key, value * factor(row, item, GEAR_GRADES[item.grade].rate)]),
  );
}
export const pieceCapacity = (row, item) =>
  Math.round((SLOTS[item.slot].capacity ?? 0) * factor(row, item, GEAR_GRADES[item.grade].capacity));

/** Phi Kiếm đang dùng và còn độ bền, hoặc null. */
export const wornFlyingSword = (row) => (row?.gear ?? []).find(({ slot, durability, model }) => slot === 'phi_kiem' && durability > 0 && isFlyingSword(model)) ?? null;

/** Tổng tác dụng từ Phi Kiếm đang dùng (gồm cả chỉ số ẩn) cho một hiệu ứng. */
export function flyingSwordEffect(row, key) {
  const sword = wornFlyingSword(row);
  if (!sword) return 0;
  const base = pieceBonus(row, sword)[key] ?? 0;
  const hidden = hiddenStatOf(sword)?.effects[key] ?? 0;
  const total = base + hidden;
  return key === 'journeyCost' ? Math.min(total, config.flyingSword.maxCostReduce) : total;
}

/** Tổng phần trăm từ trang bị đang mặc. `row.gear` do store/gear.js gắn vào. */
export const gearBonus = (row, key) =>
  (row?.gear ?? []).reduce((sum, item) => {
    const hidden = item.slot === 'phi_kiem' && item.durability > 0 ? (hiddenStatOf(item)?.effects[key] ?? 0) : 0;
    return sum + (pieceBonus(row, item)[key] ?? 0) + hidden;
  }, 0);
export const capacityOf = (row) => config.gear.baseCapacity + row.gear.reduce((sum, item) => sum + pieceCapacity(row, item), 0);
export const lureCapacity = (row) => config.gear.lures + slotLevel(row, 'dan');

/** Giá nâng cấp trang bị, nâng cấp ô và sửa chữa. */
export const gearCost = ({ grade, level }) => ({
  points: config.gear.levelPoints * (level + 1) * (grade + 1),
  ore: level + 1 + grade,
});
export const slotCost = (level) => ({ points: config.gear.slotPoints * (level + 1), ore: config.gear.slotOre * (level + 1) });
export const repairCost = (item) => (maxDurability(item) - item.durability) * (item.grade + 1) * config.gear.repairPoints;
