import attributes from '../catalog/thuoc-tinh.json' with { type: 'json' };
import catalog from '../catalog/cong-phap.json' with { type: 'json' };
import { config } from '../config.js';

/** Ngũ hành. Thứ tự là vị trí bit trong cột `elements`, không được đổi. `beats` là hệ bị khắc. */
export const ELEMENTS = attributes.elements;
/** Các hệ có trong `elements` (mỗi bit một hệ). */
export const elementsOf = (elements) => Object.keys(ELEMENTS).filter((_, index) => elements & (1 << index));
/** Phẩm cấp. `rate` nhân với tác dụng gốc của hệ. */
export const GRADES = catalog.grades;
/** Tác dụng gốc theo hệ, tính bằng %. */
const BASE = catalog.base;
const EFFECTS = ['speed', 'attack', 'defense', 'hp', 'energy', 'dodge', 'guard'];
export const DEFAULT_TECHNIQUE = catalog.defaultTechnique;

/** Mọi công pháp. `skill` là kỹ năng học kèm, xem skills.js. `special` chỉ luyện được bằng đan. Khóa được lưu trong cơ sở dữ liệu, không được đổi. */
export const TECHNIQUES = catalog.techniques;
export const isTechnique = (key) => Object.hasOwn(TECHNIQUES, key);
export const techniqueLabel = (key) => {
  const { name, element } = TECHNIQUES[key];
  return `${element ? ELEMENTS[element].emoji : '☯️'} ${name}`;
};
export const beats = (from, to) => Boolean(from && to && ELEMENTS[from].beats === to);

/** Thuần thục cần để đạt một cấp, tính từ đầu. */
export const expOf = (level) => (config.technique.expStep * level * (level - 1)) / 2;
export function levelOf(exp) {
  let level = 1;
  while (level < config.technique.maxLevel && exp >= expOf(level + 1)) level += 1;
  return level;
}

/** Hệ số theo độ hợp giữa công pháp và linh căn. Linh căn càng thuần càng lợi, công pháp vô hệ luôn là 1. */
export function fitOf(key, elements) {
  const { element } = TECHNIQUES[key];
  if (!element) return 1;
  const keys = Object.keys(ELEMENTS);
  if (!(elements & (1 << keys.indexOf(element)))) return config.technique.mismatch;
  const size = keys.filter((_, index) => elements & (1 << index)).length;
  return 1 + (keys.length - size) * config.technique.pureBonus;
}

/** Tác dụng (%) của một công pháp với linh căn và thuần thục cho trước, theo các khóa trong EFFECTS. */
export function bonusOf(key, elements, exp) {
  const { element, grade, base = BASE[element ?? 'none'] } = TECHNIQUES[key];
  const rate =
    GRADES[grade].rate * fitOf(key, elements) * (1 + (levelOf(exp) - 1) * config.technique.levelBonus);
  return Object.fromEntries(EFFECTS.map((name) => [name, base[name] * rate]));
}
/** Tác dụng của công pháp đang vận hành. */
export const techniqueBonus = (row) => bonusOf(row.technique, row.elements, row.technique_exp);
