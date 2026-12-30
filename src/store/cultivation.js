import { vietnamDay } from '../rules/attendance.js';
import { fight, fighter, monster } from '../rules/combat.js';
import { config } from '../config.js';
import { createEvents } from './events.js';
import { createGear } from './gear.js';
import { sizeOf } from '../rules/gear.js';
import { ARMOR, createJourney, tired, willOf } from './journey.js';
import { createForge } from './forge.js';
import { createAlchemy } from './alchemy.js';
import { createFurnace } from './furnace.js';
import { createHeaven } from './heaven.js';
import { createNpcs } from './npcs.js';
import { createChronicle } from './chronicle.js';
import { createMarket } from './market.js';
import { INSIGHT_PILLS } from '../rules/insight.js';
import { FOUND_GRADES, ITEMS, battlePill, battlePillId, formation, formationId, itemLabel, pillFor, pillKey, pillRealmRate } from '../rules/items.js';
import { DEFAULT_PHYSIQUE, luckOf } from '../rules/physiques.js';
import {
  PATHS,
  REALMS,
  DEFAULT_ROOT,
  ROOTS,
  OPEN_STATS,
  breakthroughChance,
  breakthroughLoss,
  costRate,
  legacyFoundations,
  pathGain,
  pathsFrom,
  progressOf,
  quest,
  realmCost,
  rootSize,
  speed,
} from '../rules/realms.js';
import { GENDERS, hasTraits, rollTraits } from '../rules/personality.js';
import { POWERS, POWER_RANKS, focusOf, rankWeights } from '../rules/powers.js';
import { luckRate, priceFor } from '../rules/renown.js';
import { EXOTICS } from '../rules/roots.js';
import { createTalents } from './talents.js';
import { DEFAULT_TECHNIQUE, ELEMENTS } from '../rules/techniques.js';
import { worldInfo, worldLevel, worldRate, worldYear } from '../rules/world.js';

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
  // Tinh lực đã dùng, tính tại thời điểm will_at, và số Hồi Lực Đan đã dùng trong ngày.
  'will_used', 'will_at', 'will_pills',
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
  // Phẩm của đan tăng tốc đang dùng, đan chiến đấu đang dùng (xem battlePill) và kinh nghiệm luyện đan. boost và guard cũng lưu phẩm đan.
  'buff_all_rank', 'buff_voice_rank', 'buff_chat_rank', 'war_pill', 'war_rank', 'war_until', 'alchemy_exp',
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
const DAY_MS = 86_400_000;
/** Bù phần làm tròn của 12 tầng khi đổi thang linh khí, để không ai tụt tầng. */
export const QI_ROUNDING = 24;

