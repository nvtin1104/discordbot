import { attendanceDays, attendancePoints, serverBonus } from '../rules/attendance.js';
import { config } from '../config.js';
import { createAiStore } from './ai.js';
import { createCultivation } from './cultivation/index.js';
import { createGameStore } from './games.js';
import { createPredictionStore } from './predictions.js';

// Cột `xp` và bảng `level_roles` thuộc hệ level cũ, giữ lại để không mất dữ liệu nhưng không còn dùng.
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS members (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    xp INTEGER NOT NULL DEFAULT 0,
    points INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0),
    streak INTEGER NOT NULL DEFAULT 0,
    last_day TEXT NOT NULL DEFAULT '',
    last_message_at INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS settings (
    guild_id TEXT PRIMARY KEY,
    channel_id TEXT
  );
  CREATE TABLE IF NOT EXISTS level_roles (
    guild_id TEXT NOT NULL,
    level INTEGER NOT NULL,
    role_id TEXT NOT NULL,
    PRIMARY KEY (guild_id, level)
  );
  CREATE TABLE IF NOT EXISTS guild_options (
    guild_id TEXT NOT NULL,
    name TEXT NOT NULL,
    value TEXT NOT NULL,
    PRIMARY KEY (guild_id, name)
  );
  CREATE TABLE IF NOT EXISTS server_streaks (
    guild_id TEXT PRIMARY KEY,
    streak INTEGER NOT NULL,
    last_day TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    amount INTEGER NOT NULL,
    reason TEXT NOT NULL,
    at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS history_member ON history (guild_id, user_id, id);
`;

/**
 * Mọi câu SQL của bot chỉ nằm trong thư mục này, dùng chung cho Node và Cloudflare. File này giữ linh thạch, điểm danh và cài đặt.
 * `db` là driver: exec(text), prepare(text) -> { run, get, all }, transaction(work), close().
 */
export function createStore(db, random = Math.random) {
  db.exec(SCHEMA);
  const sql = (text) => db.prepare(text);
  const transaction = (work) => db.transaction(work);

  const ensure = (guildId, userId) =>
    sql('INSERT OR IGNORE INTO members (guild_id, user_id) VALUES (?, ?)').run(guildId, userId);

  const read = (guildId, userId) =>
    sql('SELECT points, streak, last_day FROM members WHERE guild_id = ? AND user_id = ?').get(guildId, userId);

  function log(guildId, userId, amount, reason) {
    if (!amount) return;
    sql('INSERT INTO history (guild_id, user_id, amount, reason, at) VALUES (?, ?, ?, ?, ?)').run(
      guildId,
      userId,
      amount,
      reason,
      Date.now(),
    );
    // Mỗi người chỉ giữ vài dòng gần nhất.
    sql(`
      DELETE FROM history WHERE guild_id = ? AND user_id = ? AND id <= (
        SELECT id FROM history WHERE guild_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1 OFFSET ?
      )
    `).run(guildId, userId, guildId, userId, config.historySize);
  }

  // Các hàm dưới đây chỉ gọi bên trong transaction.
  function addPoints(guildId, userId, amount, reason) {
    sql('UPDATE members SET points = points + ? WHERE guild_id = ? AND user_id = ?').run(amount, guildId, userId);
    log(guildId, userId, amount, reason);
  }

  /** Trừ linh thạch, trả về false nếu không đủ. */
  function takePoints(guildId, userId, amount, reason) {
    const { changes } = sql(
      'UPDATE members SET points = points - ? WHERE guild_id = ? AND user_id = ? AND points >= ?',
    ).run(amount, guildId, userId, amount);
    if (!changes) return false;
    log(guildId, userId, -amount, reason);
    return true;
  }

  const getOption = (guildId, name) =>
    sql('SELECT value FROM guild_options WHERE guild_id = ? AND name = ?').get(guildId, name)?.value ?? null;

  function serverStatus(guildId, now) {
    const { today, yesterday } = attendanceDays(now);
    const row = sql('SELECT streak, last_day FROM server_streaks WHERE guild_id = ?').get(guildId);
    const { count } = sql('SELECT COUNT(*) AS count FROM members WHERE guild_id = ? AND last_day = ?').get(
      guildId,
      today,
    );
    return {
      streak: row && row.last_day >= yesterday ? row.streak : 0,
      count,
      goal: Number(getOption(guildId, 'server_goal') ?? config.serverStreak.goal),
      done: row?.last_day === today,
    };
  }

  /** Cập nhật chuỗi máy chủ sau khi userId vừa điểm danh. */
  function serverCheckIn(guildId, userId, now) {
    const { today } = attendanceDays(now);
    const status = serverStatus(guildId, now);
    const reason = 'Thưởng chuỗi máy chủ';
    if (status.done) {
      const bonus = serverBonus(status.streak);
      addPoints(guildId, userId, bonus, reason);
      return { ...status, bonus, reached: false };
    }
    if (status.count < status.goal) return { ...status, bonus: 0, reached: false };
    const streak = status.streak + 1;
    const bonus = serverBonus(streak);
    sql(
      'INSERT INTO server_streaks (guild_id, streak, last_day) VALUES (?, ?, ?) ON CONFLICT (guild_id) DO UPDATE SET streak = excluded.streak, last_day = excluded.last_day',
    ).run(guildId, streak, today);
    for (const row of sql('SELECT user_id FROM members WHERE guild_id = ? AND last_day = ?').all(guildId, today)) {
      addPoints(guildId, row.user_id, bonus, reason);
    }
    return { ...status, streak, bonus, done: true, reached: true };
  }

  /** Đặt cài đặt, hoặc xóa nếu value là null. */
  function setOption(guildId, name, value) {
    if (value === null) {
      sql('DELETE FROM guild_options WHERE guild_id = ? AND name = ?').run(guildId, name);
      return;
    }
    sql(
      'INSERT INTO guild_options (guild_id, name, value) VALUES (?, ?, ?) ON CONFLICT (guild_id, name) DO UPDATE SET value = excluded.value',
    ).run(guildId, name, String(value));
  }

  const cultivation = createCultivation({
    db,
    sql,
    transaction,
    ensure,
    addPoints,
    takePoints,
    getOption,
    setOption,
    random,
  });

  return {
    getMember(guildId, userId) {
      return read(guildId, userId) ?? { points: 0, streak: 0, last_day: '' };
    },

    ...cultivation.methods,
    ...createAiStore({ db, sql, transaction }),
    ...createGameStore({ db, sql, transaction, ensure, addPoints, takePoints }),
    ...createPredictionStore({ db, sql, transaction, ensure, addPoints }),

    /** Trả về null nếu hôm nay đã điểm danh. */
    checkIn(guildId, userId, now) {
      const { today, yesterday } = attendanceDays(now);
      if (read(guildId, userId)?.last_day >= today) return null; // gọi ở mỗi tương tác nên kiểm tra nhanh trước
      return transaction(() => {
        ensure(guildId, userId);
        const { changes } = sql(`
          UPDATE members
          SET streak = CASE WHEN last_day = ? THEN streak + 1 ELSE 1 END, last_day = ?
          WHERE guild_id = ? AND user_id = ? AND last_day < ?
        `).run(yesterday, today, guildId, userId, today);
        if (!changes) return null;

        const { streak } = read(guildId, userId);
        const points = attendancePoints(streak);
        addPoints(guildId, userId, points, 'Điểm danh');
        const milestone = config.attendance.milestones[streak] ?? 0;
        addPoints(guildId, userId, milestone, `Mốc chuỗi ${streak} ngày`);
        const server = serverCheckIn(guildId, userId, now);
        return { streak, points, milestone, server, grant: cultivation.grantCheckIn(guildId, userId, now) };
      });
    },

    topPoints: (guildId) =>
      sql(
        'SELECT user_id, points FROM members WHERE guild_id = ? AND points > 0 ORDER BY points DESC, user_id LIMIT ?',
      ).all(guildId, config.topSize),

    getChannel(guildId) {
      return sql('SELECT channel_id FROM settings WHERE guild_id = ?').get(guildId)?.channel_id ?? null;
    },

    setChannel(guildId, channelId) {
      sql(
        'INSERT INTO settings (guild_id, channel_id) VALUES (?, ?) ON CONFLICT (guild_id) DO UPDATE SET channel_id = excluded.channel_id',
      ).run(guildId, channelId);
    },

    getOption,
    setOption,
    serverStatus,

    history(guildId, userId) {
      return sql(
        'SELECT amount, reason, at FROM history WHERE guild_id = ? AND user_id = ? ORDER BY id DESC LIMIT ?',
      ).all(guildId, userId, config.historySize);
    },

    /** Tặng linh thạch cho người mới. Trả về 0 nếu bot đã biết người này, để vào lại không nhận thêm. */
    welcome(guildId, userId) {
      return transaction(() => {
        if (!ensure(guildId, userId).changes) return 0;
        addPoints(guildId, userId, config.welcome.points, 'Quà chào mừng');
        return config.welcome.points;
      });
    },

    transfer(guildId, from, to, amount) {
      return transaction(() => {
        if (!takePoints(guildId, from, amount, 'Chuyển linh thạch')) return false;
        ensure(guildId, to);
        addPoints(guildId, to, amount, 'Được chuyển linh thạch');
        return true;
      });
    },

    /** Quản trị cộng hoặc trừ linh thạch, không xuống dưới 0. Trả về số linh thạch thật sự thay đổi. */
    adjust(guildId, userId, amount) {
      return transaction(() => {
        ensure(guildId, userId);
        const change = Math.max(amount, -read(guildId, userId).points);
        addPoints(guildId, userId, change, 'Quản trị điều chỉnh');
        return change;
      });
    },

    /** Thời điểm gần nhất cần chạy tick, hoặc Infinity. */
    nextDeadline() {
      // Hỏi từng bảng một: SQLite của Cloudflare chỉ cho nối tối đa 5 câu SELECT.
      const times = [
        'SELECT MIN(deadline) AS at FROM games',
        "SELECT MIN(closes_at) AS at FROM predictions WHERE status = 'open'",
        'SELECT MIN(expires_at) AS at FROM world_events',
        'SELECT MIN(ends_at) AS at FROM boosts',
        'SELECT MIN(expires_at) AS at FROM auctions',
        'SELECT MIN(ends_at) AS at FROM furnaces',
        "SELECT MIN(expires_at) AS at FROM offers WHERE kind = 'legacy'",
      ].map((query) => sql(query).get().at ?? Infinity);
      return Math.min(...times);
    },

    close: () => db.close(),
  };
}
