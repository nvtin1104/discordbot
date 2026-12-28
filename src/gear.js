import { config } from './config.js';
import { ITEMS } from './items.js';

/**
 * Các ô trang bị. `bonus` là phần trăm cộng thêm của món phàm phẩm chưa nâng cấp, `capacity` là sức chứa của nó.
 * `names` theo phẩm cấp. `size` là kích thước khi cất trong túi, đang mặc thì không tính.
 */
export const SLOTS = {
  ao: { name: 'Y phục', emoji: '🥋', size: 5, bonus: { defense: 3, hp: 3 }, names: ['Vải Thô Y', 'Thanh Vân Bào', 'Huyền Giáp Y', 'Địa Long Giáp', 'Cửu Thiên Tiên Y'] },
  mu: { name: 'Mũ', emoji: '👒', size: 3, bonus: { hp: 2, attack: 3 }, names: ['Nón Lá', 'Thanh Ngọc Quan', 'Huyền Tinh Quan', 'Địa Hỏa Quan', 'Thiên Mệnh Miện'] },
  giay: { name: 'Giày', emoji: '👟', size: 3, bonus: { haste: 1.5 }, names: ['Giày Cỏ', 'Khinh Vân Hài', 'Truy Phong Hài', 'Đạp Địa Ngoa', 'Lăng Thiên Ngoa'] },
  nhan: { name: 'Nhẫn trữ vật', emoji: '💍', size: 1, capacity: 30, names: ['Nhẫn Trữ Vật', 'Thanh Đồng Giới', 'Huyền Ngân Giới', 'Địa Tâm Giới', 'Tu Di Giới'] },
  tui: { name: 'Túi trữ vật', emoji: '👝', size: 2, capacity: 20, names: ['Túi Vải', 'Túi Gấm Linh Tơ', 'Huyền Thú Nang', 'Địa Tàng Nang', 'Càn Khôn Đại'] },
};
/** Ô chứa đan dụ yêu, nâng cấp để mang được nhiều hơn. */
export const LURE_SLOT = { name: 'Đan dụ yêu', emoji: '🍡' };
export const ALL_SLOTS = { ...SLOTS, dan: LURE_SLOT };

/** Phẩm cấp. `rate` nhân chỉ số, `capacity` nhân sức chứa, `sell` là giá thu mua. */
export const GEAR_GRADES = [
  { name: 'Phàm phẩm', rate: 1, capacity: 1, durability: 60, sell: 40 },
  { name: 'Hoàng phẩm', rate: 2, capacity: 1.5, durability: 80, sell: 120 },
  { name: 'Huyền phẩm', rate: 3, capacity: 2, durability: 100, sell: 400 },
  { name: 'Địa phẩm', rate: 4, capacity: 3, durability: 130, sell: 1200 },
  { name: 'Thiên phẩm', rate: 6, capacity: 4, durability: 170, sell: 4000 },
];
/** Đồ có sẵn khi bắt đầu và sau khi được thiên đạo cứu. */
export const STARTER = ['ao', 'nhan'];

/** Các loại đan dụ yêu theo số lưu ở cột `lure`, 0 là chưa lắp. */
export const LURES = [null, 'phu_thuong', 'phu_tinhanh', 'phu_boss'];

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
