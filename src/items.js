import catalog from './catalog/vat-pham.json' with { type: 'json' };
import { number } from './format.js';

/** Số phẩm của đan. Phẩm 1 thấp nhất, phẩm 9 cao nhất. */
export const PILL_GRADES = 9;
const { grades: GROWTH, battlePills } = catalog.settings;

/** Khóa của một loại đan theo phẩm. Phẩm 1 giữ khóa gốc nên đan có từ trước là phẩm 1. */
export const pillKey = (base, grade) => (grade > 1 ? `${base}_p${grade}` : base);

const percent = (value) => `${number(Math.round(value * 1000) / 10)}%`;
/** Một phẩm của đan: mọi tác dụng nhân theo `grow`, riêng `keep` (phần vẫn mất) thì chia. */
function graded(base, { note, price, find, ...item }, grade) {
  const rate = 1 + item.grow * (grade - 1);
  const made = { ...item, name: `${item.name} phẩm ${grade}`, base, grade, ...(grade === 1 ? { price, find } : {}) };
  for (const key of ['chance', 'energy', 'heal']) if (item[key]) made[key] = item[key] * rate;
  if (item.keep) made.keep = item.keep / rate;
  if (item.use) {
    made.use = { ...item.use };
    for (const key of ['qi', 'will', 'train', 'rate', 'amount']) if (item.use[key]) made.use[key] = item.use[key] * rate;
  }
  const { qi, will, train, rate: buff, amount } = made.use ?? {};
  const whole = qi ?? will ?? train ?? made.energy;
  const value = whole ? number(Math.round(whole)) : amount ? percent(amount / 100) : percent(buff ?? made.chance ?? made.heal ?? 1 - made.keep);
  return { ...made, note: note.replace('{x}', value) };
}

/**
 * Danh mục vật phẩm. `price`: bán trong cửa hàng. `sell`: giá thu mua. `find`: trọng số khi nhặt được.
 * `use`: tác dụng khi dùng từ túi đồ. Đan không có `use` được dùng tự động khi đột phá hoặc trong trận.
 * `size`: kích thước trong túi, mặc định 1.
 * `auto`: tự dùng ngay khi nhận được, không vào túi (Thanh Tâm Đan chỉ tự dùng khi đang có trạng thái xấu).
 * Món có `grow` được chia 9 phẩm, mỗi phẩm một khóa (xem pillKey), có thêm `base` và `grade`. Chỉ phẩm 1 có `price` và `find`.
 * Mọi loại đan đều có đan phương trong luyen-dan.json.
 */
export const ITEMS = Object.fromEntries(
  Object.entries(catalog.items).flatMap(([key, item]) =>
    item.grow
      ? Array.from({ length: PILL_GRADES }, (_, index) => [pillKey(key, index + 1), graded(key, item, index + 1)])
      : [[key, item]],
  ),
);

/** Đan tăng tốc phẩm 1 theo loại: { all, voice, chat }. */
export const BUFFS = Object.fromEntries(
  Object.entries(ITEMS)
    .filter(([, item]) => item.use?.buff && item.grade === 1)
    .map(([item, { use }]) => [use.buff, item]),
);

/** Hệ số tác dụng của đan linh khí theo cảnh giới người dùng. */
export const pillRealmRate = (realm) => catalog.settings.realmPower ** realm;

/** Trọng số phẩm của đan nhặt được: [[phẩm, trọng số]]. */
export const FOUND_GRADES = GROWTH.map((weight, index) => [index + 1, weight]);

/** Số lưu ở cột `war_pill` của một loại đan chiến đấu, 0 là chưa dùng. */
export const battlePillId = (base) => battlePills.indexOf(base) + 1;
/** Đan chiến đấu còn tác dụng: { item, stat, amount, until }, hoặc null. */
export function battlePill(row, now) {
  const base = battlePills[row.war_pill - 1];
  if (!base || !(row.war_until > now)) return null;
  const item = pillKey(base, row.war_rank);
  const { battle: stat, amount } = ITEMS[item].use;
  return { item, stat, amount, until: row.war_until };
}

export const itemLabel = (key) => `${ITEMS[key].emoji} ${ITEMS[key].name}`;
export const isItem = (key) => Object.hasOwn(ITEMS, key);
