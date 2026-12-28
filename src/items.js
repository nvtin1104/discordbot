/**
 * Danh mục vật phẩm. `price`: bán trong cửa hàng. `sell`: giá thu mua. `find`: trọng số khi nhặt được.
 * `use`: tác dụng khi dùng từ túi đồ. Đan không có `use` được dùng tự động khi đột phá.
 * `size`: kích thước trong túi, mặc định 1.
 * `auto`: tự dùng ngay khi nhận được, không vào túi (Thanh Tâm Đan chỉ tự dùng khi đang có trạng thái xấu).
 */
export const ITEMS = {
  truc_co: { name: 'Trúc Cơ Đan', emoji: '🟢', price: 500, note: 'Cần để lên Trúc Cơ' },
  ket_dan: { name: 'Kết Kim Đan', emoji: '🟡', price: 1000, note: 'Cần để lên Kim Đan' },
  ket_anh: { name: 'Kết Anh Đan', emoji: '🟣', price: 2000, note: 'Cần để lên Nguyên Anh' },
  hoa_than: { name: 'Hóa Thần Đan', emoji: '🟠', price: 4000, note: 'Cần để lên Hóa Thần' },
  pha_hu: { name: 'Phá Hư Đan', emoji: '🔵', price: 8000, note: 'Cần để lên Luyện Hư' },
  hop_the: { name: 'Hợp Thể Đan', emoji: '🟤', price: 10_000, note: 'Cần để lên Hợp Thể' },
  dai_thua: { name: 'Đại Thừa Đan', emoji: '⚪', price: 11_000, note: 'Cần để lên Đại Thừa' },
  do_kiep: { name: 'Độ Kiếp Đan', emoji: '⚡', price: 12_000, note: 'Cần để lên Độ Kiếp' },
  phi_thang: { name: 'Phi Thăng Đan', emoji: '🌟', price: 20_000, note: 'Cần để lên Chân Tiên' },
  tien_dan: { name: 'Cửu Chuyển Tiên Đan', emoji: '🌈', price: 30_000, note: 'Cần để lên Kim Tiên, Đại La, Đạo Tổ' },
  tu_linh: { name: 'Tụ Linh Đan', emoji: '🌀', price: 600, find: 5, use: { buff: 'all', rate: 0.5, ms: 2 * 3_600_000 }, note: '+50% mọi linh khí trong 2 giờ' },
  an_than: { name: 'An Thần Đan', emoji: '🎧', price: 400, find: 8, use: { buff: 'voice', rate: 1, ms: 2 * 3_600_000 }, note: '+100% linh khí treo voice trong 2 giờ' },
  ngo_dao: { name: 'Ngộ Đạo Đan', emoji: '💬', price: 400, find: 8, use: { buff: 'chat', rate: 1, ms: 2 * 3_600_000 }, note: '+100% linh khí nhắn tin trong 2 giờ' },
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
  tay_tuy: { name: 'Tẩy Tủy Đan', emoji: '💧', find: 1, use: { root: true }, note: 'Đổi ngẫu nhiên các hệ của linh căn, giữ nguyên số hệ và phẩm cấp' },
  hoan_cot: { name: 'Hoán Cốt Đan', emoji: '🦴', price: 5000, find: 1, use: { physique: true }, note: 'Đổi sang thể chất khác cùng phẩm, Phàm Thể không dùng được' },
  thanh_tam: { name: 'Thanh Tâm Đan', emoji: '🍵', price: 300, sell: 60, find: 5, auto: true, use: { cleanse: true }, note: 'Xóa mọi trạng thái xấu' },
  ho_than: { name: 'Hộ Thân Phù', emoji: '📿', price: 500, sell: 100, find: 5, note: 'Để trong túi, tự chặn một kiếp nạn hoặc cứu mạng một lần khi lịch luyện' },
  // Đan dụ yêu, khóa còn giữ từ khi là bùa săn yêu.
  phu_thuong: { name: 'Dụ Yêu Đan', emoji: '🍡', price: 40, note: 'Lắp ở /trangbi, dụ yêu thú thường khi lịch luyện' },
  phu_tinhanh: { name: 'Tinh Anh Dụ Đan', emoji: '🍢', price: 120, note: 'Lắp ở /trangbi, dụ yêu thú tinh anh khi lịch luyện' },
  phu_boss: { name: 'Yêu Vương Dụ Đan', emoji: '👹', price: 300, note: 'Lắp ở /trangbi, dụ Yêu Vương khi lịch luyện' },
  hoi_luc: { name: 'Hồi Lực Đan', emoji: '🧋', price: 250, use: { will: 50 }, note: '+50 nghị lực để lịch luyện' },
  huyen_thiet: { name: 'Huyền Thiết', emoji: '🪨', sell: 60, note: 'Nhặt khi lịch luyện, dùng nâng cấp trang bị và ô' },
  linh_chau: { name: 'Linh Khí Châu', emoji: '🫧', find: 12, auto: true, use: { qi: 30_000 }, note: 'Tự hấp thu ngay, +30.000 linh khí' },
  bi_tich: { name: 'Bí Tịch', emoji: '📖', find: 4, auto: true, use: { book: true }, note: 'Tự lĩnh ngộ một công pháp ngẫu nhiên' },
  ngoc_gian: { name: 'Ngọc Giản', emoji: '🔖', find: 4, auto: true, use: { jade: true }, note: 'Tự lĩnh ngộ một kỹ năng phụ hoặc tuyệt kỹ' },
  dan_phuong: { name: 'Đan Phương', emoji: '📃', find: 5, auto: true, use: { recipe: true }, note: 'Tự học một phương thuốc linh căn, biết hết rồi thì thành dị vật' },
  // Dị vật: nguyên liệu của phương thuốc linh căn, xem roots.js.
  thien_linh_qua: { name: 'Thiên Linh Quả', emoji: '🍑', size: 2, sell: 150, find: 5, note: 'Dị vật, dùng để nâng phẩm cấp linh căn' },
  hoa_linh_hoa: { name: 'Hóa Linh Hoa', emoji: '🥀', size: 2, sell: 150, find: 4, note: 'Dị vật, dùng để loại bỏ một hệ linh căn' },
  hon_nguyen_dich: { name: 'Hỗn Nguyên Linh Dịch', emoji: '🧪', size: 2, sell: 200, find: 3, note: 'Dị vật, dùng để đổi một hệ linh căn' },
  ngu_sac_thach: { name: 'Ngũ Sắc Thạch', emoji: '🪩', size: 2, sell: 250, find: 2, note: 'Dị vật, dùng để bổ sung một hệ linh căn' },
  linh_thao: { name: 'Linh Thảo', emoji: '🌿', sell: 80, find: 40, note: 'Nhặt được, bán lấy linh thạch' },
  yeu_dan: { name: 'Yêu Đan', emoji: '🔮', sell: 300, find: 13, note: 'Rơi khi hạ yêu thú, cần để đột phá, bán được linh thạch' },
};

/** Mức tăng của đan tăng tốc, theo loại. */
export const BUFFS = Object.fromEntries(
  Object.entries(ITEMS)
    .filter(([, item]) => item.use?.buff)
    .map(([item, { use }]) => [use.buff, { item, rate: use.rate }]),
);

export const itemLabel = (key) => `${ITEMS[key].emoji} ${ITEMS[key].name}`;
export const isItem = (key) => Object.hasOwn(ITEMS, key);
