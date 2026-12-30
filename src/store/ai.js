import { config } from '../config.js';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS ai_usage (
    day TEXT NOT NULL,
    user_id TEXT NOT NULL,
    questions INTEGER NOT NULL DEFAULT 0,
    neurons REAL NOT NULL DEFAULT 0,
    PRIMARY KEY (day, user_id)
  );
  CREATE TABLE IF NOT EXISTS ai_drafts (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    data TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );
`;

/** Cloudflare đặt lại mức miễn phí lúc 0h UTC, tức 7h sáng giờ Việt Nam. */
const utcDay = (now) => new Date(now).toISOString().slice(0, 10);

/** Hạn mức và bản nháp của trợ lý AI. */
export function createAiStore({ db, sql, transaction }) {
  db.exec(SCHEMA);
  return {
    /** Giữ một lượt hỏi. Trả về 'ok', 'user' (người này hết lượt) hoặc 'total' (cả bot hết hạn mức). */
    takeQuestion(userId, now) {
      return transaction(() => {
        const day = utcDay(now);
        sql('DELETE FROM ai_usage WHERE day < ?').run(day);
        const { neurons } = sql('SELECT COALESCE(SUM(neurons), 0) AS neurons FROM ai_usage WHERE day = ?').get(day);
        if (neurons >= config.ai.neuronsPerDay) return 'total';
        const used = sql('SELECT questions FROM ai_usage WHERE day = ? AND user_id = ?').get(day, userId)?.questions ?? 0;
        if (used >= config.ai.questionsPerDay) return 'user';
        sql(
          'INSERT INTO ai_usage (day, user_id, questions) VALUES (?, ?, 1) ON CONFLICT (day, user_id) DO UPDATE SET questions = questions + 1',
        ).run(day, userId);
        return 'ok';
      });
    },

    addNeurons(userId, neurons, now) {
      sql(
        'INSERT INTO ai_usage (day, user_id, neurons) VALUES (?, ?, ?) ON CONFLICT (day, user_id) DO UPDATE SET neurons = neurons + excluded.neurons',
      ).run(utcDay(now), userId, neurons);
    },

    saveDraft(id, guildId, draft, now) {
      sql('DELETE FROM ai_drafts WHERE expires_at <= ?').run(now);
      sql('INSERT INTO ai_drafts (id, guild_id, data, expires_at) VALUES (?, ?, ?, ?)').run(
        id,
        guildId,
        JSON.stringify(draft),
        now + config.ai.draftMs,
      );
    },

    /** Lấy bản nháp ra đúng một lần, null nếu đã dùng hoặc hết hạn. */
    takeDraft(id, guildId, now) {
      const row = sql('DELETE FROM ai_drafts WHERE id = ? AND guild_id = ? AND expires_at > ? RETURNING data').get(
        id,
        guildId,
        now,
      );
      return row ? JSON.parse(row.data) : null;
    },
  };
}
