import catalog from '../catalog/tinh-cach.json' with { type: 'json' };
import { config } from '../config.js';
import { GRADES, TECHNIQUES } from './techniques.js';

/** Các tính cách. Dữ liệu lưu số thứ tự từ 1 trong hai cột tinh_cach và tinh_cach_phu, 0 là chưa có. */
export const TRAITS = catalog.traits;
const KEYS = Object.keys(TRAITS);
export const AXES = ['courage', 'greed', 'study', 'warmth', 'caution'];

/** Giới tính, theo số lưu ở cột gioi_tinh. Người chơi chưa chọn thì ẩn. `call` là cách NPC gọi người đó. */
export const GENDERS = [
  { name: 'Ẩn', emoji: '🎭', call: 'đạo hữu' },
  { name: 'Nam', emoji: '♂️', call: 'huynh đài' },
  { name: 'Nữ', emoji: '♀️', call: 'cô nương' },
];

/** Bốc tính cách chính và phụ khác nhau: { tinh_cach, tinh_cach_phu }. */
export function rollTraits(random) {
  const first = Math.floor(random() * KEYS.length);
  const second = (first + 1 + Math.floor(random() * (KEYS.length - 1))) % KEYS.length;
  return { tinh_cach: first + 1, tinh_cach_phu: second + 1 };
}

const traitsOf = (row) => [row.tinh_cach, row.tinh_cach_phu].map((id) => TRAITS[KEYS[id - 1]]);
export const hasTraits = (row) => Boolean(TRAITS[KEYS[row.tinh_cach - 1]]);
export const traitLabel = ({ name, emoji }) => `${emoji} ${name}`;
export const natureText = (row) => traitsOf(row).filter(Boolean).map(traitLabel).join(', ') || 'Chưa bộc lộ';
export const natureLines = (row) => traitsOf(row).filter(Boolean).map((trait, index) => `**${traitLabel(trait)}** (${index ? 'phụ' : 'chính'}): ${trait.note}`);

/** Điểm từng nét tính cách: { courage, greed, study, warmth, caution }. Chưa có tính cách thì đều là 0. */
export function natureOf(row) {
  const [first, second] = traitsOf(row);
  return Object.fromEntries(AXES.map((axis) => [axis, (first?.[axis] ?? 0) + (second?.[axis] ?? 0) * config.personality.secondShare]));
}

/** Tổng điểm các nét theo trọng số { nét: trọng số }. */
export const lean = (nature, weights) => Object.entries(weights).reduce((sum, [axis, weight]) => sum + nature[axis] * weight, 0);

/** Trọng số chuyện gặp trên đường sau khi tính tính cách. */
export function outcomesFor(row, outcomes) {
  const nature = natureOf(row);
  const { outcomes: leans, minOutcome } = config.personality;
  return Object.fromEntries(Object.entries(outcomes).map(([key, weight]) => [key, weight * Math.max(minOutcome, 1 + lean(nature, leans[key] ?? {}))]));
}

/** Sức yêu thú trong mắt người này: gan dạ thì coi thường, cẩn trọng thì đề phòng. */
export function dread(row) {
  const { courage, caution } = natureOf(row);
  return 1 - (courage - caution) * config.personality.fightStep;
}

/** Giá cao nhất tự trả cho món hàng trị giá `worth`. */
export function willingPrice(row, { worth, formula }) {
  const { rate, traits, maxRate } = config.personality.trade;
  const { study, ...others } = traits;
  return Math.floor(worth * Math.min(maxRate, rate + lean(natureOf(row), formula ? traits : others)));
}

/** Vị trí công pháp tự chọn trong truyền thừa: người liều hoặc tham chọn phẩm cao nhất, người khác nghe theo thứ tự hợp nhất. */
export function legacyChoice(row, keys) {
  const { courage, greed, caution } = natureOf(row);
  if (courage + greed <= caution) return 0;
  const rate = (key) => GRADES[TECHNIQUES[key].grade].rate;
  return keys.reduce((best, key, index) => (rate(key) > rate(keys[best]) ? index : best), 0);
}
