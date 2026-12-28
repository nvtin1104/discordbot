import { config } from './config.js';

/** Ngũ hành. Thứ tự là vị trí bit trong cột `elements`, không được đổi. `beats` là hệ bị khắc. */
export const ELEMENTS = {
  kim: { name: 'Kim', emoji: '⚙️', beats: 'moc' },
  moc: { name: 'Mộc', emoji: '🌳', beats: 'tho' },
  thuy: { name: 'Thủy', emoji: '🌊', beats: 'hoa' },
  hoa: { name: 'Hỏa', emoji: '🔥', beats: 'kim' },
  tho: { name: 'Thổ', emoji: '🪨', beats: 'thuy' },
};
/** Các hệ có trong `elements` (mỗi bit một hệ). */
export const elementsOf = (elements) => Object.keys(ELEMENTS).filter((_, index) => elements & (1 << index));
/** Phẩm cấp. `rate` nhân với tác dụng gốc của hệ. */
export const GRADES = {
  pham: { name: 'Phàm phẩm', rate: 0 },
  hoang: { name: 'Hoàng phẩm', rate: 1 },
  huyen: { name: 'Huyền phẩm', rate: 2 },
  dia: { name: 'Địa phẩm', rate: 3 },
  thien: { name: 'Thiên phẩm', rate: 4 },
};
/** Tác dụng gốc theo hệ, tính bằng %. */
const BASE = {
  kim: { speed: 5, attack: 8, defense: 2, hp: 2 },
  moc: { speed: 8, attack: 2, defense: 2, hp: 8 },
  thuy: { speed: 12, attack: 3, defense: 3, hp: 3 },
  hoa: { speed: 6, attack: 9, defense: 0, hp: 2 },
  tho: { speed: 5, attack: 1, defense: 8, hp: 6 },
  none: { speed: 6, attack: 3, defense: 3, hp: 3 },
};
const EFFECTS = ['speed', 'attack', 'defense', 'hp'];
export const DEFAULT_TECHNIQUE = 'dan_khi';

const make = (name, grade, element, skill) => ({
  name,
  grade,
  element,
  skill,
});
/** Mọi công pháp. `skill` là kỹ năng học kèm, xem skills.js. Khóa được lưu trong cơ sở dữ liệu, không được đổi. */
export const TECHNIQUES = {
  dan_khi: make('Dẫn Khí Quyết', 'pham', null, 'vo_1'),
  tu_linh_quyet: make('Tụ Linh Quyết', 'hoang', null, 'vo_2'),
  kim_1: make('Canh Kim Quyết', 'hoang', 'kim', 'kim_1'),
  moc_1: make('Thanh Mộc Quyết', 'hoang', 'moc', 'moc_1'),
  thuy_1: make('Nhược Thủy Quyết', 'hoang', 'thuy', 'thuy_1'),
  hoa_1: make('Xích Hỏa Quyết', 'hoang', 'hoa', 'hoa_1'),
  tho_1: make('Hậu Thổ Quyết', 'hoang', 'tho', 'tho_1'),
  thai_hu: make('Thái Hư Công', 'huyen', null, 'vo_3'),
  kim_2: make('Vạn Kiếm Quy Tông', 'huyen', 'kim', 'kim_2'),
  moc_2: make('Trường Xuân Công', 'huyen', 'moc', 'moc_2'),
  thuy_2: make('Huyền Băng Công', 'huyen', 'thuy', 'thuy_2'),
  hoa_2: make('Phần Thiên Công', 'huyen', 'hoa', 'hoa_2'),
  tho_2: make('Bàn Sơn Công', 'huyen', 'tho', 'tho_2'),
  hon_nguyen: make('Hỗn Nguyên Công', 'dia', null, 'vo_4'),
  kim_3: make('Bất Diệt Kim Thân', 'dia', 'kim', 'kim_3'),
  moc_3: make('Thanh Đế Trường Sinh Kinh', 'dia', 'moc', 'moc_3'),
  thuy_3: make('Bắc Minh Thần Công', 'dia', 'thuy', 'thuy_3'),
  hoa_3: make('Cửu Dương Chân Kinh', 'dia', 'hoa', 'hoa_3'),
  tho_3: make('Huyền Hoàng Kinh', 'dia', 'tho', 'tho_3'),
  hong_mong: make('Hồng Mông Đạo Kinh', 'thien', null, 'vo_5'),
};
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

/** Tác dụng (%) của một công pháp với linh căn và thuần thục cho trước: { speed, attack, defense, hp }. */
export function bonusOf(key, elements, exp) {
  const { element, grade } = TECHNIQUES[key];
  const rate =
    GRADES[grade].rate * fitOf(key, elements) * (1 + (levelOf(exp) - 1) * config.technique.levelBonus);
  const base = BASE[element ?? 'none'];
  return Object.fromEntries(EFFECTS.map((name) => [name, base[name] * rate]));
}
/** Tác dụng của công pháp đang vận hành. */
export const techniqueBonus = (row) => bonusOf(row.technique, row.elements, row.technique_exp);
