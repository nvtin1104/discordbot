import { config } from './config.js';
import { ITEMS } from './items.js';

/** Các cảnh giới từ thấp đến cao. `pill` là đan bắt buộc để đột phá LÊN cảnh giới đó. */
export const REALMS = [
  { name: 'Luyện Khí', world: 'Nhân giới' },
  { name: 'Trúc Cơ', world: 'Nhân giới', pill: 'truc_co' },
  { name: 'Kim Đan', world: 'Nhân giới' },
  { name: 'Nguyên Anh', world: 'Nhân giới', pill: 'ket_anh' },
  { name: 'Hóa Thần', world: 'Nhân giới' },
  { name: 'Luyện Hư', world: 'Linh giới', pill: 'pha_hu' },
  { name: 'Hợp Thể', world: 'Linh giới' },
  { name: 'Đại Thừa', world: 'Linh giới' },
  { name: 'Độ Kiếp', world: 'Linh giới', pill: 'do_kiep' },
  { name: 'Chân Tiên', world: 'Tiên giới', pill: 'phi_thang' },
  { name: 'Kim Tiên', world: 'Tiên giới' },
  { name: 'Đại La', world: 'Tiên giới' },
  { name: 'Đạo Tổ', world: 'Tiên giới' },
];
export const TIERS = 12;

/** Linh căn, `weight` là phần trăm gặp được. */
export const ROOTS = [
  { name: 'Ngũ linh căn', speed: 1, weight: 35 },
  { name: 'Tứ linh căn', speed: 1.1, weight: 30 },
  { name: 'Tam linh căn', speed: 1.2, weight: 20 },
  { name: 'Song linh căn', speed: 1.3, weight: 12 },
  { name: 'Thiên linh căn', speed: 1.4, weight: 3 },
];

/** Chỉ số cộng bằng điểm tiềm năng. Khóa cũng là tên cột trong cơ sở dữ liệu. */
export const STATS = {
  ngo_tinh: { name: 'Ngộ tính', emoji: '🧠', note: 'linh khí khi nhắn tin' },
  can_cot: { name: 'Căn cốt', emoji: '🦴', note: 'linh khí khi treo voice' },
  khi_van: { name: 'Khí vận', emoji: '🍀', note: 'cơ duyên và tỉ lệ đột phá' },
  the_phach: { name: 'Thể phách', emoji: '💪', note: 'giảm linh khí mất khi thất bại' },
};

/** Linh khí cần để đi hết một tầng (1-12) của cảnh giới. */
export function tierCost(realm, tier) {
  const { baseQi, growth, tierStep } = config.realm;
  return Math.round(baseQi * growth ** realm * (1 + tierStep * (tier - 1)));
}

/** Linh khí cần để viên mãn cả cảnh giới. */
export function realmCost(realm) {
  let total = 0;
  for (let tier = 1; tier <= TIERS; tier += 1) total += tierCost(realm, tier);
  return total;
}

/** Tầng hiện tại. `full` là đã viên mãn, khi đó `extra` là linh khí tích trữ thêm. */
export function tierFromQi(realm, qi) {
  let current = qi;
  for (let tier = 1; tier <= TIERS; tier += 1) {
    const needed = tierCost(realm, tier);
    if (current < needed) return { tier, current, needed, full: false, extra: 0 };
    current -= needed;
  }
  const needed = tierCost(realm, TIERS);
  return { tier: TIERS, current: needed, needed, full: true, extra: current };
}

const STAGES = ['sơ kỳ', 'trung kỳ', 'hậu kỳ', 'đỉnh phong'];
export function realmName(realm, { tier, full }) {
  return `${REALMS[realm].name} ${full ? 'viên mãn' : `tầng ${tier} (${STAGES[Math.floor((tier - 1) / 3)]})`}`;
}

/** Tốc độ tu luyện theo cảnh giới, linh căn và chỉ số (nếu nguồn linh khí có chỉ số riêng). */
export function speed(row, stat = null) {
  const bonus = stat ? row[stat] * config.stats.speed : 0;
  return (1 + row.realm * config.realm.speedStep) * ROOTS[row.root].speed * (1 + bonus);
}

export function quest(realm) {
  const { messages, messagesStep, minutes, minutesStep } = config.breakthrough;
  return { messages: messages + realm * messagesStep, minutes: minutes + realm * minutesStep };
}

/** Tỉ lệ đột phá thành công, từ 0 đến 1. */
export function breakthroughChance(row) {
  const { chance, chanceStep, minChance, failBonus } = config.breakthrough;
  const base = Math.max(chance - row.realm * chanceStep, minChance);
  const bonus =
    row.fails * failBonus + row.khi_van * config.stats.luckChance + (row.boost ? ITEMS.pha_chuong.chance : 0);
  return Math.min(base + bonus, 1);
}

/** Linh khí mất nếu đột phá thất bại. */
export function breakthroughLoss(row) {
  const { guard, maxGuard } = config.stats;
  const kept = 1 - Math.min(row.the_phach * guard, maxGuard);
  return Math.round(realmCost(row.realm) * config.breakthrough.loss * kept * (row.guard ? ITEMS.ho_mach.keep : 1));
}
