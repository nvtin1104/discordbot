import { config } from '../../config.js';
import { isFormula } from '../../rules/alchemy.js';
import { isBlueprint } from '../../rules/forge.js';
import { INSIGHT_PILLS } from '../../rules/insight.js';
import { isItem } from '../../rules/items.js';
import { RACES } from '../../rules/npc.js';
import { DEFAULT_PHYSIQUE } from '../../rules/physiques.js';
import { DEFAULT_ROOT } from '../../rules/realms.js';
import { DEFAULT_TECHNIQUE } from '../../rules/techniques.js';

/** Phiên bản sửa dữ liệu/migration hiện tại. Tăng giá trị này để chạy lại sửa chữa tự động khi deploy. */
export const SCHEMA_VERSION = '2026-12-31-v2';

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
  // Cấp ô vũ khí, phi kiếm và kinh nghiệm luyện khí sư.
  'slot_vu_khi', 'slot_phi_kiem', 'forge_exp',
  // Người chơi đã tự tắt hoặc tự bật tự luyện đan. Cả hai là 0 thì theo thể chất.
  'brew_off', 'brew_on',
  // Cấp ô đai lưng, ngọc bội. Trận bàn đang dùng (xem formation) và lúc hết tác dụng.
  'slot_dai', 'slot_ngoc', 'tran', 'tran_until',
  // Tính cách chính, phụ và giới tính (xem personality.js), 0 là chưa có hoặc ẩn. Số linh thạch còn được tự tiêu hôm nay.
  'tinh_cach', 'tinh_cach_phu', 'gioi_tinh', 'trade_off', 'songtu_off', 'auto_budget',
  // Số lượt đã tương tác với NPC và số lần song tu hôm nay.
  'npc_today', 'dual_today',
  // Ẩn thế: không cộng linh khí cho thế giới và NPC không mạnh lên theo.
  'an_the',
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
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at INTEGER NOT NULL
    );
  `);
  return existing;
}

/**
 * Sửa chữa và đồng bộ dữ liệu cũ an toàn (idempotent, không mất dữ liệu người chơi):
 * - Xóa vật phẩm sai/đã bỏ hoặc count <= 0 trong inventory, deals, auctions; hoàn tiền bị giữ.
 * - Giới hạn các chỉ số không âm (qi, alchemy_exp, forge_exp, will_bonus, brew_count, affection, grudge, nhan_duyen).
 * - Chuẩn hóa chủng tộc và bộ đếm luyện đan đã xác nhận; không suy đoán thành công từ EXP.
 */
export function repairDatabase({ sql, transaction }, { force = false, now = Date.now() } = {}) {
  const already = sql('SELECT 1 AS found FROM schema_migrations WHERE id = ?').get(SCHEMA_VERSION);
  if (already && !force) return { version: SCHEMA_VERSION, skipped: true };

  return transaction(() => {
    const report = {
      version: SCHEMA_VERSION,
      skipped: false,
      removedItems: 0,
      removedDeals: 0,
      removedAuctions: 0,
      refundedBids: 0,
      returnedItems: 0,
      fixedRaces: 0,
      backfilledBrews: 0,
    };

    // 1. Dọn inventory có count <= 0 hoặc khóa vật phẩm không còn hợp lệ.
    report.removedItems += sql('DELETE FROM inventory WHERE count <= 0').run().changes ?? 0;
    const distinctItems = sql('SELECT DISTINCT item FROM inventory').all().map(({ item }) => item);
    for (const item of distinctItems) {
      if (!isItem(item)) {
        report.removedItems += sql('DELETE FROM inventory WHERE item = ?').run(item).changes ?? 0;
      }
    }

    // 2. Dọn deals / auctions chứa vật phẩm không còn tồn tại.
    for (const table of ['deals', 'auctions']) {
      const key = table === 'deals' ? 'removedDeals' : 'removedAuctions';
      const rows = sql(`SELECT * FROM ${table}`).all();
      for (const row of rows) {
        const validGoods = row.formula
          ? (row.item === 'dan_quyen' && isFormula(row.formula)) || (row.item === 'khi_pho' && isBlueprint(row.formula))
          : isItem(row.item);
        if (validGoods && Number.isSafeInteger(row.count) && row.count > 0) continue;
        if (table === 'auctions') {
          if (row.bidder && Number.isSafeInteger(row.price) && row.price > 0) {
            sql(`INSERT INTO members (guild_id, user_id, points) VALUES (?, ?, ?)
              ON CONFLICT (guild_id, user_id) DO UPDATE SET points = points + excluded.points`).run(row.guild_id, row.bidder, row.price);
            sql('INSERT INTO history (guild_id, user_id, amount, reason, at) VALUES (?, ?, ?, ?, ?)')
              .run(row.guild_id, row.bidder, row.price, 'Hoàn giá đấu giá lỗi khi sửa dữ liệu', now);
            if (row.auto) sql('UPDATE cultivators SET auto_budget = auto_budget + ? WHERE guild_id = ? AND user_id = ?')
              .run(row.price, row.guild_id, row.bidder);
            report.refundedBids += row.price;
          }
          if (row.seller && isItem(row.item) && Number.isSafeInteger(row.count) && row.count > 0) {
            sql(`INSERT INTO inventory (guild_id, user_id, item, count) VALUES (?, ?, ?, ?)
              ON CONFLICT (guild_id, user_id, item) DO UPDATE SET count = count + excluded.count`).run(row.guild_id, row.seller, row.item, row.count);
            report.returnedItems += row.count;
          }
        }
        report[key] += sql(`DELETE FROM ${table} WHERE id = ?`).run(row.id).changes ?? 0;
      }
    }

    // 3. Giới hạn không âm cho các cột số quan trọng.
    sql(`
      UPDATE cultivators SET
        qi = MAX(0, qi),
        alchemy_exp = MAX(0, alchemy_exp),
        forge_exp = MAX(0, forge_exp),
        will_bonus = MAX(0, will_bonus),
        brew_count = MAX(0, brew_count)
      WHERE qi < 0 OR alchemy_exp < 0 OR forge_exp < 0 OR will_bonus < 0 OR brew_count < 0
    `).run();

    sql(`
      UPDATE npc_bonds SET
        affection = MAX(0, affection),
        grudge = MAX(0, grudge),
        nhan_duyen = MAX(0, nhan_duyen)
      WHERE affection < 0 OR grudge < 0 OR nhan_duyen < 0
    `).run();

    sql('UPDATE npc_ties SET grudge = MAX(0, grudge) WHERE grudge < 0').run();
    sql('UPDATE user_bonds SET points = MAX(0, points), affection = MAX(0, affection), grudge = MAX(0, grudge) WHERE points < 0 OR affection < 0 OR grudge < 0').run();

    // 4. Backfill các cột mới mà không ghi đè dữ liệu hiện có.
    const validRaces = Object.keys(RACES);
    const badRaces = sql('SELECT id, race FROM npcs').all().filter(({ race }) => !race || !validRaces.includes(race));
    for (const { id } of badRaces) {
      sql("UPDATE npcs SET race = 'nhan' WHERE id = ?").run(id);
      report.fixedRaces += 1;
    }

    sql('UPDATE formulas SET successes = 0 WHERE successes < 0').run();
    report.backfilledBrews += sql(`
      UPDATE cultivators SET brew_count = (
        SELECT COALESCE(SUM(f.successes), 0) FROM formulas f
        WHERE f.guild_id = cultivators.guild_id AND f.user_id = cultivators.user_id
      )
      WHERE brew_count < (
        SELECT COALESCE(SUM(f.successes), 0) FROM formulas f
        WHERE f.guild_id = cultivators.guild_id AND f.user_id = cultivators.user_id
      )
    `).run().changes ?? 0;

    sql('INSERT OR REPLACE INTO schema_migrations (id, applied_at) VALUES (?, ?)').run(SCHEMA_VERSION, now);
    return report;
  });
}
