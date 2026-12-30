import catalog from '../catalog/the-chat.json' with { type: 'json' };
import { config } from '../config.js';
import { ELEMENTS, TECHNIQUES, elementsOf } from './techniques.js';

export const PHYSIQUE_GRADES = catalog.grades;
export const DEFAULT_PHYSIQUE = catalog.defaultPhysique;
/** Hợp mọi hệ nên luôn có tác dụng gốc. */
const EVERY = 'every';
/**
 * Mọi thể chất. Khóa được lưu trong cơ sở dữ liệu, không được đổi.
 * `luck` tính như điểm khí vận khi gặp và chia cơ duyên, còn lại là % cộng thêm (`haste` là tốc đánh, `speed` là tu luyện).
 */
export const PHYSIQUES = catalog.physiques;
const EFFECTS = {
  attack: 'công',
  defense: 'thủ',
  hp: 'HP',
  haste: 'tốc đánh',
  crit: 'chí mạng',
  speed: 'tu luyện',
  luck: 'khí vận cơ duyên',
};

export const physiqueOf = (row) => PHYSIQUES[row.physique] ?? PHYSIQUES[DEFAULT_PHYSIQUE];

const CRAFTS = { dan: 'luyện đan', khi: 'luyện khí' };
/** Thể chất này có vừa làm nghề `kind` ('dan' hoặc 'khi') vừa tu luyện được không. */
export const canMultitask = (row, kind) => physiqueOf(row).craft?.includes(kind) ?? false;

/** Số thứ trùng hệ với thể chất trong linh căn và công pháp (0-2), hoặc null nếu thể chất không theo một hệ. */
export function resonanceOf(row) {
  const { element } = physiqueOf(row);
  if (!element || element === EVERY) return null;
  return Number(elementsOf(row.elements).includes(element)) + Number(TECHNIQUES[row.technique].element === element);
}

/** Tác dụng sau cộng hưởng: { attack, defense, hp, haste, crit, speed, luck }. */
export function physiqueBonus(row) {
  const physique = physiqueOf(row);
  const rate = config.physique.resonance[resonanceOf(row) ?? 1];
  return Object.fromEntries(Object.keys(EFFECTS).map((key) => [key, (physique[key] ?? 0) * rate]));
}

/** Khí vận khi gặp và chia cơ duyên. */
export const luckOf = (row) => row.khi_van + physiqueBonus(row).luck;

const short = (value) => value.toLocaleString('vi-VN', { maximumFractionDigits: 1 });
/** Tác dụng của thể chất dạng chữ, đã tính cộng hưởng. */
export const physiqueText = (row) =>
  [
    ...Object.entries(physiqueBonus(row))
      .filter(([, value]) => value)
      .map(([key, value]) => `+${short(value)}${key === 'luck' ? '' : '%'} ${EFFECTS[key]}`),
    ...(physiqueOf(row).craft ?? []).map((kind) => `vừa ${CRAFTS[kind]} vừa tu luyện được`),
  ].join(', ') || 'không cộng thêm';

export function physiqueLabel(row) {
  const { name, grade, element } = physiqueOf(row);
  const emoji = ELEMENTS[element]?.emoji ?? (element === EVERY ? '🌌' : '☯️');
  return `${emoji} ${name} (${PHYSIQUE_GRADES[grade]})`;
}

export function resonanceText(row) {
  const count = resonanceOf(row);
  if (count === null) return '';
  const what = ['không cộng hưởng', 'cộng hưởng một phần', 'cộng hưởng hoàn toàn'][count];
  return `hệ ${ELEMENTS[physiqueOf(row).element].name}, ${what} ×${short(config.physique.resonance[count])}`;
}
