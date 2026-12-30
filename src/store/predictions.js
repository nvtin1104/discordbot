const SCHEMA = `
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

/** Dự đoán do quản trị tạo và lựa chọn của thành viên. */
export function createPredictionStore(tools) {
  const { sql, transaction, db, ensure, addPoints } = tools;
  db.exec(SCHEMA);

  const parsePrediction = (row) => row && { ...row, options: JSON.parse(row.options) };

  return {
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

    /** Chốt kết quả và cộng linh thạch cho người đoán đúng; choice là null thì hủy. Trả về người thắng, hoặc null nếu đã chốt. */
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
  };
}