/** Phần tu luyện của store. Nhận các hàm chung từ createStore. */
export function createCultivation({ db, sql, transaction, ensure, addPoints, takePoints, getOption, setOption, random }) {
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

  const between = (min, max) => min + Math.floor(random() * (max - min + 1));

  /** Chọn khóa ngẫu nhiên theo trọng số, từ các cặp [khóa, trọng số]. */
  function pick(entries) {
    let left = random() * entries.reduce((sum, [, weight]) => sum + weight, 0);
    for (const [key, weight] of entries) {
      left -= weight;
      if (left < 0) return key;
    }
    return entries.at(-1)[0];
  }
  /** Bốc các hệ của một bậc linh căn, dạng bitmask, khác với `except`. */
  function rollElements(root, except = 0) {
    const size = rootSize(root);
    const bitsIn = (value) => Object.keys(ELEMENTS).filter((_, index) => value & (1 << index)).length;
    const all = Array.from({ length: 1 << Object.keys(ELEMENTS).length }, (_, value) => value);
    const fitting = all.filter((value) => value !== except && bitsIn(value) === size);
    return fitting[Math.floor(random() * fitting.length)];
  }
  /** Một vật phẩm cơ duyên, đan thì kèm phẩm ngẫu nhiên. */
  function rollItem() {
    const item = pick(
      Object.entries(ITEMS)
        .filter(([, { find }]) => find)
        .map(([key, { find }]) => [key, find]),
    );
    return ITEMS[item].grade ? pillKey(item, Number(pick(FOUND_GRADES))) : item;
  }

  /** Một viên đan ngộ tính vừa cảnh giới và còn dùng được, tính cả số đang có trong túi. Null nếu không còn loại nào. */
  function rollInsight(row) {
    const open = INSIGHT_PILLS.filter((key) => {
      const { realm, limit } = ITEMS[key].use;
      return row.realm >= realm && row[key] + countItem(row.guild_id, row.user_id, key) < limit;
    });
    return open.length ? pick(open.map((key) => [key, ITEMS[key].use.weight])) : null;
  }

  /** Một loại thiên tài địa bảo. */
  const rollTreasure = () => pick(Object.entries(config.journey.treasures));

  /** Linh Căn Cổ Phương hoặc một dị vật linh căn. */
  const rollExotic = () => pick(['dan_phuong', ...EXOTICS].map((key) => [key, ITEMS[key].find]));

  /** Sự kiện nhân linh khí đang chạy của máy chủ: { rate, ends_at }, hoặc null. */
  const getBoost = (guildId, now) =>
    sql('SELECT rate, ends_at FROM boosts WHERE guild_id = ? AND ends_at > ?').get(guildId, now) ?? null;
  /** Thế giới của máy chủ: { qi, level }. `qi` là tổng linh khí mọi người đã nhận, không giảm khi ai đó mất linh khí. */
  function getWorld(guildId) {
    const qi = sql('SELECT qi FROM worlds WHERE guild_id = ?').get(guildId)?.qi ?? 0;
    return { qi, level: worldLevel(qi) };
  }
  /** Lúc khai thiên của thế giới. Máy chủ có từ trước thì lấy dấu vết cũ nhất còn lưu. */
  function worldBorn(guildId, now) {
    const saved = getOption(guildId, 'world_born');
    if (saved) return Number(saved);
    const { at } = sql('SELECT MIN(at) AS at FROM (SELECT at FROM history WHERE guild_id = ? UNION ALL SELECT at FROM chronicle WHERE guild_id = ?)').get(guildId, guildId);
    const born = Math.min(at ?? now, now);
    setOption(guildId, 'world_born', born);
    return born;
  }
  const gainRate = (row, now, source) =>
    speed(row, now, source) * (getBoost(row.guild_id, now)?.rate ?? 1) * (omenOf(row.guild_id, now)?.qi ?? 1) * worldRate(getWorld(row.guild_id).level);
  /** Hệ số linh khí của tin nhắn và voice, cảnh giới càng cao càng nhiều. */
  const activityRate = (row, now, source) => gainRate(row, now, source) * config.activity.realmQi ** row.realm;

  /** Trọng số chia cơ duyên. */
  const luckWeight = (row) => 1 + luckOf(row) * config.drop.luckWeight + row.realm * config.drop.realmWeight;

  const select = (guildId, userId) =>
    sql('SELECT * FROM cultivators WHERE guild_id = ? AND user_id = ?').get(guildId, userId);

  /** Đọc người tu luyện, tạo mới với Tứ linh căn sơ cấp nếu chưa có. */
  function read(guildId, userId) {
    let row = select(guildId, userId);
    if (!row) {
      sql('INSERT INTO cultivators (guild_id, user_id, root) VALUES (?, ?, ?)').run(guildId, userId, DEFAULT_ROOT);
      row = select(guildId, userId);
    }
    // Người chơi có từ trước cũng được bốc ở đây.
    if (!row.elements) update(row, { elements: rollElements(row.root) });
    if (config.personality.enabled && !hasTraits(row)) update(row, rollTraits(random));
    adoptFoundations(row);
    talents.attach(row);
    attachPowers(row);
    return gear.attach(row);
  }

  /** Suy ra căn cơ cho người đột phá từ trước khi có phẩm cấp, nhân linh khí theo hệ số mới để giữ nguyên tầng. */
  function adoptFoundations(row) {
    const missing = legacyFoundations(row);
    if (!Object.keys(missing).length) return;
    const rate = costRate({ ...row, ...missing }) / costRate(row);
    update(row, { ...missing, qi: rate > 1 && row.qi ? Math.ceil(row.qi * rate) + QI_ROUNDING : row.qi });
  }

  /** Gắn các thần thông [{ key, rank, realm }], bù cho những lần đột phá từ trước khi có thần thông. */
  function attachPowers(row) {
    row.powers = sql('SELECT power AS key, grade AS rank, realm FROM powers WHERE guild_id = ? AND user_id = ? ORDER BY realm')
      .all(row.guild_id, row.user_id)
      .filter(({ key, rank }) => Object.hasOwn(POWERS, key) && POWER_RANKS[rank]);
    const known = new Set(row.powers.map(({ realm }) => realm));
    for (let realm = 1; realm <= row.realm; realm += 1) if (!known.has(realm)) learnPower(row, realm, 0);
  }

  /** Lĩnh ngộ một thần thông chưa có khi lên `realm`. Phẩm giai theo phẩm cấp đột phá, cảnh giới khác thì theo cảnh giới và chuyên tâm. */
  function learnPower(row, realm, focus) {
    const { paths } = REALMS[realm];
    const score = paths
      ? (row[paths] - 1) / (Object.keys(PATHS[paths]).length - 1)
      : (realm / (REALMS.length - 1) + focus) / 2;
    const fresh = Object.keys(POWERS).filter((key) => !row.powers.some((power) => power.key === key));
    const power = { key: fresh[Math.floor(random() * fresh.length)], rank: Number(pick(rankWeights(score))), realm };
    sql('INSERT OR REPLACE INTO powers (guild_id, user_id, realm, power, grade) VALUES (?, ?, ?, ?, ?)').run(
      row.guild_id, row.user_id, realm, power.key, power.rank,
    );
    row.powers.push(power);
    return power;
  }

  const furnace = createFurnace({ db, sql, transaction, read });
  const talents = createTalents({
    db, sql, transaction, ensure, takePoints, random, pick, read, update,
    stow: (...item) => gear.stow(...item),
    countItem: (...item) => countItem(...item),
    takeItem: (...item) => takeItem(...item),
  });
  const gear = createGear({
    db, sql, transaction, ensure, addPoints, takePoints, random, read, update, addItem,
    countItem: (...item) => countItem(...item),
    takeItem: (...item) => takeItem(...item),
  });
  // Đề nghị của bản trước không có phẩm cấp nên không dùng được nữa.
  if (!existing.has('root_grade')) sql("DELETE FROM offers WHERE kind = 'root'").run();
  const { tryFortune } = talents;

  /** `changes` chỉ dùng tên cột viết sẵn trong mã, không bao giờ từ người dùng. */
  function update(row, changes) {
    const columns = Object.keys(changes);
    sql(`UPDATE cultivators SET ${columns.map((name) => `${name} = ?`).join(', ')} WHERE guild_id = ? AND user_id = ?`).run(
      ...Object.values(changes),
      row.guild_id,
      row.user_id,
    );
    Object.assign(row, changes);
  }

  const addRenown = (row, points) => update(row, { danh_vong: row.danh_vong + points });
  const addMind = (row, points) => update(row, { tam_tinh: row.tam_tinh + points });

  function resetDay(row, now) {
    const day = vietnamDay(now);
    if (row.day === day) return;
    const points = sql('SELECT points FROM members WHERE guild_id = ? AND user_id = ?').get(row.guild_id, row.user_id)?.points ?? 0;
    const budget = Math.floor(points * config.personality.trade.share);
    update(row, { auto_budget: budget, day, pills_today: 0, finds_today: 0, will_pills: 0, woes_today: 0, lost_today: 0, earned_today: 0, spars_today: 0, npc_today: 0, dual_today: 0 });
  }

  const countItem = (guildId, userId, item) =>
    sql('SELECT count FROM inventory WHERE guild_id = ? AND user_id = ? AND item = ?').get(guildId, userId, item)
      ?.count ?? 0;

  function addItem(guildId, userId, item, count) {
    sql(
      'INSERT INTO inventory (guild_id, user_id, item, count) VALUES (?, ?, ?, ?) ON CONFLICT (guild_id, user_id, item) DO UPDATE SET count = count + excluded.count',
    ).run(guildId, userId, item, count);
  }

  const takeItem = (guildId, userId, item, count = 1) =>
    sql('UPDATE inventory SET count = count - ? WHERE guild_id = ? AND user_id = ? AND item = ? AND count >= ?').run(
      count,
      guildId,
      userId,
      item,
      count,
    ).changes > 0;

  /** Thưởng linh thạch cho các tầng vừa đạt lần đầu trong cảnh giới. */
  function rewardTiers(row) {
    const { tier } = progressOf(row);
    if (tier <= row.best_tier) return 0;
    const reward = (tier - row.best_tier) * config.realm.tierPoints * (row.realm + 1);
    update(row, { best_tier: tier });
    addPoints(row.guild_id, row.user_id, reward, `Lên ${REALMS[row.realm].name} tầng ${tier}`);
    return reward;
  }

  /** Cộng linh khí cho một người và cho thế giới. Chỉ gọi bên trong transaction, sau ensure(). */
  function grant(row, amount) {
    const before = progressOf(row);
    update(row, { qi: row.qi + amount, earned_today: row.earned_today + amount });
    sql(
      'INSERT INTO worlds (guild_id, qi) VALUES (?, ?) ON CONFLICT (guild_id) DO UPDATE SET qi = qi + excluded.qi',
    ).run(row.guild_id, amount);
    return { realm: row.realm, amount, before, after: progressOf(row), reward: rewardTiers(row) };
  }

  /**
   * Thời điểm hết tác dụng sau khi dùng thêm đan cùng loại, 0 nếu không nên dùng. Cùng phẩm thì nối tiếp,
   * phẩm cao hơn thì thay thế và tính lại từ đầu, phẩm thấp hơn thì không dùng được.
   */
  function extend(now, ms, until, rank, grade) {
    if (until <= now || grade > rank) return now + ms;
    return grade < rank || until + ms > now + config.maxBuffMs ? 0 : until + ms;
  }

  const debuffed = (row, now) => row.debuff_speed > now || row.debuff_combat > now;

  /**
   * Nhận một vật phẩm rơi được, tự dùng nếu là loại tự dùng.
   * Trả về { item, used, grant?, learned?, skill?, recipe?, exotic?, formula?, known?, left? }.
   * `used` là đã tự dùng nên không vào túi, `left` là túi đầy nên phải bỏ lại.
   */
  function receive(row, item, now, grades = config.technique.find) {
    const { auto, use } = ITEMS[item];
    if (auto && use.qi) return { item, used: true, grant: grant(row, use.qi) };
    if (auto && use.book) return { item, used: true, learned: talents.readBook(row, grades, now) };
    if (auto && use.jade) return { item, used: true, skill: talents.readJade(row) };
    if (auto && use.recipe) return { item, used: true, ...talents.readRecipe(row) };
    if (auto && use.blueprint) return { item, used: true, ...forge.readBlueprint(row) };
    if (auto && use.formula) return { item, used: true, ...alchemy.readFormula(row) };
    if (auto && use.cleanse && debuffed(row, now)) {
      update(row, { debuff_speed: 0, debuff_combat: 0 });
      return { item, used: true };
    }
    return { item, used: false, left: !gear.stow(row, item) };
  }

  /** Những người hoạt động trong `ms` gần nhất, mới nhất trước. */
  const activePeople = (guildId, now, ms) =>
    sql('SELECT user_id FROM cultivators WHERE guild_id = ? AND active_at > ? AND active_at <= ? ORDER BY active_at DESC, user_id')
      .all(guildId, now - ms, now)
      .map(({ user_id: userId }) => read(guildId, userId));

  /** Người mới ở vài tầng đầu không gặp chuyện xấu. */
  const isSafe = (row) => row.realm === 0 && progressOf(row).tier <= config.woe.safeTier;

  /**
   * Số linh khí thật sự mất nếu bị trừ `amount`, không tụt cảnh giới. Mỗi ngày mất tối đa một phần cảnh giới và một phần
   * linh khí đã nhận trong ngày, để cảnh giới cao không mất nhiều hơn kiếm được.
   */
  function lossOf(row, amount, now) {
    resetDay(row, now);
    const { maxLostShare, maxLostEarned } = config.woe;
    const most = Math.min(Math.round(realmCost(row.realm, costRate(row)) * maxLostShare), Math.round(row.earned_today * maxLostEarned));
    return Math.min(Math.round(amount), Math.max(0, most - row.lost_today), row.qi);
  }

  /** Trừ linh khí trong giới hạn của lossOf. Trả về số đã mất. */
  function takeQi(row, amount, now) {
    const lost = lossOf(row, amount, now);
    if (lost) update(row, { qi: row.qi - lost, lost_today: row.lost_today + lost });
    return lost;
  }

  /** Trừ linh khí theo phần của cả cảnh giới. Trả về số đã mất. */
  const loseQi = (row, share, now) => takeQi(row, realmCost(row.realm, costRate(row)) * share, now);

  /** Vật phẩm trong túi theo thứ tự danh mục: [{ item, count }]. */
  const bagOf = (guildId, userId) => {
    const counts = new Map(
      sql('SELECT item, count FROM inventory WHERE guild_id = ? AND user_id = ? AND count > 0')
        .all(guildId, userId)
        .map(({ item, count }) => [item, count]),
    );
    return Object.keys(ITEMS)
      .filter((item) => counts.has(item))
      .map((item) => ({ item, count: counts.get(item) }));
  };

  /** Người ra trận kèm đan hồi linh lực và hồi HP mang theo, phẩm cao dùng trước. */
  function battler(row, now) {
    const { maxPills, maxHeals, energy, energyRealm } = config.combat;
    const bag = bagOf(row.guild_id, row.user_id);
    const carry = (base, max) =>
      bag
        .filter(({ item }) => ITEMS[item].base === base)
        .toReversed()
        .flatMap(({ item, count }) => Array(Math.min(count, max)).fill(item))
        .slice(0, max);
    const rate = 1 + (row.realm * energyRealm) / energy; // linh lực tối đa tăng theo cảnh giới thì đan cũng vậy
    return {
      ...fighter(row, now),
      pills: carry('hoi_linh', maxPills).map((item) => ({ item, energy: pillFor(item, row.realm).energy * rate })),
      heals: carry('hoi_huyet', maxHeals).map((item) => ({ item, heal: pillFor(item, row.realm).heal })),
    };
  }
  /** Trừ các viên đan đã dùng trong trận. */
  const spendPills = (row, used) => used.forEach((item) => takeItem(row.guild_id, row.user_id, item));

  const shielded = (row) => takeItem(row.guild_id, row.user_id, 'ho_than');

  /** Kiếp nạn khi đang hoạt động: { kind, blocked?, lost?, until?, enemy?, win?, points?, will?, broken? }, hoặc null. */
  function woe(row, chance, now) {
    if (isSafe(row) || random() >= chance) return null;
    resetDay(row, now);
    const { perDay, kinds, minLostShare, maxTauHoaShare, ambushShare, debuffMs } = config.woe;
    if (row.woes_today >= perDay) return null;
    update(row, { woes_today: row.woes_today + 1 });
    const kind = pick(Object.entries(kinds));
    if (shielded(row)) return { kind, blocked: true };
    const until = now + debuffMs;
    if (kind === 'tau_hoa') {
      const lost = loseQi(row, minLostShare + random() * (maxTauHoaShare - minLostShare), now);
      update(row, { debuff_speed: until });
      return { kind, lost, until };
    }
    if (kind === 'tam_ma') {
      update(row, { debuff_combat: until });
      return { kind, until };
    }
    if (kind === 'cuop') {
      const { robShare, robMax } = config.woe;
      const has = sql('SELECT points FROM members WHERE guild_id = ? AND user_id = ?').get(row.guild_id, row.user_id)?.points ?? 0;
      const points = Math.min(Math.ceil(has * robShare), robMax * (row.realm + 1));
      if (points) takePoints(row.guild_id, row.user_id, points, 'Bị cướp');
      return { kind, points };
    }
    if (kind === 'bi_danh') {
      const { now: will } = willOf(row, now);
      update(row, tired(row, config.woe.beatenWill, now));
      return { kind, will: Math.min(will, config.woe.beatenWill), broken: gear.wear(row, ARMOR, config.woe.wear) };
    }
    if (kind === 'set_danh') {
      return { kind, lost: loseQi(row, config.woe.strikeShare, now), broken: gear.wear(row, ARMOR, config.woe.wear) };
    }
    const enemy = monster(row, 'tinhanh', random);
    const { win, used } = fight(battler(row, now), enemy, random);
    spendPills(row, used[0]);
    if (win) return { kind, enemy, win };
    return { kind, enemy, win, lost: loseQi(row, ambushShare, now) };
  }

  /** Ở bình cảnh mà đang tu công pháp: vẫn tích trữ một phần linh khí nếu còn cần cho phẩm cấp đột phá cao nhất. */
  function hoardRate(row) {
    if (row.realm === REALMS.length - 1) return 0;
    const most = Math.max(...Object.values(pathsFrom(row.realm)).map(({ qi }) => qi));
    return row.qi < Math.round(realmCost(row.realm, costRate(row)) * most) ? config.technique.focus.qi : 0;
  }

  /** Cộng linh khí từ hoạt động, bình cảnh thì chuyển sang tu công pháp, rồi xét cơ duyên và kiếp nạn. Đang canh lò thì không có linh khí, thuần thục và kiếp nạn. */
  function practice(row, amount, exp, chances, now) {
    resetDay(row, now);
    const sealed = furnace.sealed(row, now);
    const omen = omenOf(row.guild_id, now);
    exp *= omen?.exp ?? 1;
    const comprehended = !sealed && progressOf(row).full ? talents.comprehend(row, exp, now) : null;
    const rate = sealed ? 0 : comprehended ? hoardRate(row) : 1;
    const gained = grant(row, Math.round(amount * rate));
    update(row, { active_at: now });
    enroll(row, now);
    if (!sealed) talents.train(row, exp);
    const luck = find(row, chances.find * (omen?.find ?? 1), now);
    if (luck) luck.offer = tryFortune(row, config.fortune.find, now, { pity: true });
    const trouble = sealed || omen?.calm ? null : woe(row, chances.woe, now);
    if (trouble && !trouble.blocked) addMind(row, config.mind.woe);
    const result = {
      ...gained,
      find: luck,
      comprehended,
      woe: trouble,
      reward: gained.reward + (luck ? [luck, ...luck.items].reduce((sum, one) => sum + (one.grant?.reward ?? 0), 0) : 0),
    };
    return { ...result, after: progressOf(row) };
  }

  /** Cơ duyên riêng khi đang hoạt động, người gặp nhận trọn: { points, items: [vật phẩm], master?, grant? } hoặc null. */
  function find(row, chance, now) {
    if (random() >= chance * (1 + luckOf(row) * config.stats.luckFind) * luckRate(row)) return null;
    resetDay(row, now);
    if (row.finds_today >= config.find.perDay) return null;
    update(row, { finds_today: row.finds_today + 1 });
    const { outcomes, counts, minPoints, maxPoints, realmBonus } = config.find;
    const outcome = pick(Object.entries(outcomes));
    if (outcome === 'item') {
      const count = Number(pick(Object.entries(counts)));
      return { points: 0, items: Array.from({ length: count }, () => receive(row, rollItem(), now)) };
    }
    if (outcome === 'master') {
      const { name, qi } = pick(config.masters.map((master) => [master, master.weight]));
      return { points: 0, items: [], master: name, grant: grant(row, Math.round(qi * gainRate(row, now))) };
    }
    const insight = outcome === 'insight' ? rollInsight(row) : null;
    if (insight) return { points: 0, items: [receive(row, insight, now)] };
    const points = Math.round(between(minPoints, maxPoints) * (1 + row.realm * realmBonus));
    addPoints(row.guild_id, row.user_id, points, 'Nhặt được linh thạch');
    return { points, items: [] };
  }

  /** Mọi điều kiện đột phá của một người, dùng cho cả hiển thị lẫn kiểm tra. `joinedAt` là lúc vào máy chủ. */
  function requirements(row, now, joinedAt) {
    const progress = progressOf(row);
    if (row.realm === REALMS.length - 1) return { max: true, progress, row };
    const need = quest(row.realm);
    const pill = REALMS[row.realm + 1].pill;
    const has = {
      messages: row.quest_messages,
      minutes: row.quest_minutes,
      talk: row.quest_talk,
      live: row.quest_live,
      days: joinedAt ? Math.max(0, Math.floor((now - joinedAt) / DAY_MS)) : 0,
      cores: countItem(row.guild_id, row.user_id, 'yeu_dan'),
      pill: countItem(row.guild_id, row.user_id, pill),
    };
    const activities = ['messages', 'minutes', 'talk', 'live'].filter((key) => has[key] >= need[key]).length;
    const waiting = row.retry_at > now;
    const common =
      progress.full && !waiting && has.pill > 0 && ['days', 'cores'].every((key) => has[key] >= need[key]);
    const cost = realmCost(row.realm, costRate(row));
    const paths = Object.fromEntries(
      Object.entries(pathsFrom(row.realm)).map(([key, path]) => {
        const qi = Math.round(cost * path.qi);
        const wanted = need.activities + path.activities;
        const items = Object.entries(path.items).map(([item, count]) => ({ item, count, has: countItem(row.guild_id, row.user_id, item) }));
        return [
          key,
          {
            qi,
            activities: wanted,
            items,
            gain: pathGain(row, key),
            chance: breakthroughChance(row, key),
            ready: common && row.qi >= qi && activities >= wanted && items.every(({ has: owned, count }) => owned >= count),
          },
        ];
      }),
    );
    return { max: false, row, progress, need, has, pill, activities, waiting, paths, focus: focusOf(row, now, joinedAt), loss: breakthroughLoss(row) };
  }

  const heaven = createHeaven({ db, sql, transaction, ensure, addPoints, getOption, setOption, between, pick, read, resetDay, grant, addItem, activityRate, bless: (guildId) => npcs.bless(guildId) });
  const { omenOf } = heaven;
  const npcs = createNpcs({
    db, sql, transaction, ensure, random, between, pick, getOption, setOption, dueGuilds: heaven.dueGuilds,
    read, update, resetDay, grant, activityRate, gainRate, addPoints, takePoints, stow: gear.stow,
  });
  const { enroll, ...events } = createEvents({
    db, sql, transaction, ensure, addPoints, getOption, setOption, random, between, pick, rollItem, read, update,
    grant, gainRate, receive, activePeople, isSafe, lossOf, takeQi, shielded, tryFortune, rollExotic, rollTreasure, luckWeight, addRenown, addMind,
    offerLegacy: talents.offerLegacy, offerBody: talents.offerBody, npcs,
  });
  const alchemy = createAlchemy({ db, sql, transaction, ensure, random, pick, read, update, bagOf, addItem, takeItem, gear, furnace });
  const forge = createForge({ db, sql, transaction, ensure, random, pick, read, update, bagOf, addItem, takeItem, gear, furnace });
  const market = createMarket({
    db, sql, transaction, ensure, addPoints, takePoints, random, pick, read, addItem, gear,
    learn: alchemy.learn, rollFormula: alchemy.rollFormula,
    learnBlueprint: forge.learn, rollBlueprint: forge.rollBlueprint, update, resetDay, activePeople,
  });
  const journey = createJourney({
    db, sql, transaction, ensure, addPoints, random, between, pick, read, update, takeItem,
    grant, gainRate, receive, rollItem, rollTreasure, rollExotic, rollInsight, gear, battler, spendPills, addRenown, addMind,
    readFormula: alchemy.readFormula, readBlueprint: forge.readBlueprint, market, sealed: furnace.sealed, npcs,
  });

  return {
    /** Dùng trong transaction khác của store, ví dụ khi điểm danh. */
    grantCheckIn(guildId, userId, now) {
      const row = read(guildId, userId);
      resetDay(row, now);
      return grant(row, Math.round(config.attendance.qi * gainRate(row, now)));
    },

    methods: {
      ...events,
      ...heaven.methods,
      ...npcs.methods,
      ...talents.methods,
      ...gear.methods,
      ...journey.methods,
      ...alchemy.methods,
      ...furnace.methods,
      ...forge.methods,
      ...market.methods,
      ...createChronicle({ db, sql }),

      getCultivator: (guildId, userId) => transaction(() => read(guildId, userId)),

      /** Linh khí từ tin nhắn. Trả về null nếu chưa hết thời gian chờ. */
      chat(guildId, userId, now) {
        return transaction(() => {
          ensure(guildId, userId);
          const { changes } = sql(
            'UPDATE members SET last_message_at = ? WHERE guild_id = ? AND user_id = ? AND last_message_at <= ?',
          ).run(now, guildId, userId, now - config.message.cooldownMs);
          if (!changes) return null;
          const row = read(guildId, userId);
          const amount = between(config.message.minQi, config.message.maxQi) * activityRate(row, now, 'chat');
          const chances = { find: config.find.message, woe: config.woe.message };
          const result = practice(row, amount, config.technique.chatExp, chances, now);
          // Nhiệm vụ chỉ tính từ sau khi viên mãn.
          if (result.before.full) update(row, { quest_messages: row.quest_messages + 1 });
          return result;
        });
      },

      /** Linh khí cho một phút treo voice. `talk`: đang mở mic với người khác, `live`: đang live stream. */
      idle(guildId, userId, rate, now, { talk = false, live = false } = {}) {
        return transaction(() => {
          ensure(guildId, userId);
          const row = read(guildId, userId);
          const amount = config.voice.qiPerMinute * rate * activityRate(row, now, 'voice');
          const chances = { find: config.find.voice, woe: config.woe.voice };
          const result = practice(row, amount, config.technique.voiceExp, chances, now);
          if (result.before.full) {
            update(row, {
              quest_minutes: row.quest_minutes + 1,
              quest_talk: row.quest_talk + Number(talk),
              quest_live: row.quest_live + Number(live),
            });
          }
          return result;
        });
      },

      /** Người tu luyện để xem trang tính cách, hạn mức tự tiêu đã tính cho hôm nay. */
      nature: (guildId, userId, now) =>
        transaction(() => {
          ensure(guildId, userId);
          const row = read(guildId, userId);
          resetDay(row, now);
          return row;
        }),
      /** Đổi giới tính hoặc bật tắt một lựa chọn. False nếu giá trị không hợp lệ. */
      setNature: (guildId, userId, column, value) =>
        transaction(() => {
          const limit = { gioi_tinh: GENDERS.length, trade_off: 2, songtu_off: 2 }[column];
          if (!limit || !Number.isInteger(value) || value < 0 || value >= limit) return false;
          update(read(guildId, userId), { [column]: value });
          return true;
        }),

      requirements: (guildId, userId, now, joinedAt) =>
        transaction(() => requirements(read(guildId, userId), now, joinedAt)),

      /** Thử đột phá theo một cấp trong pathsFrom(cảnh giới hiện tại). Trả về { status: 'blocked' | 'fail' | 'success', ... }. */
      breakthrough(guildId, userId, path, now, joinedAt) {
        return transaction(() => {
          ensure(guildId, userId);
          const row = read(guildId, userId);
          const needs = requirements(row, now, joinedAt);
          if (needs.max || !Object.hasOwn(needs.paths, path) || !needs.paths[path].ready) return { status: 'blocked' };
          const { items, qi, gain } = needs.paths[path];
          takeItem(guildId, userId, needs.pill);
          if (random() >= needs.paths[path].chance) {
            for (const { item, count } of items) {
              if (config.breakthrough.lostItems.includes(item)) takeItem(guildId, userId, item, count);
            }
            const lost = Math.min(needs.loss, row.qi);
            update(row, {
              qi: row.qi - lost,
              fails: row.fails + 1,
              retry_at: now + config.breakthrough.waitMs,
              boost: 0,
              guard: 0,
            });
            addMind(row, config.mind.breakthrough);
            return { status: 'fail', lost, mind: config.mind.breakthrough, realm: row.realm, chance: breakthroughChance(row, path) };
          }
          takeItem(guildId, userId, 'yeu_dan', needs.need.cores);
          for (const { item, count } of items) takeItem(guildId, userId, item, count);
          const table = pathsFrom(row.realm);
          const realm = row.realm + 1;
          const graded = REALMS[realm].paths;
          update(row, {
            realm,
            qi: row.qi - qi,
            best_tier: 1,
            quest_messages: 0,
            quest_minutes: 0,
            quest_talk: 0,
            quest_live: 0,
            fails: 0,
            boost: 0,
            potential: row.potential + table[path].potential,
            dao_speed: row.dao_speed + gain.speed,
            dao_hp: row.dao_hp + gain.hp,
            dao_attack: row.dao_attack + gain.attack,
            dao_defense: row.dao_defense + gain.defense,
            ...(graded && { [graded]: Object.keys(table).indexOf(path) + 1 }),
          });
          const points = config.breakthrough.points * realm;
          addPoints(guildId, userId, points, `Đột phá ${REALMS[realm].name}`);
          const reward = points + rewardTiers(row);
          const power = learnPower(row, realm, needs.focus);
          const renown = config.renown.breakthrough * realm;
          addRenown(row, renown);
          const offer = tryFortune(row, table[path].fortune, now);
          return { status: 'success', offer, renown, realm, reward, path: table[path], graded: Boolean(graded), power, progress: progressOf(row) };
        });
      },

      /** Tỉ lệ thắng ước tính (0-1) của người thứ nhất nếu tỉ thí lúc này, nhờ đánh thử nhiều trận. Không tốn đan và không đổi gì. */
      sparOdds(guildId, firstId, secondId, now) {
        const [first, second] = transaction(() => [firstId, secondId].map((id) => battler(read(guildId, id), now)));
        const { oddsRuns } = config.pk;
        let wins = 0;
        for (let i = 0; i < oddsRuns; i += 1) wins += Number(fight(first, second, Math.random).win);
        return wins / oddsRuns;
      },

      /** Tỉ thí giữa hai người đã đồng ý: { status: 'wait' | 'poor' (`userId` không đủ linh thạch cược) | 'ok', ... }. `win` là người thứ nhất thắng.
       * `counted`: trận đầu trong ngày của cặp này. `paid`: từng người có được danh vọng, tâm tính và thuần thục không, mỗi người chỉ vài trận mỗi ngày.
       * `bet`: linh thạch mỗi bên đặt cược, người thắng lấy hết. Không cược thì không ai được hay mất linh thạch. */
      spar(guildId, firstId, secondId, now, bet = 0) {
        return transaction(() => {
          const people = [firstId, secondId].map((id) => {
            ensure(guildId, id);
            return read(guildId, id);
          });
          const busy = people.find((row) => row.pk_at > now);
          if (busy) return { status: 'wait', userId: busy.user_id, at: busy.pk_at };
          if (bet) {
            const poor = [firstId, secondId].find((id) => sql('SELECT points FROM members WHERE guild_id = ? AND user_id = ?').get(guildId, id).points < bet);
            if (poor) return { status: 'poor', userId: poor };
            for (const id of [firstId, secondId]) takePoints(guildId, id, bet, 'Cược tỉ thí');
          }
          const [first, second] = people.map((row) => battler(row, now));
          const battle = { status: 'ok', first, second, ...fight(first, second, random) };
          people.forEach((row, index) => spendPills(row, battle.used[index]));
          const day = vietnamDay(now);
          const { changes } = sql(`
            INSERT INTO pk_pairs (guild_id, first_id, second_id, day) VALUES (?, ?, ?, ?)
            ON CONFLICT (guild_id, first_id, second_id) DO UPDATE SET day = excluded.day WHERE day <> excluded.day
          `).run(guildId, ...[firstId, secondId].sort(), day);
          const counted = changes > 0;
          const { waitMs, perDay, winExp, loseExp } = config.pk;
          const paid = [];
          for (const [index, row] of people.entries()) {
            const won = battle.win === (index === 0);
            resetDay(row, now);
            paid[index] = counted && row.spars_today < perDay;
            update(row, {
              pk_at: now + waitMs,
              pk_wins: row.pk_wins + Number(won),
              pk_losses: row.pk_losses + Number(!won),
              spars_today: row.spars_today + Number(paid[index]),
            });
            if (paid[index]) {
              addRenown(row, config.renown[won ? 'sparWin' : 'sparLose']);
              addMind(row, config.mind[won ? 'sparWin' : 'sparLose']);
              talents.train(row, won ? winExp : loseExp);
            }
          }
          if (bet) addPoints(guildId, battle.win ? firstId : secondId, bet * 2, 'Thắng cược tỉ thí');
          return { ...battle, counted, paid, bet };
        });
      },

      /** Cộng một điểm tiềm năng vào chỉ số. False nếu hết điểm. */
      raiseStat(guildId, userId, stat) {
        return transaction(() => {
          const row = read(guildId, userId);
          if (!OPEN_STATS.includes(stat) || row.potential < 1) return false;
          update(row, { potential: row.potential - 1, [stat]: row[stat] + 1 });
          return true;
        });
      },

      topCultivators: (guildId) =>
        sql(
          'SELECT user_id, realm, qi, truc_co, kim_dan FROM cultivators WHERE guild_id = ? AND (realm > 0 OR qi > 0) ORDER BY realm DESC, qi DESC, user_id LIMIT ?',
        ).all(guildId, config.topSize),

      /** Túi đồ theo thứ tự danh mục: [{ item, count }]. */
      bag: bagOf,

      /** Mua hàng: 'ok', 'poor' (thiếu linh thạch) hoặc 'full' (túi không đủ chỗ). */
      buy(guildId, userId, item, count) {
        return transaction(() => {
          ensure(guildId, userId);
          const row = read(guildId, userId);
          const cost = priceFor(row, ITEMS[item].price) * count;
          if (gear.freeSpace(row) < sizeOf(item) * count) return 'full';
          if (!takePoints(guildId, userId, cost, `Mua ${count} ${itemLabel(item)}`)) return 'poor';
          addItem(guildId, userId, item, count);
          return 'ok';
        });
      },

      /** Bán hết một loại vật phẩm. Trả về { count, points }, count là 0 nếu không có. */
      sellAll(guildId, userId, item) {
        return transaction(() => {
          const count = countItem(guildId, userId, item);
          if (!count) return { count, points: 0 };
          ensure(guildId, userId);
          takeItem(guildId, userId, item, count);
          const points = ITEMS[item].sell * count;
          addPoints(guildId, userId, points, `Bán ${count} ${itemLabel(item)}`);
          return { count, points };
        });
      },

      /** Vứt hết một loại vật phẩm, không được gì. Trả về số đã vứt. */
      discardAll(guildId, userId, item) {
        return transaction(() => {
          const count = countItem(guildId, userId, item);
          if (count) takeItem(guildId, userId, item, count);
          return count;
        });
      },

      /** Dùng một vật phẩm: { status: 'none' | 'limit' | 'active' | 'useless' (dùng cũng không có tác dụng) | 'realm' (chưa đủ cảnh giới) | 'full' (đã dùng hết số viên cả đời) | 'ok', ... }. */
      useItem(guildId, userId, item, now) {
        return transaction(() => {
          const { grade = 1, base = item } = ITEMS[item];
          if (!ITEMS[item].use || !countItem(guildId, userId, item)) return { status: 'none' };
          ensure(guildId, userId);
          const row = read(guildId, userId);
          const { use } = pillFor(item, row.realm);
          resetDay(row, now);
          if (use.qi && row.pills_today >= config.pillsPerDay) return { status: 'limit' };
          if (use.will && row.will_pills >= config.journey.pillsPerDay) return { status: 'limit' };
          if (use.will && !willOf(row, now).used) return { status: 'useless' };
          if (use.flag && row[use.flag]) return { status: 'active' };
          if (use.cleanse && !debuffed(row, now)) return { status: 'useless' };
          if (use.technique && talents.mastered(row, use.technique)) return { status: 'useless' };
          if (use.insight && row.realm < use.realm) return { status: 'realm' };
          if (use.insight && row[item] >= use.limit) return { status: 'full' };
          const physique = use.physique ? talents.siblingPhysique(row) : null;
          if (use.physique && !physique) return { status: 'useless' };
          // Ngũ linh căn có đủ mọi hệ nên không đổi được.
          if (use.root && rootSize(row.root) === ROOTS.length) return { status: 'useless' };
          if (use.buff) {
            const column = `buff_${use.buff}`;
            const until = extend(now, use.ms, row[column], Math.max(row[`${column}_rank`], 1), grade);
            if (!until) return { status: 'active' };
            takeItem(guildId, userId, item);
            update(row, { [column]: until, [`${column}_rank`]: grade });
            return { status: 'ok', until };
          }
          if (use.battle) {
            const active = battlePill(row, now);
            if (active && ITEMS[active.item].base !== base) return { status: 'active' };
            const until = extend(now, use.ms, row.war_until, row.war_rank, grade);
            if (!until) return { status: 'active' };
            takeItem(guildId, userId, item);
            update(row, { war_pill: battlePillId(base), war_rank: grade, war_until: until });
            return { status: 'ok', until };
          }
          if (use.formation) {
            if (formation(row, now)) return { status: 'active' };
            takeItem(guildId, userId, item);
            update(row, { tran: formationId(item), tran_until: now + use.ms });
            return { status: 'ok', until: row.tran_until };
          }
          takeItem(guildId, userId, item);
          if (use.qi) {
            update(row, { pills_today: row.pills_today + 1 });
            return { status: 'ok', grant: grant(row, Math.round(use.qi * pillRealmRate(row.realm))) };
          }
          if (use.insight) update(row, { ngo_tinh: row.ngo_tinh + use.insight, [item]: row[item] + 1 });
          else if (use.train) talents.train(row, Math.round(use.train));
          else if (use.technique) return { status: 'ok', known: talents.study(row, use.technique, now) };
          else if (use.will) {
            const { used, at } = willOf(row, now);
            update(row, { will_used: Math.max(0, used - Math.round(use.will)), will_at: at, will_pills: row.will_pills + 1 });
          } else if (use.flag) update(row, { [use.flag]: grade });
          else if (use.cleanse) update(row, { debuff_speed: 0, debuff_combat: 0 });
          else if (use.physique) update(row, { physique });
          else {
            update(row, { elements: rollElements(row.root, row.elements) });
            talents.dropRootOffers(row);
          }
          return { status: 'ok', row };
        });
      },

      getBoost,
      getWorld,

      /** Năm thứ mấy của thế giới, từ 1. */
      worldYear: (guildId, now) => transaction(() => worldYear(worldBorn(guildId, now), now)),

      /**
       * Phát thưởng cho các thế giới vừa lên cấp, mỗi cấp một lần, cho những người hoạt động gần đây.
       * Vật phẩm thưởng luôn vào túi, kể cả khi túi đầy. Trả về [{ guildId, level, reached, people }].
       */
      settleWorlds(now) {
        return transaction(() => {
          const risen = sql('SELECT guild_id, qi, rewarded FROM worlds')
            .all()
            .filter(({ qi, rewarded }) => worldLevel(qi) > rewarded);
          return risen.map(({ guild_id: guildId, qi, rewarded }) => {
            const level = worldLevel(qi);
            const reached = Array.from({ length: level - rewarded }, (_, index) => rewarded + 1 + index);
            const people = activePeople(guildId, now, config.worldLevel.activeMs).map((row) => row.user_id);
            sql('UPDATE worlds SET rewarded = ? WHERE guild_id = ?').run(level, guildId);
            for (const userId of people) {
              ensure(guildId, userId);
              for (const value of reached) {
                const { points, items } = worldInfo(value);
                addPoints(guildId, userId, points, `Thế giới lên cấp ${value}`);
                for (const [item, count] of Object.entries(items)) addItem(guildId, userId, item, count);
              }
            }
            return { guildId, level, reached, people };
          });
        });
      },

      /** Bật sự kiện nhân linh khí, thay sự kiện đang chạy nếu có. */
      startBoost(guildId, channelId, rate, endsAt) {
        sql(
          'INSERT INTO boosts (guild_id, channel_id, rate, ends_at) VALUES (?, ?, ?, ?) ON CONFLICT (guild_id) DO UPDATE SET channel_id = excluded.channel_id, rate = excluded.rate, ends_at = excluded.ends_at',
        ).run(guildId, channelId, rate, endsAt);
      },

      /** Kết thúc sớm. False nếu không có sự kiện nào. */
      stopBoost: (guildId) => sql('DELETE FROM boosts WHERE guild_id = ?').run(guildId).changes > 0,

      /** Xóa và trả về các sự kiện nhân linh khí vừa hết giờ. */
      expireBoosts: (now) =>
        sql('DELETE FROM boosts WHERE ends_at <= ? RETURNING guild_id, channel_id, rate').all(now),

      getRealmRoles: (guildId) =>
        sql('SELECT realm, role_id FROM realm_roles WHERE guild_id = ? ORDER BY realm').all(guildId),

      setRealmRole(guildId, realm, roleId) {
        sql(
          'INSERT INTO realm_roles (guild_id, realm, role_id) VALUES (?, ?, ?) ON CONFLICT (guild_id, realm) DO UPDATE SET role_id = excluded.role_id',
        ).run(guildId, realm, roleId);
      },

      removeRealmRole: (guildId, realm) =>
        sql('DELETE FROM realm_roles WHERE guild_id = ? AND realm = ?').run(guildId, realm).changes > 0,
    },
  };
}
