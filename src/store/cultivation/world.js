import { config } from '../../config.js';
import { worldInfo, worldLevel, worldYear } from '../../rules/world.js';

/** Thế giới của máy chủ: cấp, lịch năm, sự kiện nhân linh khí và role mốc. */
export function createWorld(tools) {
  const { addItem, sql, ensure, getOption, addPoints, setOption, transaction, activePeople } = tools;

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

  return {
    getBoost, getWorld,
    methods: {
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
