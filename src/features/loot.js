import { config } from '../config.js';
import { number } from '../format.js';
import { itemLabel } from '../rules/items.js';
import { RECIPES } from '../rules/roots.js';
import { skillLabel } from '../rules/skills.js';
import { techniqueLabel } from '../rules/techniques.js';
import { learnedText } from './alchemy.js';

/** Tên phần thưởng của một cơ duyên. */
export const prize = ({ item, points }) => (item ? `1 ${itemLabel(item)}` : `${number(points)} linh thạch`);

/** Một vật phẩm vừa nhận, ghi rõ nếu đã tự dùng. */
export function lootText({ item, used, grant, learned, skill, recipe, exotic, formula, known, left }) {
  if (formula) return `1 ${itemLabel(item)}: ${learnedText({ formula, known })}`;
  if (grant) return `1 ${itemLabel(item)} (tự hấp thu, +${number(grant.amount)} linh khí)`;
  if (learned) {
    const what = learned.known ? `thêm ${config.technique.bookExp} thuần thục` : 'lĩnh ngộ';
    return `1 ${itemLabel(item)} (tự học, ${what} ${techniqueLabel(learned.technique)})`;
  }
  if (skill) {
    const what = skill.known ? `thêm ${config.skill.bookExp} thuần thục` : 'lĩnh ngộ';
    return `1 ${itemLabel(item)} (tự học, ${what} ${skillLabel(skill.skill)})`;
  }
  if (recipe) return `1 ${itemLabel(item)} (tự học ${RECIPES[recipe].name}, xem ở \`/hoso\`, mục Thể chất & linh căn)`;
  if (exotic) return `1 ${itemLabel(item)} (đã biết hết, đổi thành 1 ${itemLabel(exotic)}${left ? ', túi đầy nên phải bỏ lại' : ''})`;
  if (left) return `1 ${itemLabel(item)} (túi đầy nên phải bỏ lại)`;
  return `1 ${itemLabel(item)}${used ? ' (tự dùng, hết trạng thái xấu)' : ''}`;
}
