import { canMultitask } from '../rules/physiques.js';

// Mỗi người một lò, dùng chung cho luyện đan (`dan`) và luyện khí (`khi`). Nguyên liệu đã trừ lúc khai lò, kết quả tính khi hết giờ.
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS furnaces (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    recipe TEXT NOT NULL,
    count INTEGER NOT NULL,
    channel_id TEXT,
    started_at INTEGER NOT NULL,
    ends_at INTEGER NOT NULL,
    PRIMARY KEY (guild_id, user_id)
  );
`;

/** Thời gian luyện, mili giây. `settings` là phần settings của nghề, `over` là số phẩm cao hơn yêu cầu. */
export function craftMs({ levelSpeed, masterySpeed, maxSpeed }, minutes, count, over, mastery) {
  const faster = Math.min(Math.max(0, over) * levelSpeed + (mastery - 1) * masterySpeed, maxSpeed);
  return Math.round(minutes * 60_000 * count * (1 - faster));
}

// Thêm sau khi bảng đã chạy thật. Khoáng và phụ trợ đã bỏ vào lò, dạng JSON: { used, boost }. Trống là lò của bản trước hoặc lò luyện đan.
const ADDED_COLUMN = 'extra';

/** Lò luyện. Nhận các hàm chung từ cultivationStore.js. */
export function createFurnace({ db, sql, transaction, read }) {
  db.exec(SCHEMA);
  if (!sql("SELECT 1 FROM pragma_table_info('furnaces') WHERE name = ?").get(ADDED_COLUMN)) db.exec(`ALTER TABLE furnaces ADD COLUMN ${ADDED_COLUMN} TEXT`);
  /** Cách mở lò theo nghề: (row, recipe, count, now, extra) => kết quả. Mỗi nghề tự gắn vào. */
  const finishers = {};
  const find = (guildId, userId) => sql('SELECT * FROM furnaces WHERE guild_id = ? AND user_id = ?').get(guildId, userId) ?? null;
  const remove = (guildId, userId) => sql('DELETE FROM furnaces WHERE guild_id = ? AND user_id = ?').run(guildId, userId);

  return {
    finishers,
    burning: (row) => find(row.guild_id, row.user_id),
    /** Đang ngồi canh lò nên không tu luyện được, trừ thể chất đặc biệt. */
    sealed(row, now) {
      const job = find(row.guild_id, row.user_id);
      return Boolean(job) && job.ends_at > now && !canMultitask(row, job.kind);
    },
    /** Khai lò, đã chắc là lò trống. */
    light(row, { kind, recipe, count, ms, now, channelId = null, extra = null }) {
      sql('INSERT INTO furnaces (guild_id, user_id, kind, recipe, count, channel_id, started_at, ends_at, extra) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
        row.guild_id, row.user_id, kind, recipe, count, channelId, now, now + ms, extra && JSON.stringify(extra),
      );
      return find(row.guild_id, row.user_id);
    },

    methods: {
      /** Lò đang cháy: { kind, recipe, count, started_at, ends_at }, hoặc null. */
      furnace: find,

      /** Dập lò, mất nguyên liệu và tinh lực. Trả về lò vừa dập, hoặc null nếu lò trống hay đã luyện xong. */
      cancelCraft: (guildId, userId, now) =>
        transaction(() => {
          const job = find(guildId, userId);
          if (!job || job.ends_at <= now) return null;
          remove(guildId, userId);
          return job;
        }),

      /** Mở các lò đã hết giờ. Đồ luyện được luôn vào túi, kể cả khi túi đầy. Trả về [{ job, result }]. */
      finishCrafts: (now) =>
        transaction(() =>
          sql('SELECT * FROM furnaces WHERE ends_at <= ? ORDER BY ends_at')
            .all(now)
            .map((job) => {
              remove(job.guild_id, job.user_id);
              return { job, result: finishers[job.kind](read(job.guild_id, job.user_id), job.recipe, job.count, now, job.extra ? JSON.parse(job.extra) : null) };
            }),
        ),
    },
  };
}
