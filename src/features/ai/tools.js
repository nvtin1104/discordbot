import { config } from '../../config.js';
import { ITEMS } from '../../rules/items.js';
import { REALMS } from '../../rules/realms.js';
import { parseDuration } from '../predictions.js';
import { oneLine, same } from './text.js';

/** Tên cài đặt đưa cho AI -> tên trong setup.planSetting. */
const SETTINGS = {
  kenh_bot: 'bot',
  kenh_thong_bao: 'notice',
  kenh_chao_mung: 'welcome',
  kenh_du_doan: 'predict',
  kenh_thien_dao: 'heaven',
  loi_chao: 'text',
  muc_tieu_chuoi: 'goal',
  role_moc: 'role',
};
const EVENTS = {
  nhan_linh_khi: 'boost',
  co_duyen: 'drop',
  bi_canh: 'secretRealm',
  yeu_thu_tap_kich: 'raid',
  dong_phu: 'cave',
  truyen_thua: 'legacy',
  tay_the: 'body',
  thi_luyen: 'trial',
  giang_dao: 'mentor',
  ket_thuc: 'stop',
};
const DROP_ITEMS = Object.entries(ITEMS).filter(([, item]) => item.find);

const string = (description, extra) => ({ type: 'string', description, ...extra });
const tool = (name, description, properties, required) => ({
  type: 'function',
  function: { name, description, parameters: { type: 'object', properties, required } },
});

/** Ai cũng dùng được, chỉ đọc. Đồ của người hỏi và món được gọi đúng tên đã có sẵn trong lời nhắc nên ít khi cần. */
export const LOOKUP = tool(
  'tra_cuu',
  'Tra thông tin một vật phẩm, đan phương, vũ khí, trang bị, công pháp, kỹ năng, thể chất hoặc thần thông chưa có trong phần TRA CỨU và luật chơi.',
  { tu_khoa: string('Tên món, hoặc vài từ mô tả như "kiếm hệ hỏa kim đan"') },
  ['tu_khoa'],
);

/** Chỉ đưa cho quản trị. Các công cụ này chỉ soạn bản nháp, chưa thay đổi gì. */
export const TOOLS = [
  tool(
    'tao_du_doan',
    'Soạn bản nháp một dự đoán để thành viên bình chọn, đoán đúng được thưởng.',
    {
      cau_hoi: string('Câu hỏi, tối đa 200 ký tự'),
      phuong_an: { type: 'array', items: { type: 'string' }, description: 'Từ 2 đến 10 phương án' },
      thuong: { type: 'integer', description: 'Linh thạch cho mỗi người đoán đúng, mặc định 100' },
      thoi_gian: string('Đóng sau bao lâu, dạng 30p, 2h, 1d hoặc 1h30p. Mặc định 1h'),
    },
    ['cau_hoi', 'phuong_an'],
  ),
  tool(
    'tao_su_kien',
    'Soạn bản nháp sự kiện: nhan_linh_khi nhân linh khí cả máy chủ, co_duyen thả ngay phần thưởng chia cho những người tham gia, bi_canh mở bí cảnh cho cả nhóm, yeu_thu_tap_kich gọi yêu thú tấn công, dong_phu mở động phủ có thiên tài địa bảo, truyen_thua cho chọn công pháp, tay_the cho chọn thể chất, thi_luyen mở thí luyện nhận linh khí, giang_dao mời đại năng giảng đạo tăng linh khí, ket_thuc dừng sớm sự kiện nhân linh khí.',
    {
      loai: string('Loại sự kiện', { enum: Object.keys(EVENTS) }),
      he_so: { type: 'number', description: `Cho nhan_linh_khi: hệ số trên 1 đến ${config.event.maxRate}` },
      thoi_gian: string('Cho nhan_linh_khi: từ 10p đến 24h, mặc định 1h'),
      linh_thach: { type: 'integer', description: `Cho co_duyen: từ 1 đến ${config.event.maxPoints}, mặc định 200` },
      vat_pham: string('Cho co_duyen: thưởng vật phẩm thay cho linh thạch', { enum: DROP_ITEMS.map(([, { name }]) => name) }),
    },
    ['loai'],
  ),
  tool(
    'doi_cai_dat',
    'Soạn bản nháp đổi một cài đặt của bot.',
    {
      muc: string('Cài đặt cần đổi', { enum: Object.keys(SETTINGS) }),
      gia_tri: string(
        'Giá trị mới, chép nguyên văn từ yêu cầu. Kênh và role: giữ nguyên dạng <#id>, <@&id> hoặc tên. Ghi "tắt" để tắt. Lời chào dùng được {user} và {server}.',
      ),
      canh_gioi: string('Chỉ cho role_moc', { enum: REALMS.map(({ name }) => name) }),
    },
    ['muc', 'gia_tri'],
  ),
];

/** Từ khóa AI muốn tra, chuỗi rỗng nếu AI gọi sai. */
export function keywordOf({ function: called }) {
  try {
    const args = typeof called.arguments === 'string' ? JSON.parse(called.arguments) : called.arguments;
    return oneLine(args?.tu_khoa ?? '', 100);
  } catch {
    return '';
  }
}

/** Đổi một lần gọi công cụ thành bản nháp chưa kiểm tra, hoặc null nếu AI gọi sai. */
export function readCall({ function: called } = {}) {
  let args;
  try {
    args = typeof called.arguments === 'string' ? JSON.parse(called.arguments) : called.arguments;
  } catch {
    return null;
  }
  if (!args || typeof args !== 'object') return null;
  const { muc, loai } = args;
  if (called.name === 'doi_cai_dat' && Object.hasOwn(SETTINGS, muc)) {
    const realm = REALMS.findIndex(({ name }) => same(name) === same(String(args.canh_gioi ?? '')));
    return { type: 'setting', name: SETTINGS[muc], value: String(args.gia_tri ?? ''), realm };
  }
  if (called.name === 'tao_du_doan') {
    const options = Array.isArray(args.phuong_an) ? args.phuong_an : [];
    return {
      type: 'prediction',
      form: {
        question: String(args.cau_hoi ?? ''),
        options: options.map((name) => String(name).replaceAll(/\s+/g, ' ')).join('\n'),
        reward: args.thuong ?? 100,
        duration: String(args.thoi_gian ?? '1h'),
      },
    };
  }
  if (called.name === 'tao_su_kien' && Object.hasOwn(EVENTS, loai)) {
    const kind = EVENTS[loai];
    if (kind !== 'boost' && kind !== 'drop') return { type: 'event', event: { kind } };
    if (kind === 'boost') {
      const rate = Math.round(Number(args.he_so) * 100) / 100;
      return { type: 'event', event: { kind, rate, ms: parseDuration(String(args.thoi_gian ?? '1h')) } };
    }
    const wanted = args.vat_pham ? same(String(args.vat_pham)) : null;
    // Không nhận ra vật phẩm thì giữ tên lạ để bước kiểm tra báo lỗi.
    const item = wanted && (DROP_ITEMS.find(([, { name }]) => same(name) === wanted)?.[0] ?? 'khong_ro');
    return { type: 'event', event: { kind, item, points: item ? 0 : (args.linh_thach ?? 200) } };
  }
  return null;
}
