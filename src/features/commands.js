import { config } from '../config.js';
import { REALMS } from '../rules/realms.js';

const TYPE = { sub: 1, string: 3, integer: 4, boolean: 5, user: 6, channel: 7 };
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

/** Các lệnh dùng chung cho hai bản, dạng JSON của Discord. */
export const commandData = [
  {
    name: 'hoso',
    description: 'Xem hồ sơ tu tiên: cảnh giới, linh khí, linh thạch và chỉ số',
    options: [user('thanhvien', 'Thành viên muốn xem (mặc định là bạn)', false)],
  },
  { name: 'thegioi', description: 'Xem cấp thế giới, thưởng mốc, khai thác linh mạch và công thức' },
  { name: 'dotpha', description: 'Xem điều kiện và đột phá lên cảnh giới mới' },
  { name: 'trangbi', description: 'Xem, thay, nâng cấp, sửa trang bị và ô trang bị' },
  { name: 'tithi', description: 'Mời một thành viên tỉ thí để rèn luyện, có thể đặt cược linh thạch', options: [user('doithu', 'Đối thủ'), { ...points('cuoc', 'Số linh thạch mỗi bên cược (mặc định không cược)', config.pk.minBet, config.pk.maxBet), required: false }] },
  { name: 'npc', description: 'Gặp các NPC trong vùng: trò chuyện, tặng quà, mời đồng hành, song tu' },
  { name: 'anoan', description: 'Xem sổ ân oán: kẻ thù, bề trên, yêu thú ghi hận và người thân thiết' },
  { name: 'tangqua', description: 'Tặng vật phẩm cho một đạo hữu để thêm thân thiết', options: [user('daohuu', 'Người nhận')] },
  { name: 'songtu', description: 'Mời một thành viên cùng vận công tu luyện, cả hai đều được linh khí', options: [user('daohuu', 'Người muốn mời')] },
  { name: 'congphap', description: 'Xem, đổi và mua công pháp tu luyện' },
  { name: 'kynang', description: 'Xem, lắp và mua kỹ năng theo hệ của công pháp' },
  { name: 'cuahang', description: 'Mở cửa hàng đan dược và bùa chú' },
  { name: 'luyendan', description: 'Xem đan phương, độ thông thạo, luyện đan và bật tắt tự luyện' },
  { name: 'luyenkhi', description: 'Luyện vũ khí, trang bị, đồ dùng; xem kho khoáng và phân giải' },
  { name: 'thiendao', description: 'Xem nhật ký Thiên Đạo: lịch luyện, luyện đan, luyện khí, đấu giá, cơ duyên' },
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
    name: 'thiendao',
    description: 'Mở kênh Thiên Đạo: nơi báo sự kiện và mọi chuyện tu luyện',
    options: [
      { type: TYPE.channel, name: 'kenh', description: 'Dùng kênh có sẵn thay vì tạo kênh mới', channel_types: [0] },
      { type: TYPE.boolean, name: 'tat', description: 'Tắt kênh Thiên Đạo' },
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
