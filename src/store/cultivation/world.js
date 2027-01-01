import { config } from '../../config.js';
import { WORLD_HARVEST_GOAL, worldInfo, worldLevel, worldVein, worldYear } from '../../rules/world.js';
import { vietnamDay } from '../../rules/attendance.js';

/** Thế giới của máy chủ: cấp, lịch năm, sự kiện nhân linh khí và role mốc. */
export function createWorld(tools) {
  const { db, addItem, sql, ensure, getOption, addPoints, setOption, transaction, activePeople } = tools;
  db.exec(`
    CREATE TABLE IF NOT EXISTS world_harvests (
      guild_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      day TEXT NOT NULL,
      item TEXT NOT NULL,
      bonus INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (guild_id, user_id, day)
    );
    CREATE INDEX IF NOT EXISTS world_harvests_day ON world_harvests (guild_id, day);
  `);

  function worldHarvestStatus(guildId, userId, now) {
    const day = vietnamDay(now);
    const { level } = getWorld(guildId);
    const activity = sql('SELECT active_at FROM cultivators WHERE guild_id = ? AND user_id = ?').get(guildId, userId)?.active_at ?? 0;
    const active = activity > 0 && activity <= now && vietnamDay(activity) === day;
    const { participants } = sql('SELECT COUNT(*) AS participants FROM world_harvests WHERE guild_id = ? AND day = ?').get(guildId, day);
    const harvest = sql('SELECT item, bonus FROM world_harvests WHERE guild_id = ? AND user_id = ? AND day = ?').get(guildId, userId, day) ?? null;
    return { level, day, active, participants, goal: WORLD_HARVEST_GOAL, harvest };
  }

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
      worldHarvestStatus,
      harvestWorld(guildId, userId, item, now) {
        return transaction(() => {
          const vein = worldVein(item);
          const state = worldHarvestStatus(guildId, userId, now);
          if (!vein || state.level < vein.level) return { status: 'locked' };
          if (state.harvest) return { status: 'done' };
          if (!state.active) return { status: 'inactive' };
          const inserted = sql('INSERT OR IGNORE INTO world_harvests (guild_id, user_id, day, item) VALUES (?, ?, ?, ?)').run(guildId, userId, state.day, item);
          if (!inserted.changes) return { status: 'done' };
          ensure(guildId, userId);
          addItem(guildId, userId, item, vein.count);
          sql('DELETE FROM world_harvests WHERE guild_id = ? AND day < ?').run(guildId, vietnamDay(now - 7 * 86_400_000));
          return { status: 'ok', item, count: vein.count };
        });
      },
      claimWorldResonance(guildId, userId, now) {
        return transaction(() => {
          const state = worldHarvestStatus(guildId, userId, now);
          if (!state.harvest) return { status: 'unharvested' };
          if (state.harvest.bonus) return { status: 'done' };
          if (state.participants < state.goal) return { status: 'waiting' };
          const { item } = state.harvest;
          if (!worldVein(item)) return { status: 'locked' };
          const updated = sql('UPDATE world_harvests SET bonus = 1 WHERE guild_id = ? AND user_id = ? AND day = ? AND bonus = 0').run(guildId, userId, state.day);
          if (!updated.changes) return { status: 'done' };
          addItem(guildId, userId, item, 1);
          return { status: 'ok', item, count: 1 };
        });
      },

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
