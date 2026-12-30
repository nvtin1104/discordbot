import { config } from '../../config.js';
import { vietnamDay } from '../../rules/attendance.js';
import { GENDERS, hasTraits, rollTraits } from '../../rules/personality.js';
import { POWERS, POWER_RANKS, rankWeights } from '../../rules/powers.js';
import { DEFAULT_ROOT, OPEN_STATS, PATHS, REALMS, costRate, legacyFoundations, progressOf, rootSize } from '../../rules/realms.js';
import { ELEMENTS } from '../../rules/techniques.js';
import { QI_ROUNDING } from './schema.js';

/** Người tu luyện: đọc kèm công pháp, thần thông, trang bị và ghi các cột của bảng `cultivators`. */
export function createPerson(tools) {
  const { random, pick, sql, transaction, ensure } = tools;

  /** Bốc các hệ của một bậc linh căn, dạng bitmask, khác với `except`. */
  function rollElements(root, except = 0) {
    const size = rootSize(root);
    const bitsIn = (value) => Object.keys(ELEMENTS).filter((_, index) => value & (1 << index)).length;
    const all = Array.from({ length: 1 << Object.keys(ELEMENTS).length }, (_, value) => value);
    const fitting = all.filter((value) => value !== except && bitsIn(value) === size);
    return fitting[Math.floor(random() * fitting.length)];
  }

  const select = (guildId, userId) =>
    sql('SELECT * FROM cultivators WHERE guild_id = ? AND user_id = ?').get(guildId, userId);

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
    tools.talents.attach(row);
    attachPowers(row);
    return tools.gear.attach(row);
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

  const addRenown = (row, points) => update(row, { danh_vong: row.danh_vong + points });
  const addMind = (row, points) => update(row, { tam_tinh: row.tam_tinh + points });

  function resetDay(row, now) {
    const day = vietnamDay(now);
    if (row.day === day) return;
    const points = sql('SELECT points FROM members WHERE guild_id = ? AND user_id = ?').get(row.guild_id, row.user_id)?.points ?? 0;
    const budget = Math.floor(points * config.personality.trade.share);
    update(row, { auto_budget: budget, day, pills_today: 0, finds_today: 0, will_pills: 0, woes_today: 0, lost_today: 0, earned_today: 0, spars_today: 0, npc_today: 0, dual_today: 0 });
  }

  /** Những người hoạt động trong `ms` gần nhất, mới nhất trước. */
  const activePeople = (guildId, now, ms) =>
    sql('SELECT user_id FROM cultivators WHERE guild_id = ? AND active_at > ? AND active_at <= ? ORDER BY active_at DESC, user_id')
      .all(guildId, now - ms, now)
      .map(({ user_id: userId }) => read(guildId, userId));

  /** Người mới ở vài tầng đầu không gặp chuyện xấu. */
  const isSafe = (row) => row.realm === 0 && progressOf(row).tier <= config.woe.safeTier;

  const debuffed = (row, now) => row.debuff_speed > now || row.debuff_combat > now;

  return {
    read, update, learnPower, rollElements, addRenown, addMind, resetDay, activePeople, isSafe, debuffed,
    methods: {
      getCultivator: (guildId, userId) => transaction(() => read(guildId, userId)),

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
    },
  };
}
