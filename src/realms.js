import { config } from './config.js';
import { BUFFS, ITEMS } from './items.js';
import { physiqueBonus } from './physiques.js';
import { ELEMENTS, elementsOf, techniqueBonus } from './techniques.js';

/** Các cảnh giới từ thấp đến cao. `pill` là đan bắt buộc để đột phá LÊN cảnh giới đó. */
export const REALMS = [
  { name: 'Luyện Khí', world: 'Nhân giới' },
  { name: 'Trúc Cơ', world: 'Nhân giới', pill: 'truc_co' },
  { name: 'Kim Đan', world: 'Nhân giới', pill: 'ket_dan' },
  { name: 'Nguyên Anh', world: 'Nhân giới', pill: 'ket_anh' },
  { name: 'Hóa Thần', world: 'Nhân giới', pill: 'hoa_than' },
  { name: 'Luyện Hư', world: 'Linh giới', pill: 'pha_hu' },
  { name: 'Hợp Thể', world: 'Linh giới', pill: 'hop_the' },
  { name: 'Đại Thừa', world: 'Linh giới', pill: 'dai_thua' },
  { name: 'Độ Kiếp', world: 'Linh giới', pill: 'do_kiep' },
  { name: 'Chân Tiên', world: 'Tiên giới', pill: 'phi_thang' },
  { name: 'Kim Tiên', world: 'Tiên giới', pill: 'tien_dan' },
  { name: 'Đại La', world: 'Tiên giới', pill: 'tien_dan' },
  { name: 'Đạo Tổ', world: 'Tiên giới', pill: 'tien_dan' },
];
export const TIERS = 12;

/** Linh căn theo số hệ. Bậc đầu có đủ 5 hệ, mỗi bậc sau ít đi một hệ. */
export const ROOTS = [
  { name: 'Ngũ linh căn', speed: 1 },
  { name: 'Tứ linh căn', speed: 1.1 },
  { name: 'Tam linh căn', speed: 1.2 },
  { name: 'Song linh căn', speed: 1.3 },
  { name: 'Đơn linh căn', speed: 1.4 },
];
/** Ai cũng bắt đầu bằng Tứ linh căn sơ cấp. */
export const DEFAULT_ROOT = 1;
/** Phẩm cấp linh căn, `speed` nhân với tốc độ theo số hệ. */
export const ROOT_GRADES = [
  { name: 'Sơ cấp', speed: 1 },
  { name: 'Trung cấp', speed: 1.1 },
  { name: 'Cao cấp', speed: 1.25 },
  { name: 'Thiên cấp', speed: 1.5 },
];
export const rootSpeed = ({ root, root_grade: grade }) => ROOTS[root].speed * ROOT_GRADES[grade].speed;

/** Số hệ của một bậc linh căn. */
export const rootSize = (root) => ROOTS.length - root;
export const rootLabel = ({ root, root_grade: grade, elements }) =>
  `${ROOTS[root].name} ${ROOT_GRADES[grade].name.toLowerCase()} (${elementsOf(elements)
    .map((key) => `${ELEMENTS[key].emoji} ${ELEMENTS[key].name}`)
    .join(', ')})`;

/** Chỉ số cộng bằng điểm tiềm năng. Khóa cũng là tên cột trong cơ sở dữ liệu. */
export const STATS = {
  ngo_tinh: { name: 'Ngộ tính', emoji: '🧠', note: 'linh khí khi nhắn tin, công' },
  can_cot: { name: 'Căn cốt', emoji: '🦴', note: 'linh khí khi treo voice, thủ' },
  khi_van: { name: 'Khí vận', emoji: '🍀', note: 'cơ duyên, tỉ lệ đột phá, chí mạng' },
  the_phach: { name: 'Thể phách', emoji: '💪', note: 'HP, giảm linh khí mất khi đột phá thất bại' },
};

