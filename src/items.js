import catalog from './catalog/vat-pham.json' with { type: 'json' };

/**
 * Danh mục vật phẩm. `price`: bán trong cửa hàng. `sell`: giá thu mua. `find`: trọng số khi nhặt được.
 * `use`: tác dụng khi dùng từ túi đồ. Đan không có `use` được dùng tự động khi đột phá.
 * `size`: kích thước trong túi, mặc định 1.
 * `auto`: tự dùng ngay khi nhận được, không vào túi (Thanh Tâm Đan chỉ tự dùng khi đang có trạng thái xấu).
 */
export const ITEMS = catalog.items;

/** Mức tăng của đan tăng tốc, theo loại. */
export const BUFFS = Object.fromEntries(
  Object.entries(ITEMS)
    .filter(([, item]) => item.use?.buff)
    .map(([item, { use }]) => [use.buff, { item, rate: use.rate }]),
);

export const itemLabel = (key) => `${ITEMS[key].emoji} ${ITEMS[key].name}`;
export const isItem = (key) => Object.hasOwn(ITEMS, key);
