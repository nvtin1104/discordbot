/**
 * Danh mục vật phẩm. `price`: bán trong cửa hàng. `sell`: giá thu mua. `find`: trọng số khi nhặt được.
 * `use`: tác dụng khi dùng từ túi đồ. Đan không có `use` được dùng tự động khi đột phá.
 */
export const ITEMS = {
  truc_co: { name: 'Trúc Cơ Đan', emoji: '🟢', price: 500, note: 'Cần để lên Trúc Cơ' },
  ket_anh: { name: 'Kết Anh Đan', emoji: '🟣', price: 2000, note: 'Cần để lên Nguyên Anh' },
  pha_hu: { name: 'Phá Hư Đan', emoji: '🔵', price: 8000, note: 'Cần để lên Luyện Hư' },
  do_kiep: { name: 'Độ Kiếp Đan', emoji: '⚡', price: 12_000, note: 'Cần để lên Độ Kiếp' },
  phi_thang: { name: 'Phi Thăng Đan', emoji: '🌟', price: 20_000, note: 'Cần để lên Chân Tiên' },
  tu_khi: { name: 'Tụ Khí Đan', emoji: '💊', price: 300, find: 25, use: { qi: 20_000 }, note: '+20.000 linh khí' },
  boi_nguyen: { name: 'Bồi Nguyên Đan', emoji: '🔴', price: 1200, find: 5, use: { qi: 100_000 }, note: '+100.000 linh khí' },
  pha_chuong: {
    name: 'Phá Chướng Đan',
    emoji: '🔶',
    price: 1000,
    find: 8,
    use: { flag: 'boost' },
    chance: 0.15,
    note: '+15% tỉ lệ cho lần đột phá tới',
  },
  ho_mach: {
    name: 'Hộ Mạch Đan',
    emoji: '🛡️',
    price: 800,
    find: 8,
    use: { flag: 'guard' },
    keep: 0.5,
    note: 'Giảm nửa linh khí mất ở lần đột phá thất bại tới',
  },
  tay_tuy: { name: 'Tẩy Tủy Đan', emoji: '💧', price: 5000, find: 1, use: { root: true }, note: 'Đổi sang linh căn ngẫu nhiên khác' },
  linh_thao: { name: 'Linh Thảo', emoji: '🌿', sell: 80, find: 40, note: 'Nhặt được, bán lấy linh thạch' },
  yeu_dan: { name: 'Yêu Đan', emoji: '🔮', sell: 300, find: 13, note: 'Nhặt được, bán lấy linh thạch' },
};

export const itemLabel = (key) => `${ITEMS[key].emoji} ${ITEMS[key].name}`;
export const isItem = (key) => Object.hasOwn(ITEMS, key);