/**
 * Cấp đột phá. `qi`: linh khí phải tích trữ và tiêu hao, so với yêu cầu gốc của cảnh giới.
 * `activities`: số loại hoạt động phải làm thêm. `chance`: cộng vào tỉ lệ thành công.
 * Còn lại là phần thưởng vĩnh viễn, cộng dồn qua mỗi lần đột phá (speed, hp, attack, defense tính theo %).
 */
export const PATHS = {
  nhan: { name: 'Nhân đạo', emoji: '🌱', qi: 1, activities: 0, chance: 0, potential: 3, speed: 0, hp: 5, attack: 3, defense: 3 },
  dia: { name: 'Địa đạo', emoji: '⛰️', qi: 1.5, activities: 0, chance: -0.1, potential: 5, speed: 5, hp: 12, attack: 8, defense: 8 },
  thien: { name: 'Thiên đạo', emoji: '⚡', qi: 2.2, activities: 1, chance: -0.2, potential: 8, speed: 12, hp: 25, attack: 15, defense: 15 },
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

/** Nguồn linh khí có chỉ số và đan tăng tốc riêng. */
const SOURCES = { chat: 'ngo_tinh', voice: 'can_cot' };
/** Đan tăng tốc còn tác dụng: [{ kind, item, rate, until }]. */
export const activeBuffs = (row, now) =>
  Object.entries(BUFFS)
    .map(([kind, buff]) => ({ kind, ...buff, until: row[`buff_${kind}`] }))
    .filter(({ until }) => until > now);

/** Tốc độ tu luyện theo cảnh giới, linh căn, thể chất, công pháp, cấp đột phá, đan và trạng thái xấu. `source` là 'chat', 'voice' hoặc bỏ trống. */
export function speed(row, now, source = null) {
  const stat = source ? row[SOURCES[source]] * config.stats.speed : 0;
  const buff = activeBuffs(row, now)
    .filter(({ kind }) => kind === 'all' || kind === source)
    .reduce((sum, { rate }) => sum + rate, 0);
  const natural = (1 + row.realm * config.realm.speedStep) * rootSpeed(row) * (1 + row.dao_speed / 100);
  const talent = 1 + (techniqueBonus(row).speed + physiqueBonus(row).speed) / 100;
  return natural * talent * (1 + stat) * (1 + buff) * (row.debuff_speed > now ? config.woe.speed : 1);
}

/** Các yêu cầu để rời cảnh giới này, ngoài linh khí và đan. */
export function quest(realm) {
  const b = config.breakthrough;
  return {
    messages: b.messages + realm * b.messagesStep,
    minutes: b.minutes + realm * b.minutesStep,
    talk: b.talk + realm * b.talkStep,
    live: b.live + realm * b.liveStep,
    activities: b.activities[realm],
    days: b.days[realm],
    kills: b.kills + realm * b.killsStep,
    pk: realm < b.pkFrom ? 0 : b.pk + realm * b.pkStep,
    cores: b.cores + realm * b.coresStep,
  };
}

/** Tỉ lệ đột phá thành công, từ 0 đến 1. */
export function breakthroughChance(row, path) {
  const { chance, chanceStep, minChance, failBonus } = config.breakthrough;
  const base = Math.max(chance - row.realm * chanceStep, minChance) + PATHS[path].chance;
  const bonus =
    row.fails * failBonus + row.khi_van * config.stats.luckChance + (row.boost ? ITEMS.pha_chuong.chance : 0);
  return Math.min(Math.max(base + bonus, 0.05), 1);
}

/** Linh khí mất nếu đột phá thất bại. */
export function breakthroughLoss(row) {
  const { guard, maxGuard } = config.stats;
  const kept = 1 - Math.min(row.the_phach * guard, maxGuard);
  return Math.round(realmCost(row.realm) * config.breakthrough.loss * kept * (row.guard ? ITEMS.ho_mach.keep : 1));
}
