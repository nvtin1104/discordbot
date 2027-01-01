import catalog from '../catalog/luyen-dan.json' with { type: 'json' };
import { config } from '../config.js';
import { ITEMS, PILL_GRADES } from './items.js';

/** Đan phương theo đan (phẩm 1 nếu chia phẩm): { rarity, level, chance, count, items, keep? }. Khóa được lưu trong cơ sở dữ liệu. */
export const FORMULAS = catalog.recipes;
export const RARITIES = catalog.rarities;
export const isFormula = (key) => Object.hasOwn(FORMULAS, key);
export const rarityOf = (recipe) => RARITIES[FORMULAS[recipe].rarity];

/** Tên đan không kèm phẩm. */
export const pillName = (recipe) => ITEMS[recipe].name.replace(/ phẩm 1$/, '');
export const formulaLabel = (recipe) => `📜 Đan phương ${pillName(recipe)} (${rarityOf(recipe).emoji} ${rarityOf(recipe).name})`;

/** Phẩm đan sư, từ 1 đến 9. */
export const alchemyLevel = (exp) => config.alchemy.levelExp.filter((need) => exp >= need).length;
/** Tiến độ cấp nghề chung (cấp, exp hiện tại, mốc cấp kế, phần trăm) giống hệ thống cấp độ chính. */
export function professionProgress(exp, table) {
  const safe = Math.max(0, exp);
  const level = Math.max(1, table.filter((need) => safe >= need).length);
  const maxLevel = table.length;
  const start = table[level - 1] ?? 0;
  const full = level >= maxLevel;
  const next = full ? start : table[level];
  const needed = Math.max(1, next - start);
  const current = full ? needed : safe - start;
  return { level, maxLevel, exp: safe, start, next, current, needed, full };
}
export const alchemyProgress = (exp) => professionProgress(exp, config.alchemy.levelExp);

/**
 * Kinh nghiệm nghề nghiệp tăng hoặc giảm theo hoạt động:
 * - Thành công: công thức cao hơn cấp thì thưởng thêm, thấp hơn thì giảm nhẹ, bị tâm ma thì giảm.
 * - Thất bại: bình thường nhận `failExp`, bị tâm ma thì bị trừ exp (không xuống dưới 0).
 */
export function professionExpDelta({ base, levelDiff = 0, success = true, failExp = 0, debuffed = false }) {
  if (!success) {
    return debuffed ? -Math.max(1, Math.round(base * 0.25)) : failExp;
  }
  const diffRate = levelDiff > 0 ? 1 + levelDiff * 0.25 : Math.max(0.5, 1 + levelDiff * 0.1);
  const mindRate = debuffed ? 0.7 : 1;
  return Math.max(1, Math.round(base * diffRate * mindRate));
}

/** Bậc thông thạo của một đan phương, từ 1 đến 5. */
export const masteryLevel = (exp) => config.alchemy.masteryExp.filter((need) => exp >= need).length;

/** Cộng dồn theo số phẩm đan sư vượt yêu cầu và số bậc thông thạo trên bậc đầu. */
const skilled = (recipe, level, mastery, perLevel, perMastery) =>
  Math.max(0, level - FORMULAS[recipe].level) * perLevel + (mastery - 1) * perMastery;

/** Tỉ lệ thành công. */
export function brewChance(recipe, level, mastery, attributeChance = 0) {
  const { levelChance, masteryChance, maxChance } = config.alchemy;
  return Math.min(FORMULAS[recipe].chance + skilled(recipe, level, mastery, levelChance, masteryChance) + attributeChance, maxChance);
}
/** Tỉ lệ ra thêm 1 viên khi thành công. */
export function bonusChance(recipe, level, mastery) {
  const { levelBonus, masteryBonus } = config.alchemy;
  return Math.min(skilled(recipe, level, mastery, levelBonus, masteryBonus), 1);
}

/** Trọng số phẩm đan ra lò: [[phẩm, trọng số]]. */
export function brewGrades(level) {
  const { decay, overreach } = config.alchemy;
  const grades = Array.from({ length: level }, (_, index) => [index + 1, decay ** (level - index - 1)]);
  return level < PILL_GRADES ? [...grades, [level + 1, overreach]] : grades;
}
