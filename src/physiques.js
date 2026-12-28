import { config } from './config.js';
import { ELEMENTS, TECHNIQUES, elementsOf } from './techniques.js';

export const PHYSIQUE_GRADES = {
  pham: 'Phàm phẩm',
  linh: 'Linh phẩm',
  thanh: 'Thánh phẩm',
  than: 'Thần phẩm',
};
export const DEFAULT_PHYSIQUE = 'pham';
/** Hợp mọi hệ nên luôn có tác dụng gốc. */
const EVERY = 'every';
/**
 * Mọi thể chất. Khóa được lưu trong cơ sở dữ liệu, không được đổi.
 * `luck` tính như điểm khí vận khi gặp và chia cơ duyên, còn lại là % cộng thêm (`haste` là tốc đánh, `speed` là tu luyện).
 */
export const PHYSIQUES = {
  pham: { name: 'Phàm Thể', grade: 'pham' },
  kim_linh: { name: 'Canh Kim Kiếm Thể', grade: 'linh', element: 'kim', attack: 4, crit: 2 },
  moc_linh: { name: 'Thanh Mộc Linh Thể', grade: 'linh', element: 'moc', hp: 5, speed: 6 },
  thuy_linh: { name: 'Huyền Thủy Linh Thể', grade: 'linh', element: 'thuy', speed: 12, defense: 3 },
  hoa_linh: { name: 'Xích Viêm Linh Thể', grade: 'linh', element: 'hoa', attack: 3, haste: 2 },
  tho_linh: { name: 'Hậu Thổ Linh Thể', grade: 'linh', element: 'tho', defense: 8, hp: 2 },
  phong_linh: { name: 'Phong Linh Thể', grade: 'linh', haste: 5 },
  ngo_dao: { name: 'Ngộ Đạo Thể', grade: 'linh', speed: 15 },
  phuc_van: { name: 'Phúc Vận Thể', grade: 'linh', luck: 6 },
  kim_thanh: { name: 'Thái Bạch Kiếm Thể', grade: 'thanh', element: 'kim', attack: 8, crit: 4 },
  moc_thanh: { name: 'Trường Sinh Thể', grade: 'thanh', element: 'moc', hp: 10, speed: 12 },
  thuy_thanh: { name: 'Huyền Âm Thể', grade: 'thanh', element: 'thuy', speed: 22, defense: 6 },
  hoa_thanh: { name: 'Thuần Dương Thể', grade: 'thanh', element: 'hoa', attack: 6, haste: 5 },
  tho_thanh: { name: 'Đại Địa Bất Diệt Thể', grade: 'thanh', element: 'tho', defense: 14, hp: 5 },
  loi_dinh: { name: 'Lôi Đình Thể', grade: 'thanh', haste: 10 },
  dao_the: { name: 'Tiên Thiên Đạo Thể', grade: 'thanh', speed: 28 },
  thien_van: { name: 'Thiên Vận Thể', grade: 'thanh', luck: 12 },
  hon_don: { name: 'Hỗn Độn Thể', grade: 'than', element: EVERY, haste: 3, attack: 3, defense: 4, hp: 4, speed: 20, luck: 6 },
};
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
  Object.entries(physiqueBonus(row))
    .filter(([, value]) => value)
    .map(([key, value]) => `+${short(value)}${key === 'luck' ? '' : '%'} ${EFFECTS[key]}`)
    .join(', ') || 'không cộng thêm';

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
