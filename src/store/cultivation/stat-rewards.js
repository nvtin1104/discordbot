import { vietnamDay } from '../../rules/attendance.js';
import { attributeInfo } from '../../rules/attributes.js';
import { STATS } from '../../rules/realms.js';

/** Phần thưởng chỉ số vĩnh viễn: một lần riêng/ngày/người, một lần mỗi chỉ số/ngày/máy chủ. */
export function createStatRewards({ db, sql, update, pick }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS stat_reward_days (
      guild_id TEXT NOT NULL,
      scope TEXT NOT NULL,
      day TEXT NOT NULL,
      PRIMARY KEY (guild_id, scope, day)
    );
    CREATE INDEX IF NOT EXISTS stat_reward_days_date ON stat_reward_days (guild_id, day);
  `);

  function reserve(guildId, scope, now) {
    const day = vietnamDay(now);
    const added = sql('INSERT OR IGNORE INTO stat_reward_days (guild_id, scope, day) VALUES (?, ?, ?)').run(guildId, scope, day).changes > 0;
    if (added) sql('DELETE FROM stat_reward_days WHERE guild_id = ? AND day < ?').run(guildId, vietnamDay(now - 7 * 86_400_000));
    return added;
  }

  // Các hàm này luôn được gọi bên trong transaction của việc phát thưởng.
  function personalStatReward(row, now) {
    if (!reserve(row.guild_id, `person:${row.user_id}`, now)) return null;
    const stat = pick(Object.keys(STATS).map((key) => [key, key === 'ngo_tinh' ? 1 : 3]));
    const before = attributeInfo(row, stat);
    update(row, { [stat]: row[stat] + 1 });
    const after = attributeInfo(row, stat);
    return { stat, amount: 1, ...(after.level > before.level && { promotion: { level: after.level, name: after.name, unlocked: after.passives.filter((passive) => passive.level === after.level).map(({ name }) => name) } }) };
  }

  function serverStatReward(guildId, stat, now) {
    if (!Object.hasOwn(STATS, stat)) return null;
    // Chỉ người đã thực sự tu luyện, không tạo hồ sơ hàng loạt hoặc thưởng cho người chưa chơi.
    const where = 'guild_id = ? AND (realm > 0 OR qi > 0 OR active_at > 0)';
    if (!sql(`SELECT 1 FROM cultivators WHERE ${where} LIMIT 1`).get(guildId)) return null;
    if (!reserve(guildId, `world:${stat}`, now)) return null;
    // stat lấy từ danh mục đã xác thực, không phải dữ liệu tự do.
    const people = sql(`UPDATE cultivators SET ${stat} = ${stat} + 1 WHERE ${where}`).run(guildId).changes;
    return { stat, amount: 1, people };
  }

  return { personalStatReward, serverStatReward };
}
