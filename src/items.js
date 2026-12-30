import catalog from './catalog/vat-pham.json' with { type: 'json' };
import { number } from './format.js';

/** Số phẩm của đan. Phẩm 1 thấp nhất, phẩm 9 cao nhất. */
export const PILL_GRADES = 9;
const { grades: GROWTH, battlePills, formations, ores: ORE_GRADES, oreEdge, resale } = catalog.settings;

/** Khóa của một loại đan theo phẩm. Phẩm 1 giữ khóa gốc nên đan có từ trước là phẩm 1. */
export const pillKey = (base, grade) => (grade > 1 ? `${base}_p${grade}` : base);

/** Khóa của khoáng thạch theo phẩm chất, từ 1 (hạ phẩm, giữ khóa gốc) đến 4 (cực phẩm). */
export const oreKey = (base, purity) => (purity > 1 ? `${base}_q${purity}` : base);
/** Một phẩm chất của khoáng thạch. */
const refined = (base, { ore, ...item }, index) => {
  const { name, sell } = ORE_GRADES[index];
  return { ...item, base, purity: index + 1, name: index ? `${item.name} ${name}` : item.name, sell: item.sell * sell };
};

const percent = (value) => `${number(Math.round(value * 1000) / 10)}%`;
/** Một phẩm của đan: mọi tác dụng nhân theo `grow`, riêng `keep` (phần vẫn mất) thì chia. */
function graded(base, { note, price, find, ...item }, grade) {
  const rate = 1 + item.grow * (grade - 1);
  const made = { ...item, name: `${item.name} phẩm ${grade}`, base, grade, ...(grade === 1 ? { price, find } : {}) };
  made.sell = Math.round(item.sell * rate);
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
 * Danh mục vật phẩm. `price`: bán trong cửa hàng. `sell`: giá thu mua, không ghi thì tính theo `price`. `find`: trọng số khi nhặt được.
 * `use`: tác dụng khi dùng từ túi đồ. Đan không có `use` được dùng tự động khi đột phá hoặc trong trận.
 * `size`: kích thước trong túi, mặc định 1.
 * `auto`: tự dùng ngay khi nhận được, không vào túi (Thanh Tâm Đan chỉ tự dùng khi đang có trạng thái xấu).
 * Món có `grow` được chia 9 phẩm, mỗi phẩm một khóa (xem pillKey), có thêm `base` và `grade`. Chỉ phẩm 1 có `price` và `find`.
 * Khoáng thạch có `ore` được chia 4 phẩm chất (xem oreKey), có thêm `base` và `purity`. Huyền Thiết không chia phẩm.
 * `aid`: phụ trợ khi luyện khí. `strike`: tự ném vào yêu thú mạnh.
 * Mọi loại đan đều có đan phương trong luyen-dan.json.
 */
export const ITEMS = Object.fromEntries(
  Object.entries(catalog.items)
    .map(([key, item]) => [key, item.sell || !item.price ? item : { ...item, sell: Math.round(item.price * resale) }])
    .flatMap(([key, item]) =>
    item.grow
      ? Array.from({ length: PILL_GRADES }, (_, index) => [pillKey(key, index + 1), graded(key, item, index + 1)])
      : item.ore
      ? ORE_GRADES.map((_, index) => [oreKey(key, index + 1), refined(key, item, index)])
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

/** Khóa mọi phẩm chất của một nguyên liệu, từ thấp đến cao. Món không chia phẩm thì chỉ có chính nó. */
export const oreKeys = (item) => (ITEMS[item].purity ? ORE_GRADES.map((_, index) => oreKey(ITEMS[item].base, index + 1)) : [item]);
/** Các loại khoáng thạch có phẩm chất, theo khóa gốc. */
export const ORES = Object.keys(ITEMS).filter((key) => ITEMS[key].purity === 1);
export const ORE_NAMES = ORE_GRADES.map(({ name }) => name);
/** Trọng số phẩm chất khoáng thạch: [[phẩm, trọng số]]. `edge` là cảnh giới người đào, càng cao càng dễ ra phẩm tốt. */
export const oreWeights = (edge) => ORE_GRADES.map(({ weight }, index) => [index + 1, weight * (1 + edge * oreEdge) ** index]);
/** Số đang có của một nguyên liệu, tính mọi phẩm chất. `stock` là { khóa: số lượng }. */
export const stockOf = (stock, item) => oreKeys(item).reduce((sum, key) => sum + (stock[key] ?? 0), 0);

/** Số lưu ở cột `tran` của một trận bàn, 0 là không có trận. */
export const formationId = (item) => formations.indexOf(item) + 1;
/** Trận pháp đang vận hành: { item, stat, amount, until }, hoặc null. */
export function formation(row, now) {
  const item = formations[row.tran - 1];
  if (!item || !(row.tran_until > now)) return null;
  const { formation: stat, amount } = ITEMS[item].use;
  return { item, stat, amount, until: row.tran_until };
}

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
