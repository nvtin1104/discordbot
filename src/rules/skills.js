import catalog from '../catalog/ky-nang.json' with { type: 'json' };
import { config } from '../config.js';
import { ELEMENTS, TECHNIQUES, levelOf } from './techniques.js';

/** Loại kỹ năng. `cooldown` là số lượt của mình giữa hai lần tung, `cost` là linh lực mỗi lần tung. Bị động có tác dụng ngay khi học, không chiếm ô. */
export const SKILL_TYPES = catalog.types;
/**
 * Mọi kỹ năng. Khóa được lưu trong cơ sở dữ liệu, không được đổi. `power` nhân sát thương của đòn đó.
 * `pierce`: bỏ qua phần thủ. `heal`, `shield`: theo HP tối đa. `slow`: giảm tốc đánh đối thủ. `burn`: theo công, mỗi lượt.
 * Bị động dùng `bonus`, tính bằng %.
 */
export const SKILLS = catalog.skills;
export const DEFAULT_SKILL = catalog.defaultSkill;
export const isSkill = (key) => Object.hasOwn(SKILLS, key);
export const isPassive = (key) => SKILLS[key].type === 'passive';
/** Kỹ năng bán bằng linh thạch, còn lại học từ Ngọc Giản. */
export const priceOf = (key) => config.skill.prices[SKILLS[key].type] ?? null;
export const skillLabel = (key) => {
  const { name, element } = SKILLS[key];
  return `${element ? ELEMENTS[element].emoji : '☯️'} ${name}`;
};

/** Dùng được với công pháp này không: phải cùng hệ hoặc vô hệ. */
export const fitsTechnique = (key, technique) =>
  SKILLS[key].element === null || SKILLS[key].element === TECHNIQUES[technique].element;
/** Tên bộ kỹ năng theo hệ của công pháp. */
export const loadoutOf = (technique) => TECHNIQUES[technique].element ?? 'vo';
/** Số ô kỹ năng theo thuần thục của công pháp chủ tu. */
export const slotsOf = (techniqueExp) =>
  config.skill.slotLevels.filter((level) => levelOf(techniqueExp) >= level).length;

/** Thuần thục cần để kỹ năng đạt một cấp. */
export const skillExpOf = (level) => (config.skill.expStep * level * (level - 1)) / 2;
/** Cấp kỹ năng, không vượt quá nửa cấp công pháp chủ tu. */
export function skillLevel(exp, techniqueExp) {
  const cap = Math.min(config.skill.maxLevel, Math.ceil(levelOf(techniqueExp) / 2));
  let level = 1;
  while (level < cap && exp >= skillExpOf(level + 1)) level += 1;
  return level;
}

const SCALED = ['power', 'pierce', 'heal', 'shield', 'slow', 'burn'];
/** Kỹ năng ở một cấp, sẵn sàng cho trận đấu. */
export function skillAt(key, level) {
  const base = SKILLS[key];
  const rate = 1 + (level - 1) * config.skill.levelBonus;
  return {
    name: base.name,
    cooldown: SKILL_TYPES[base.type].cooldown,
    cost: SKILL_TYPES[base.type].cost,
    ...Object.fromEntries(SCALED.filter((name) => base[name]).map((name) => [name, base[name] * rate])),
  };
}

const percent = (value) => `${(value * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`;
const BONUS = { crit: 'chí mạng', hp: 'HP', defense: 'thủ', haste: 'tốc đánh' };
export function skillText(key, level = 1) {
  if (isPassive(key)) {
    return Object.entries(SKILLS[key].bonus).map(([name, value]) => `+${value}% ${BONUS[name]}`).join(', ');
  }
  return moveText(skillAt(key, level));
}
/** Tác dụng của một chiêu tung trong trận. */
export function moveText({ power, pierce, heal, shield, slow, burn, cooldown, cost }) {
  return [
    `sát thương ×${power.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}`,
    pierce && `bỏ qua ${percent(pierce)} thủ`,
    heal && `hồi ${percent(heal)} HP`,
    shield && `khiên ${percent(shield)} HP`,
    slow && `giảm ${percent(slow)} tốc đánh địch`,
    burn && `đốt ${percent(burn)} công mỗi lượt`,
    `tốn ${cost} linh lực`,
    `hồi chiêu ${cooldown} lượt`,
  ].filter(Boolean).join(', ');
}
