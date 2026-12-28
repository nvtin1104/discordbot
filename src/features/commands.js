import { config } from '../config.js';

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
const bet = points('cuoc', 'Số điểm cược', config.blackjack.minBet, config.blackjack.maxBet);
const choices = (name, description, items) => ({
  type: TYPE.string,
  name,
  description,
  required: true,
  choices: Object.entries(items).map(([value, label]) => ({ name: label, value })),
});

export const SIDES = { tai: 'Tài (11-17)', xiu: 'Xỉu (4-10)' };
export const ANIMALS = { bau: '🍐 Bầu', cua: '🦀 Cua', tom: '🦐 Tôm', ca: '🐟 Cá', ga: '🐓 Gà', nai: '🦌 Nai' };

/** Các lệnh dùng chung cho hai bản, dạng JSON của Discord. */
export const commandData = [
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
    description: 'Thách một người chơi oẳn tù tì ăn điểm',
    options: [user('doithu', 'Đối thủ'), bet],
  },
  { name: 'taixiu', description: 'Đoán tổng 3 xúc xắc', options: [choices('cua', 'Cửa đặt', SIDES), bet] },
  { name: 'baucua', description: 'Chơi bầu cua tôm cá', options: [choices('con', 'Con muốn đặt', ANIMALS), bet] },
  {
    name: 'chuyendiem',
    description: 'Chuyển điểm cho thành viên khác',
    options: [user('thanhvien', 'Người nhận'), points('sodiem', 'Số điểm chuyển', 1, 1_000_000)],
  },
  { name: 'lichsu', description: 'Xem các lần cộng, trừ điểm gần đây của bạn' },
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
    name: 'diem',
    description: 'Cộng hoặc trừ điểm của thành viên',
    options: [
      user('thanhvien', 'Thành viên'),
      points('sodiem', 'Số điểm, số âm để trừ', -1_000_000, 1_000_000),
    ],
  },
];
