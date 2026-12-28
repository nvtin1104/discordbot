import { config } from '../config.js';
import { ITEMS } from '../items.js';
import { REALMS } from '../realms.js';

const TYPE = { sub: 1, string: 3, integer: 4, user: 6, channel: 7 };
const user = (name, description, required = true) => ({ type: TYPE.user, name, description, required });
const points = (name, description, min, max) => ({
  type: TYPE.integer,
  name,
  description,
  required: true,
  min_value: min,
  max_value: max,
});
const bet = points('cuoc', 'Số linh thạch cược', config.blackjack.minBet, config.blackjack.maxBet);
const choices = (name, description, items) => ({
  type: TYPE.string,
  name,
  description,
  required: true,
  choices: Object.entries(items).map(([value, label]) => ({ name: label, value })),
});

export const SIDES = { tai: 'Tài (11-17)', xiu: 'Xỉu (4-10)' };
export const ANIMALS = { bau: '🍐 Bầu', cua: '🦀 Cua', tom: '🦐 Tôm', ca: '🐟 Cá', ga: '🐓 Gà', nai: '🦌 Nai' };

/** Các cảnh giới để chọn role mốc trong /caidat. */
export const realmChoices = REALMS.map(({ name }, value) => ({ name, value }));

const shopItems = Object.fromEntries(
  Object.entries(ITEMS)
    .filter(([, item]) => item.price)
    .map(([key, { name, price }]) => [key, `${name} (${price.toLocaleString('vi-VN')} linh thạch)`]),
);

/** Các lệnh dùng chung cho hai bản, dạng JSON của Discord. */
export const commandData = [
  { name: 'diemdanh', description: 'Điểm danh hằng ngày để nhận linh thạch và linh khí' },
  {
    name: 'hoso',
    description: 'Xem hồ sơ tu tiên: cảnh giới, linh khí, linh thạch và chỉ số',
    options: [user('thanhvien', 'Thành viên muốn xem (mặc định là bạn)', false)],
  },
  { name: 'dotpha', description: 'Xem điều kiện và đột phá lên cảnh giới mới' },
  { name: 'canhgioi', description: 'Xem danh sách các cảnh giới' },
  { name: 'chiso', description: 'Xem và cộng điểm tiềm năng vào chỉ số cá nhân' },
  { name: 'cuahang', description: 'Mở cửa hàng đan dược' },
  {
    name: 'mua',
    description: 'Mua đan dược bằng linh thạch',
    options: [
      choices('vatpham', 'Món muốn mua', shopItems),
      { ...points('soluong', 'Số lượng (mặc định 1)', 1, 99), required: false },
    ],
  },
  { name: 'tuido', description: 'Xem túi đồ, dùng đan dược và bán vật phẩm nhặt được' },
  {
    name: 'top',
    description: 'Bảng xếp hạng máy chủ',
    options: [choices('loai', 'Xếp theo cảnh giới hay linh thạch', { canhgioi: 'Cảnh giới', linhthach: 'Linh thạch' })],
  },
  {
    name: 'banxidach',
    description: 'Mở bàn xì dách và mời người khác cùng chơi với nhà cái',
    options: [
      bet,
      user('moi1', 'Người muốn mời', false),
      user('moi2', 'Người muốn mời', false),
      user('moi3', 'Người muốn mời', false),
    ],
  },
  {
    name: 'oantuti',
    description: 'Thách một người chơi oẳn tù tì ăn linh thạch',
    options: [user('doithu', 'Đối thủ'), bet],
  },
  { name: 'taixiu', description: 'Đoán tổng 3 xúc xắc', options: [choices('cua', 'Cửa đặt', SIDES), bet] },
  { name: 'baucua', description: 'Chơi bầu cua tôm cá', options: [choices('con', 'Con muốn đặt', ANIMALS), bet] },
  {
    name: 'chuyenlinhthach',
    description: 'Chuyển linh thạch cho thành viên khác',
    options: [user('thanhvien', 'Người nhận'), points('soluong', 'Số linh thạch chuyển', 1, 1_000_000)],
  },
  { name: 'lichsu', description: 'Xem các lần cộng, trừ linh thạch gần đây của bạn' },
  { name: 'chuoiserver', description: 'Xem chuỗi điểm danh của cả máy chủ' },
];

/** Thêm vào lệnh /caidat của mỗi bản. */
export const settingsSubcommands = [
  {
    type: TYPE.sub,
    name: 'setup',
    description: 'Tạo kênh setup riêng cho quản trị, có bảng chỉnh cài đặt',
    options: [
      {
        type: TYPE.channel,
        name: 'kenh',
        description: 'Dùng kênh có sẵn thay vì tạo kênh mới',
        channel_types: [0],
      },
    ],
  },
  {
    type: TYPE.sub,
    name: 'linhthach',
    description: 'Cộng hoặc trừ linh thạch của thành viên',
    options: [
      user('thanhvien', 'Thành viên'),
      points('soluong', 'Số linh thạch, số âm để trừ', -1_000_000, 1_000_000),
    ],
  },
];
