import catalog from '../catalog/vat-pham.json' with { type: 'json' };
import realmsCatalog from '../catalog/canh-gioi.json' with { type: 'json' };
import { number } from '../format.js';

/** Số Yêu Đan cùng bậc để dung hợp lên 1 viên bậc kế. */
export const CORE_MERGE_COST = 3;
/** Khóa của Yêu Đan theo cảnh giới (0 giữ khóa gốc `yeu_dan`). */
export const coreKey = (realm = 0) => (realm > 0 ? `yeu_dan_c${Math.min(realm, realmsCatalog.realms.length - 1)}` : 'yeu_dan');
/** Danh sách khóa của toàn bộ 13 bậc Yêu Đan tương ứng 13 cảnh giới. */
export const CORE_KEYS = realmsCatalog.realms.map((_, index) => coreKey(index));

/** Số phẩm của đan. Phẩm 1 thấp nhất, phẩm 9 cao nhất. */
export const PILL_GRADES = 9;
const { grades: GROWTH, battlePills, formations, ores: ORE_GRADES, oreEdge, resale, absorb } = catalog.settings;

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
/** Một phẩm của đan: mọi tác dụng nhân theo `grow`, riêng `keep` (phần vẫn mất) thì chia. `share` là phần tác dụng hấp thu được. */
function graded(base, { note, price, find, ...item }, grade, share = 1) {
  const growth = 1 + item.grow * (grade - 1);
  const rate = growth * share;
  const made = { ...item, name: `${item.name} phẩm ${grade}`, base, grade, ...(grade === 1 ? { price, find } : {}) };
  made.sell = Math.round(item.sell * growth);
  for (const key of ['chance', 'energy', 'heal']) if (item[key]) made[key] = item[key] * rate;
  if (item.keep) made.keep = 1 - (1 - item.keep / growth) * share;
  if (item.use) {
    made.use = { ...item.use };
    for (const key of ['qi', 'will', 'train', 'rate', 'amount']) if (item.use[key]) made.use[key] = item.use[key] * rate;
  }
  const { qi, will, train, rate: buff, amount } = made.use ?? {};
  const whole = qi ?? will ?? train ?? made.energy;
  const value = whole ? number(Math.round(whole)) : amount ? percent(amount / 100) : percent(buff ?? made.chance ?? made.heal ?? 1 - made.keep);
  return { ...made, note: note.replace('{x}', value) };
}

/** Danh mục trước khi chia phẩm. */
const ITEMS_RAW = Object.fromEntries(
  Object.entries(catalog.items).map(([key, item]) => [key, item.sell || !item.price ? item : { ...item, sell: Math.round(item.price * resale) }]),
);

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
  Object.entries(ITEMS_RAW)
    .flatMap(([key, item]) =>
    key === 'yeu_dan'
      ? realmsCatalog.realms.map((realm, index) => {
          const qi = Math.round(item.use.qi * 1.4 ** index);
          const sell = Math.round(item.sell * 1.5 ** index);
          return [
            coreKey(index),
            {
              name: `${item.name} (${realm.name})`,
              emoji: item.emoji,
              size: 0,
              coreRealm: index,
              sell,
              ...(index === 0 ? { find: item.find } : {}),
              use: { qi },
              note: `Hấp thu +${number(qi)} linh khí, ghép ${CORE_MERGE_COST} lên bậc kế`,
            },
          ];
        })
      : item.grow
      ? Array.from({ length: PILL_GRADES }, (_, index) => [pillKey(key, index + 1), graded(key, item, index + 1)])
      : item.ore
      ? ORE_GRADES.map((_, index) => [oreKey(key, index + 1), refined(key, item, index)])
      : [[key, item]],
  ),
);

export const coreRealmOf = (item) => ITEMS[item]?.coreRealm ?? -1;
export const isCore = (item) => coreRealmOf(item) >= 0;

/** Đan tăng tốc phẩm 1 theo loại: { all, voice, chat }. */
export const BUFFS = Object.fromEntries(
  Object.entries(ITEMS)
    .filter(([, item]) => item.use?.buff && item.grade === 1)
    .map(([item, { use }]) => [use.buff, item]),
);

/** Khoảng phẩm đan mà một cảnh giới hấp thu trọn vẹn: { low, high }. */
export function pillRange(realm) {
  const shift = Math.floor(realm / absorb.step);
  return { low: Math.min(absorb.low + shift, PILL_GRADES), high: Math.min(absorb.high + shift, PILL_GRADES) };
}
/** Phần tác dụng còn lại khi dùng đan phẩm thấp hơn khoảng hấp thu. */
export const pillShare = (grade, realm) => Math.max(absorb.min, 1 - absorb.decay * Math.max(0, pillRange(realm).low - grade));
const absorbed = new Map();
/**
 * Vật phẩm với tác dụng và ghi chú đúng cho người dùng ở cảnh giới đó. Đan phẩm quá cao chỉ có tác dụng như phẩm cao nhất
 * hấp thu được, phẩm quá thấp thì yếu đi. Món không chia phẩm giữ nguyên. Chỉ dùng cho tác dụng, tên và giá lấy ở ITEMS.
 */
export function pillFor(item, realm) {
  const { base, grade } = ITEMS[item];
  if (!grade) return ITEMS[item];
  const level = Math.min(grade, pillRange(realm).high);
  const share = pillShare(grade, realm);
  if (share === 1) return ITEMS[pillKey(base, level)];
  const key = `${base}:${level}:${share}`;
  if (!absorbed.has(key)) absorbed.set(key, graded(base, ITEMS_RAW[base], level, share));
  return absorbed.get(key);
}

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
  const { battle: stat, amount } = pillFor(item, row.realm).use;
  return { item, stat, amount, until: row.war_until };
}

export const itemLabel = (key) => `${ITEMS[key].emoji} ${ITEMS[key].name}`;
export const isItem = (key) => Object.hasOwn(ITEMS, key);
