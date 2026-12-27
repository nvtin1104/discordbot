import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { attendanceDays, attendancePoints } from './attendance.js';
import { config } from './config.js';
import { levelFromXp, levelReward } from './leveling.js';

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
  CREATE TABLE IF NOT EXISTS hands (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    bet INTEGER NOT NULL,
    UNIQUE (guild_id, user_id)
  );
`;

/** Mở cơ sở dữ liệu. Mọi câu SQL của bot chỉ nằm trong file này. */
export function openStore(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec(SCHEMA);

  const statements = new Map();
  const sql = (text) => {
    if (!statements.has(text)) statements.set(text, db.prepare(text));
    return statements.get(text);
  };

  function transaction(work) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  const ensure = (guildId, userId) =>
    sql('INSERT OR IGNORE INTO members (guild_id, user_id) VALUES (?, ?)').run(guildId, userId);

  const read = (guildId, userId) =>
    sql('SELECT xp, points, streak, last_day FROM members WHERE guild_id = ? AND user_id = ?').get(guildId, userId);

  const addPoints = (guildId, userId, amount) =>
    sql('UPDATE members SET points = points + ? WHERE guild_id = ? AND user_id = ?').run(amount, guildId, userId);

  // Chỉ gọi bên trong transaction, sau ensure().
  function grantXp(guildId, userId, amount) {
    const { xp } = read(guildId, userId);
    const before = levelFromXp(xp).level;
    const after = levelFromXp(xp + amount).level;
    const reward = levelReward(before, after);
    sql('UPDATE members SET xp = xp + ?, points = points + ? WHERE guild_id = ? AND user_id = ?').run(
      amount,
      reward,
      guildId,
      userId,
    );
    return { before, after, reward };
  }

  return {
    getMember(guildId, userId) {
      return read(guildId, userId) ?? { xp: 0, points: 0, streak: 0, last_day: '' };
    },

    addXp(guildId, userId, amount) {
      return transaction(() => {
        ensure(guildId, userId);
        return grantXp(guildId, userId, amount);
      });
    },

    /** Trả về null nếu chưa hết thời gian chờ. */
    addMessageXp(guildId, userId, amount, now) {
      return transaction(() => {
        ensure(guildId, userId);
        const { changes } = sql(
          'UPDATE members SET last_message_at = ? WHERE guild_id = ? AND user_id = ? AND last_message_at <= ?',
        ).run(now, guildId, userId, now - config.message.cooldownMs);
        return changes ? grantXp(guildId, userId, amount) : null;
      });
    },

    /** Trả về null nếu hôm nay đã điểm danh. */
    checkIn(guildId, userId, now) {
      const { today, yesterday } = attendanceDays(now);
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
        addPoints(guildId, userId, points);
        return { streak, points, levelUp: grantXp(guildId, userId, config.attendance.xp) };
      });
    },

    top(guildId, by) {
      const column = by === 'points' ? 'points' : 'xp';
      return sql(
        `SELECT user_id, xp, points FROM members WHERE guild_id = ? AND ${column} > 0 ORDER BY ${column} DESC, user_id LIMIT ?`,
      ).all(guildId, config.topSize);
    },

    /** Trừ cược và tạo ván: 'ok', 'busy' (đang có ván) hoặc 'poor' (thiếu điểm). */
    openHand(id, guildId, userId, bet) {
      return transaction(() => {
        if (sql('SELECT 1 FROM hands WHERE guild_id = ? AND user_id = ?').get(guildId, userId)) return 'busy';
        const { changes } = sql(
          'UPDATE members SET points = points - ? WHERE guild_id = ? AND user_id = ? AND points >= ?',
        ).run(bet, guildId, userId, bet);
        if (!changes) return 'poor';
        sql('INSERT INTO hands (id, guild_id, user_id, bet) VALUES (?, ?, ?, ?)').run(id, guildId, userId, bet);
        return 'ok';
      });
    },

    /** Xóa ván và trả thưởng. Trả về false nếu ván đã được xử lý trước đó. */
    settleHand(id, payout) {
      return transaction(() => {
        const hand = sql('DELETE FROM hands WHERE id = ? RETURNING guild_id, user_id').get(id);
        if (!hand) return false;
        addPoints(hand.guild_id, hand.user_id, payout);
        return true;
      });
    },

    /** Hoàn cược các ván dở từ lần chạy trước. Trả về số ván. */
    refundOpenHands() {
      return transaction(() => {
        const hands = sql('SELECT guild_id, user_id, bet FROM hands').all();
        for (const hand of hands) addPoints(hand.guild_id, hand.user_id, hand.bet);
        sql('DELETE FROM hands').run();
        return hands.length;
      });
    },

    getChannel(guildId) {
      return sql('SELECT channel_id FROM settings WHERE guild_id = ?').get(guildId)?.channel_id ?? null;
    },

    setChannel(guildId, channelId) {
      sql(
        'INSERT INTO settings (guild_id, channel_id) VALUES (?, ?) ON CONFLICT (guild_id) DO UPDATE SET channel_id = excluded.channel_id',
      ).run(guildId, channelId);
    },

    getLevelRoles(guildId) {
      return sql('SELECT level, role_id FROM level_roles WHERE guild_id = ? ORDER BY level').all(guildId);
    },

    setLevelRole(guildId, level, roleId) {
      sql(
        'INSERT INTO level_roles (guild_id, level, role_id) VALUES (?, ?, ?) ON CONFLICT (guild_id, level) DO UPDATE SET role_id = excluded.role_id',
      ).run(guildId, level, roleId);
    },

    removeLevelRole(guildId, level) {
      return sql('DELETE FROM level_roles WHERE guild_id = ? AND level = ?').run(guildId, level).changes > 0;
    },

    close: () => db.close(),
  };
}
