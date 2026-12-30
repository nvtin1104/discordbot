import { config } from '../config.js';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS chronicle (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    user_id TEXT,
    text TEXT NOT NULL,
    at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS chronicle_guild ON chronicle (guild_id, id);
`;
/** Bao nhiêu dòng mới thì dọn dòng cũ một lần. */
const TRIM_EVERY = 50;

/** Nhật ký Thiên Đạo: mọi chuyện xảy ra trong thế giới tu tiên, mỗi chuyện một dòng. */
export function createChronicle({ db, sql }) {
  db.exec(SCHEMA);
  return {
    /** Ghi một dòng. `userId` là người gặp chuyện, null nếu là chuyện chung. */
    record(guildId, userId, text, at) {
      const { id } = sql('INSERT INTO chronicle (guild_id, user_id, text, at) VALUES (?, ?, ?, ?) RETURNING id').get(guildId, userId, text, at);
      if (id % TRIM_EVERY) return;
      sql(`
        DELETE FROM chronicle WHERE guild_id = ? AND id <= (
          SELECT id FROM chronicle WHERE guild_id = ? ORDER BY id DESC LIMIT 1 OFFSET ?
        )
      `).run(guildId, guildId, config.chronicle.size);
    },

    /** Một trang, mới nhất trước: { rows: [{ user_id, text, at }], more }. Có `userId` thì chỉ lấy chuyện của người đó. */
    chronicle(guildId, userId, page) {
      const { page: size } = config.chronicle;
      const rows = sql(
        'SELECT user_id, text, at FROM chronicle WHERE guild_id = ? AND (? IS NULL OR user_id = ?) ORDER BY id DESC LIMIT ? OFFSET ?',
      ).all(guildId, userId, userId, size + 1, page * size);
      return { rows: rows.slice(0, size), more: rows.length > size };
    },
  };
}
