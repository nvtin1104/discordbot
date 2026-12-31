import { config } from '../../config.js';
import { INSIGHT_PILLS } from '../../rules/insight.js';
import { DEFAULT_PHYSIQUE } from '../../rules/physiques.js';
import { DEFAULT_ROOT } from '../../rules/realms.js';
import { DEFAULT_TECHNIQUE } from '../../rules/techniques.js';

// `qi` là linh khí trong cảnh giới hiện tại, không giới hạn trên nên tích trữ được khi chưa đột phá.
// `best_tier` là tầng cao nhất đã nhận thưởng trong cảnh giới này.
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS cultivators (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    realm INTEGER NOT NULL DEFAULT 0,
    qi INTEGER NOT NULL DEFAULT 0,
    best_tier INTEGER NOT NULL DEFAULT 1,
    root INTEGER NOT NULL,
    potential INTEGER NOT NULL DEFAULT 0,
    ngo_tinh INTEGER NOT NULL DEFAULT 0,
    can_cot INTEGER NOT NULL DEFAULT 0,
    khi_van INTEGER NOT NULL DEFAULT 0,
    the_phach INTEGER NOT NULL DEFAULT 0,
    quest_messages INTEGER NOT NULL DEFAULT 0,
    quest_minutes INTEGER NOT NULL DEFAULT 0,
    fails INTEGER NOT NULL DEFAULT 0,
    retry_at INTEGER NOT NULL DEFAULT 0,
    boost INTEGER NOT NULL DEFAULT 0,
    guard INTEGER NOT NULL DEFAULT 0,
    day TEXT NOT NULL DEFAULT '',
    pills_today INTEGER NOT NULL DEFAULT 0,
    finds_today INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS worlds (
    guild_id TEXT PRIMARY KEY,
    qi INTEGER NOT NULL DEFAULT 0,
    rewarded INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS inventory (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    item TEXT NOT NULL,
    count INTEGER NOT NULL CHECK (count >= 0),
    PRIMARY KEY (guild_id, user_id, item)
  );
  CREATE TABLE IF NOT EXISTS realm_roles (
    guild_id TEXT NOT NULL,
    realm INTEGER NOT NULL,
    role_id TEXT NOT NULL,
    PRIMARY KEY (guild_id, realm)
  );
  CREATE TABLE IF NOT EXISTS boosts (
    guild_id TEXT PRIMARY KEY,
    channel_id TEXT NOT NULL,
    rate REAL NOT NULL,
    ends_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS powers (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    realm INTEGER NOT NULL,
    power TEXT NOT NULL,
    grade INTEGER NOT NULL,
    PRIMARY KEY (guild_id, user_id, realm)
  );
  CREATE TABLE IF NOT EXISTS pk_pairs (
    guild_id TEXT NOT NULL,
    first_id TEXT NOT NULL,
    second_id TEXT NOT NULL,
    day TEXT NOT NULL,
    PRIMARY KEY (guild_id, first_id, second_id)
  );
`;

// Cột thêm sau khi bảng đã chạy thật, nên phải bổ sung vào bảng đang có. Tất cả đều là số, mặc định 0.
const ADDED_COLUMNS = [
  // Nhiệm vụ đột phá: phút nói chuyện, phút live. quest_pk là điểm tỉ thí cũ, không còn dùng.
  'quest_talk', 'quest_live', 'quest_pk',
  // Thời điểm hết tác dụng của đan tăng tốc.
  'buff_all', 'buff_voice', 'buff_chat',
  // Phần trăm cộng dồn và số lần đột phá theo từng cấp.
  'dao_speed', 'dao_hp', 'dao_attack', 'dao_defense', 'dao_nhan', 'dao_dia', 'dao_thien',
  'pk_at', 'pk_wins', 'pk_losses',
  // Hệ của linh căn (mỗi bit một hệ), 0 là chưa xác định.
  'elements',
  // Số cơ duyên liên tiếp không ra thể chất hay linh căn, thời điểm được đổi công pháp tiếp.
  'pity', 'technique_at',
  // Phẩm cấp linh căn, 0 là sơ cấp.
  'root_grade',
  // Tinh lực đã dùng, tính tại thời điểm will_at, số Hồi Lực Đan đã dùng trong ngày, và tinh lực tối đa cộng thêm.
  'will_used', 'will_at', 'will_pills', 'will_bonus',
  // Đã phát trang bị cơ bản chưa, cấp từng ô, loại (xem LURES) và số đan dụ yêu đang lắp.
  'outfitted', 'slot_ao', 'slot_mu', 'slot_giay', 'slot_nhan', 'slot_tui', 'slot_dan', 'lure', 'lure_count',
  // Lần hoạt động gần nhất, thời điểm hết trạng thái xấu, số kiếp nạn và linh khí đã mất trong ngày.
  'active_at', 'debuff_speed', 'debuff_combat', 'woes_today', 'lost_today',
  // Linh khí đã nhận trong ngày, giới hạn số có thể mất.
  'earned_today',
  // Danh vọng và tâm tính (xem renown.js).
  'danh_vong', 'tam_tinh',
  // Số trận tỉ thí đã được thưởng trong ngày.
  'spars_today',
  // Loại Trúc Cơ (1-3) và phẩm Kim Đan (1-9), 0 là chưa có. dao_nhan, dao_dia, dao_thien chỉ còn dùng để suy ra hai cột này.
  'truc_co', 'kim_dan',
  // Phẩm của đan tăng tốc đang dùng, đan chiến đấu đang dùng (xem battlePill), kinh nghiệm và số lần luyện đan thành công. boost và guard cũng lưu phẩm đan.
  'buff_all_rank', 'buff_voice_rank', 'buff_chat_rank', 'war_pill', 'war_rank', 'war_until', 'alchemy_exp', 'brew_count',
  // Cấp ô vũ khí và kinh nghiệm luyện khí sư.
  'slot_vu_khi', 'forge_exp',
  // Người chơi đã tự tắt hoặc tự bật tự luyện đan. Cả hai là 0 thì theo thể chất.
  'brew_off', 'brew_on',
  // Cấp ô đai lưng, ngọc bội. Trận bàn đang dùng (xem formation) và lúc hết tác dụng.
  'slot_dai', 'slot_ngoc', 'tran', 'tran_until',
  // Tính cách chính, phụ và giới tính (xem personality.js), 0 là chưa có hoặc ẩn. Số linh thạch còn được tự tiêu hôm nay.
  'tinh_cach', 'tinh_cach_phu', 'gioi_tinh', 'trade_off', 'songtu_off', 'auto_budget',
  // Số lượt đã tương tác với NPC và số lần song tu hôm nay.
  'npc_today', 'dual_today',
  // Số viên đã dùng cả đời của từng loại đan ngộ tính.
  ...INSIGHT_PILLS,
];
/** Bù phần làm tròn của 12 tầng khi đổi thang linh khí, để không ai tụt tầng. */
export const QI_ROUNDING = 24;

/** Tạo bảng và bổ sung cột cho dữ liệu cũ. Trả về tên các cột đã có từ trước. */
export function migrate({ db, sql, transaction }) {
  db.exec(SCHEMA);
  const existing = new Set(
    sql("SELECT name FROM pragma_table_info('cultivators')")
      .all()
      .map(({ name }) => name),
  );
  transaction(() => {
    for (const name of ADDED_COLUMNS) {
      if (!existing.has(name)) db.exec(`ALTER TABLE cultivators ADD COLUMN ${name} INTEGER NOT NULL DEFAULT 0`);
    }
    // Tỉ thí và thất bại từ trước khi có danh vọng, tâm tính cũng được tính.
    if (!existing.has('danh_vong')) {
      const { renown, mind } = config;
      sql('UPDATE cultivators SET danh_vong = pk_wins * ? + pk_losses * ?, tam_tinh = pk_wins * ? + pk_losses * ? + fails * ?').run(
        renown.sparWin, renown.sparLose, mind.sparWin, mind.sparLose, mind.breakthrough,
      );
    }
    // Từ khi ngộ tính chỉ tăng nhờ đan: trả lại điểm tiềm năng đã cộng vào ngộ tính, đúng một lần.
    if (!existing.has(INSIGHT_PILLS[0])) sql('UPDATE cultivators SET potential = potential + ngo_tinh, ngo_tinh = 0').run();
    // Bản trước bốc linh căn ngẫu nhiên: đưa mọi người về Tứ linh căn sơ cấp, ai đang có Tứ linh căn thì giữ hệ.
    if (!existing.has('root_grade')) {
      sql('UPDATE cultivators SET root = ?, elements = 0 WHERE root <> ?').run(DEFAULT_ROOT, DEFAULT_ROOT);
    }
    if (existing.has('technique')) return;
    db.exec(`ALTER TABLE cultivators ADD COLUMN technique TEXT NOT NULL DEFAULT '${DEFAULT_TECHNIQUE}'`);
    db.exec(`ALTER TABLE cultivators ADD COLUMN physique TEXT NOT NULL DEFAULT '${DEFAULT_PHYSIQUE}'`);
    // Bảng có từ trước khi tăng độ khó: đổi linh khí sang thang mới, đúng một lần, để giữ nguyên tầng.
    sql('UPDATE cultivators SET qi = CAST(qi * ? AS INTEGER) + ? WHERE qi > 0').run(
      config.realm.oldQiRate,
      QI_ROUNDING,
    );
  });
  return existing;
}
