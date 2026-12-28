import { config } from './config.js';
import { ELEMENTS, TECHNIQUES, levelOf } from './techniques.js';

/** Loại kỹ năng. `cooldown` là số lượt của mình giữa hai lần tung. Bị động có tác dụng ngay khi học, không chiếm ô. */
export const SKILL_TYPES = {
  main: { name: 'Kỹ năng chính', cooldown: 4 },
  sub: { name: 'Kỹ năng phụ', cooldown: 6 },
  ultimate: { name: 'Tuyệt kỹ', cooldown: 7 },
  passive: { name: 'Bị động' },
};
const skill = (name, element, type, effect) => ({ name, element, type, ...effect });
/**
 * Mọi kỹ năng. Khóa được lưu trong cơ sở dữ liệu, không được đổi. `power` nhân sát thương của đòn đó.
 * `pierce`: bỏ qua phần thủ. `heal`, `shield`: theo HP tối đa. `slow`: giảm tốc đánh đối thủ. `burn`: theo công, mỗi lượt.
 * Bị động dùng `bonus`, tính bằng %.
 */
export const SKILLS = {
  kim_1: skill('Kim Quang Trảm', 'kim', 'main', { power: 1.4, pierce: 0.4 }),
  kim_2: skill('Vạn Kiếm Tề Phát', 'kim', 'sub', { power: 1.55, pierce: 0.4 }),
  kim_3: skill('Kim Cang Phục Ma', 'kim', 'ultimate', { power: 1.8, pierce: 0.5 }),
  kim_tam: skill('Kiếm Tâm', 'kim', 'passive', { bonus: { crit: 2 } }),
  moc_1: skill('Vạn Đằng Triền', 'moc', 'main', { power: 1.1, heal: 0.04 }),
  moc_2: skill('Khô Mộc Phùng Xuân', 'moc', 'sub', { power: 1.2, heal: 0.055 }),
  moc_3: skill('Thanh Đế Ấn', 'moc', 'ultimate', { power: 1.35, heal: 0.07 }),
  moc_tam: skill('Sinh Cơ', 'moc', 'passive', { bonus: { hp: 3 } }),
  thuy_1: skill('Thủy Tiễn', 'thuy', 'main', { power: 1.35, slow: 0.1 }),
  thuy_2: skill('Băng Phong Thiên Lý', 'thuy', 'sub', { power: 1.7, slow: 0.12 }),
  thuy_3: skill('Bắc Minh Thôn Hải', 'thuy', 'ultimate', { power: 2, slow: 0.15 }),
  thuy_tam: skill('Nhu Thủy', 'thuy', 'passive', { bonus: { defense: 5 } }),
  hoa_1: skill('Hỏa Cầu Thuật', 'hoa', 'main', { power: 1.1, burn: 0.14 }),
  hoa_2: skill('Hỏa Long Phá', 'hoa', 'sub', { power: 1.2, burn: 0.16 }),
  hoa_3: skill('Cửu Dương Phần Thế', 'hoa', 'ultimate', { power: 1.35, burn: 0.18 }),
  hoa_tam: skill('Nhiệt Huyết', 'hoa', 'passive', { bonus: { haste: 2 } }),
  tho_1: skill('Địa Thứ', 'tho', 'main', { power: 1.1, shield: 0.045 }),
  tho_2: skill('Thái Sơn Áp Đỉnh', 'tho', 'sub', { power: 1.2, shield: 0.06 }),
  tho_3: skill('Thiên Băng Địa Liệt', 'tho', 'ultimate', { power: 1.25, shield: 0.07 }),
  tho_tam: skill('Bàn Thạch', 'tho', 'passive', { bonus: { defense: 3 } }),
  vo_1: skill('Linh Khí Chưởng', null, 'main', { power: 1.5 }),
  vo_2: skill('Tụ Linh Chỉ', null, 'main', { power: 1.6 }),
  vo_3: skill('Hư Không Chỉ', null, 'sub', { power: 1.75 }),
  vo_4: skill('Hỗn Nguyên Nhất Khí', null, 'sub', { power: 1.85 }),
  vo_5: skill('Hồng Mông Khai Thiên', null, 'ultimate', { power: 2.15 }),
  vo_tam: skill('Tĩnh Tâm', null, 'passive', { bonus: { hp: 2 } }),
};
export const DEFAULT_SKILL = 'vo_1';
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
    ...Object.fromEntries(SCALED.filter((name) => base[name]).map((name) => [name, base[name] * rate])),
  };
}

const percent = (value) => `${(value * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`;
const BONUS = { crit: 'chí mạng', hp: 'HP', defense: 'thủ', haste: 'tốc đánh' };
export function skillText(key, level = 1) {
  if (isPassive(key)) {
    return Object.entries(SKILLS[key].bonus).map(([name, value]) => `+${value}% ${BONUS[name]}`).join(', ');
  }
  const { power, pierce, heal, shield, slow, burn, cooldown } = skillAt(key, level);
  return [
    `sát thương ×${power.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}`,
    pierce && `bỏ qua ${percent(pierce)} thủ`,
    heal && `hồi ${percent(heal)} HP`,
    shield && `khiên ${percent(shield)} HP`,
    slow && `giảm ${percent(slow)} tốc đánh địch`,
    burn && `đốt ${percent(burn)} công mỗi lượt`,
    `hồi chiêu ${cooldown} lượt`,
  ].filter(Boolean).join(', ');
}
