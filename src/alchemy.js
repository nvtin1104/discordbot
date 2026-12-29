import catalog from './catalog/luyen-dan.json' with { type: 'json' };
import { config } from './config.js';
import { PILL_GRADES } from './items.js';

/** Đan phương theo đan phẩm 1: { items, points, chance, exp, count }. */
export const FORMULAS = catalog.recipes;

/** Cấp đan sư, từ 1 đến 9. */
export const alchemyLevel = (exp) => config.alchemy.levelExp.filter((need) => exp >= need).length;

/** Tỉ lệ thành công của một đan phương ở một cấp. */
export function brewChance(recipe, level) {
  const { levelChance, maxChance } = config.alchemy;
  return Math.min(FORMULAS[recipe].chance + (level - 1) * levelChance, maxChance);
}

/** Trọng số phẩm đan ra lò: [[phẩm, trọng số]]. */
export function brewGrades(level) {
  const { decay, overreach } = config.alchemy;
  const grades = Array.from({ length: level }, (_, index) => [index + 1, decay ** (level - index - 1)]);
  return level < PILL_GRADES ? [...grades, [level + 1, overreach]] : grades;
}
