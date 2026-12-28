import catalog from './catalog/trang-bi.json' with { type: 'json' };
import { config } from './config.js';
import { ITEMS } from './items.js';

/**
 * Các ô trang bị. `bonus` là phần trăm cộng thêm của món phàm phẩm chưa nâng cấp, `capacity` là sức chứa của nó.
 * `names` theo phẩm cấp. `size` là kích thước khi cất trong túi, đang mặc thì không tính.
 */
export const SLOTS = catalog.slots;
/** Ô chứa đan dụ yêu, nâng cấp để mang được nhiều hơn. */
export const LURE_SLOT = catalog.lureSlot;
export const ALL_SLOTS = { ...SLOTS, dan: LURE_SLOT };

/** Phẩm cấp. `rate` nhân chỉ số, `capacity` nhân sức chứa, `sell` là giá thu mua. */
export const GEAR_GRADES = catalog.grades;
/** Đồ có sẵn khi bắt đầu và sau khi được thiên đạo cứu. */
export const STARTER = catalog.starter;

/** Các loại đan dụ yêu theo số lưu ở cột `lure`, 0 là chưa lắp. */
export const LURES = catalog.lures;

export const maxDurability = ({ grade }) => GEAR_GRADES[grade].durability;
export const gearName = ({ slot, grade, level }) => `${SLOTS[slot].emoji} ${SLOTS[slot].names[grade]}${level ? ` +${level}` : ''}`;
export const sizeOf = (item) => ITEMS[item].size ?? 1;
export const slotLevel = (row, slot) => row[`slot_${slot}`];

/** Hệ số của một món đang mặc, tính cả cấp ô. Hỏng thì mất tác dụng. */
const factor = (row, item, rate) =>
  item.durability > 0 ? rate * (1 + item.level * config.gear.levelBonus) * (1 + slotLevel(row, item.slot) * config.gear.slotBonus) : 0;

/** Phần trăm cộng thêm của một món đang mặc: { hp?, attack?, defense?, haste? }. */
export const pieceBonus = (row, item) =>
  Object.fromEntries(
    Object.entries(SLOTS[item.slot].bonus ?? {}).map(([key, value]) => [key, value * factor(row, item, GEAR_GRADES[item.grade].rate)]),
  );
export const pieceCapacity = (row, item) =>
  Math.round((SLOTS[item.slot].capacity ?? 0) * factor(row, item, GEAR_GRADES[item.grade].capacity));

/** Tổng phần trăm từ trang bị đang mặc. `row.gear` do gearStore.js gắn vào. */
export const gearBonus = (row, key) => row.gear.reduce((sum, item) => sum + (pieceBonus(row, item)[key] ?? 0), 0);
export const capacityOf = (row) => config.gear.baseCapacity + row.gear.reduce((sum, item) => sum + pieceCapacity(row, item), 0);
export const lureCapacity = (row) => config.gear.lures + slotLevel(row, 'dan');

/** Giá nâng cấp trang bị, nâng cấp ô và sửa chữa. */
export const gearCost = ({ grade, level }) => ({
  points: config.gear.levelPoints * (level + 1) * (grade + 1),
  ore: level + 1 + grade,
});
export const slotCost = (level) => ({ points: config.gear.slotPoints * (level + 1), ore: config.gear.slotOre * (level + 1) });
export const repairCost = (item) => (maxDurability(item) - item.durability) * (item.grade + 1) * config.gear.repairPoints;
