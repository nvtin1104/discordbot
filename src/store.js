import { attendanceDays, attendancePoints, serverBonus } from './attendance.js';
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
  CREATE TABLE IF NOT EXISTS games (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    state TEXT NOT NULL,
    deadline INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS stakes (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    game_id TEXT NOT NULL,
    amount INTEGER NOT NULL,
    PRIMARY KEY (guild_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS predictions (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    question TEXT NOT NULL,
    options TEXT NOT NULL,
    reward INTEGER NOT NULL,
    closes_at INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    channel_id TEXT NOT NULL,
    message_id TEXT
  );
  CREATE TABLE IF NOT EXISTS guesses (
    prediction_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    choice INTEGER NOT NULL,
    PRIMARY KEY (prediction_id, user_id)
  );
`;

/**
 * Mọi câu SQL của bot chỉ nằm trong file này, dùng chung cho Node và Cloudflare.
 * `db` là driver: exec(text), prepare(text) -> { run, get, all }, transaction(work), close().
 */
export function createStore(db) {
  db.exec(SCHEMA);
  const sql = (text) => db.prepare(text);
  const transaction = (work) => db.transaction(work);

  const ensure = (guildId, userId) =>
    sql('INSERT OR IGNORE INTO members (guild_id, user_id) VALUES (?, ?)').run(guildId, userId);

  const read = (guildId, userId) =>
    sql('SELECT xp, points, streak, last_day FROM members WHERE guild_id = ? AND user_id = ?').get(guildId, userId);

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

  /** Trừ điểm, trả về false nếu không đủ. */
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

  const parseGame = (row) => row && { ...row, state: JSON.parse(row.state) };
  const parsePrediction = (row) => row && { ...row, options: JSON.parse(row.options) };

  function stake(gameId, guildId, userId, amount, reason) {
    if (sql('SELECT 1 FROM stakes WHERE guild_id = ? AND user_id = ?').get(guildId, userId)) return 'busy';
    if (!takePoints(guildId, userId, amount, reason)) return 'poor';
    sql('INSERT INTO stakes (guild_id, user_id, game_id, amount) VALUES (?, ?, ?, ?)').run(
      guildId,
      userId,
      gameId,
      amount,
    );
    return 'ok';
  }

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
    log(guildId, userId, reward, `Lên level ${after}`);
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
        addPoints(guildId, userId, points, 'Điểm danh');
        const milestone = config.attendance.milestones[streak] ?? 0;
        addPoints(guildId, userId, milestone, `Mốc chuỗi ${streak} ngày`);
        const server = serverCheckIn(guildId, userId, now);
        return { streak, points, milestone, server, levelUp: grantXp(guildId, userId, config.attendance.xp) };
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
        if (!takePoints(guildId, userId, bet, 'Cược xì dách')) return 'poor';
        sql('INSERT INTO hands (id, guild_id, user_id, bet) VALUES (?, ?, ?, ?)').run(id, guildId, userId, bet);
        return 'ok';
      });
    },

    /** Xóa ván và trả thưởng. Trả về false nếu ván đã được xử lý trước đó. */
    settleHand(id, payout) {
      return transaction(() => {
        const hand = sql('DELETE FROM hands WHERE id = ? RETURNING guild_id, user_id').get(id);
        if (!hand) return false;
        addPoints(hand.guild_id, hand.user_id, payout, 'Trả thưởng xì dách');
        return true;
      });
    },

    /** Hoàn cược các ván dở từ lần chạy trước. Trả về số ván. */
    refundOpenHands() {
      return transaction(() => {
        const hands = sql('SELECT guild_id, user_id, bet FROM hands').all();
        for (const hand of hands) addPoints(hand.guild_id, hand.user_id, hand.bet, 'Hoàn cược');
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

    getOption,

    /** Đặt cài đặt, hoặc xóa nếu value là null. */
    setOption(guildId, name, value) {
      if (value === null) {
        sql('DELETE FROM guild_options WHERE guild_id = ? AND name = ?').run(guildId, name);
        return;
      }
      sql(
        'INSERT INTO guild_options (guild_id, name, value) VALUES (?, ?, ?) ON CONFLICT (guild_id, name) DO UPDATE SET value = excluded.value',
      ).run(guildId, name, String(value));
    },

    serverStatus,

    history(guildId, userId) {
      return sql(
        'SELECT amount, reason, at FROM history WHERE guild_id = ? AND user_id = ? ORDER BY id DESC LIMIT ?',
      ).all(guildId, userId, config.historySize);
    },

    /** Tặng điểm cho người mới. Trả về 0 nếu bot đã biết người này, để vào lại không nhận thêm. */
    welcome(guildId, userId) {
      return transaction(() => {
        if (!ensure(guildId, userId).changes) return 0;
        addPoints(guildId, userId, config.welcome.points, 'Quà chào mừng');
        return config.welcome.points;
      });
    },

    transfer(guildId, from, to, amount) {
      return transaction(() => {
        if (!takePoints(guildId, from, amount, 'Chuyển điểm')) return false;
        ensure(guildId, to);
        addPoints(guildId, to, amount, 'Được chuyển điểm');
        return true;
      });
    },

    /** Quản trị cộng hoặc trừ điểm, không xuống dưới 0. Trả về số điểm thật sự thay đổi. */
    adjust(guildId, userId, amount) {
      return transaction(() => {
        ensure(guildId, userId);
        const change = Math.max(amount, -read(guildId, userId).points);
        addPoints(guildId, userId, change, 'Quản trị điều chỉnh');
        return change;
      });
    },

    /** Trò chơi có kết quả ngay: trừ cược rồi cộng `payout` (đã gồm tiền cược). False nếu thiếu điểm. */
    play(guildId, userId, bet, payout, name) {
      return transaction(() => {
        if (!takePoints(guildId, userId, bet, `Cược ${name}`)) return false;
        addPoints(guildId, userId, payout, `Trả thưởng ${name}`);
        return true;
      });
    },

    /** Tạo ván nhiều người và trừ cược người mở: 'ok', 'busy' hoặc 'poor'. */
    openGame({ id, guildId, kind, state, deadline, userId, bet }) {
      return transaction(() => {
        const status = stake(id, guildId, userId, bet, 'Cược ván nhóm');
        if (status !== 'ok') return status;
        sql('INSERT INTO games (id, guild_id, kind, state, deadline) VALUES (?, ?, ?, ?, ?)').run(
          id,
          guildId,
          kind,
          JSON.stringify(state),
          deadline,
        );
        return 'ok';
      });
    },

    getGame: (id) => parseGame(sql('SELECT * FROM games WHERE id = ?').get(id)) ?? null,

    saveGame(id, state, deadline) {
      sql('UPDATE games SET state = ?, deadline = ? WHERE id = ?').run(JSON.stringify(state), deadline, id);
    },

    joinGame(id, guildId, userId, bet) {
      return transaction(() => stake(id, guildId, userId, bet, 'Cược ván nhóm'));
    },

    /** Hoàn cược cho một người rời ván. */
    leaveGame(id, userId) {
      return transaction(() => {
        const row = sql('DELETE FROM stakes WHERE game_id = ? AND user_id = ? RETURNING guild_id, amount').get(
          id,
          userId,
        );
        if (row) addPoints(row.guild_id, userId, row.amount, 'Hoàn cược');
        return Boolean(row);
      });
    },

    /** Xóa ván và trả thưởng theo { userId: điểm }, hoặc hoàn cược mọi người nếu không truyền payouts. */
    finishGame(id, payouts = null) {
      return transaction(() => {
        const game = sql('DELETE FROM games WHERE id = ? RETURNING guild_id').get(id);
        if (!game) return false;
        for (const row of sql('SELECT user_id, amount FROM stakes WHERE game_id = ?').all(id)) {
          const amount = payouts ? (payouts[row.user_id] ?? 0) : row.amount;
          addPoints(game.guild_id, row.user_id, amount, payouts ? 'Trả thưởng ván nhóm' : 'Hoàn cược');
        }
        sql('DELETE FROM stakes WHERE game_id = ?').run(id);
        return true;
      });
    },

    dueGames: (now) => sql('SELECT * FROM games WHERE deadline <= ?').all(now).map(parseGame),

    createPrediction({ id, guildId, question, options, reward, closesAt, channelId }) {
      sql(
        'INSERT INTO predictions (id, guild_id, question, options, reward, closes_at, channel_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
      ).run(id, guildId, question, JSON.stringify(options), reward, closesAt, channelId);
    },

    setPredictionMessage(id, messageId) {
      sql('UPDATE predictions SET message_id = ? WHERE id = ?').run(messageId, id);
    },

    deletePrediction(id) {
      sql('DELETE FROM predictions WHERE id = ?').run(id);
    },

    getPrediction: (id) => parsePrediction(sql('SELECT * FROM predictions WHERE id = ?').get(id)) ?? null,

    /** Các dự đoán chưa có kết quả, cũ nhất trước. */
    pendingPredictions(guildId) {
      return sql("SELECT * FROM predictions WHERE guild_id = ? AND status IN ('open', 'closed') ORDER BY closes_at")
        .all(guildId)
        .map(parsePrediction);
    },

    /** Số người chọn từng phương án, theo thứ tự phương án. */
    guessCounts(id, size) {
      const counts = Array(size).fill(0);
      const rows = sql(
        'SELECT choice, COUNT(*) AS count FROM guesses WHERE prediction_id = ? GROUP BY choice',
      ).all(id);
      for (const { choice, count } of rows) counts[choice] = count;
      return counts;
    },

    /** Chọn hoặc đổi phương án. False nếu đã hết giờ. */
    guess(id, userId, choice, now) {
      return transaction(() => {
        const row = sql("SELECT 1 FROM predictions WHERE id = ? AND status = 'open' AND closes_at > ?").get(id, now);
        if (!row) return false;
        sql(
          'INSERT INTO guesses (prediction_id, user_id, choice) VALUES (?, ?, ?) ON CONFLICT (prediction_id, user_id) DO UPDATE SET choice = excluded.choice',
        ).run(id, userId, choice);
        return true;
      });
    },

    /** Đóng các dự đoán hết giờ và trả về chúng, mỗi dự đoán chỉ một lần. */
    closeDuePredictions(now) {
      return transaction(() => {
        const rows = sql("SELECT * FROM predictions WHERE status = 'open' AND closes_at <= ?").all(now);
        for (const row of rows) sql("UPDATE predictions SET status = 'closed' WHERE id = ?").run(row.id);
        return rows.map((row) => parsePrediction({ ...row, status: 'closed' }));
      });
    },

    /** Chốt kết quả và cộng điểm người đoán đúng; choice là null thì hủy. Trả về người thắng, hoặc null nếu đã chốt. */
    resolvePrediction(id, choice) {
      return transaction(() => {
        const row = sql(
          "UPDATE predictions SET status = 'done' WHERE id = ? AND status IN ('open', 'closed') RETURNING guild_id, reward",
        ).get(id);
        if (!row) return null;
        const winners =
          choice === null
            ? []
            : sql('SELECT user_id FROM guesses WHERE prediction_id = ? AND choice = ?')
                .all(id, choice)
                .map((guess) => guess.user_id);
        for (const userId of winners) {
          ensure(row.guild_id, userId);
          addPoints(row.guild_id, userId, row.reward, 'Dự đoán đúng');
        }
        sql('DELETE FROM guesses WHERE prediction_id = ?').run(id);
        return winners;
      });
    },

    /** Thời điểm gần nhất cần chạy tick, hoặc Infinity. */
    nextDeadline() {
      const { at } = sql(`
        SELECT MIN(at) AS at FROM (
          SELECT MIN(deadline) AS at FROM games
          UNION ALL SELECT MIN(closes_at) FROM predictions WHERE status = 'open'
        )
      `).get();
      return at ?? Infinity;
    },

    close: () => db.close(),
  };
}
