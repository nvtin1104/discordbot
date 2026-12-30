import catalog from '../catalog/thien-co.json' with { type: 'json' };
import { config } from '../config.js';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS omens (
    guild_id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    ends_at INTEGER NOT NULL
  );
`;
export const HEAVEN = catalog.settings;
export const GIFTS = catalog.gifts;
export const OMENS = catalog.omens;

/** Thiên cơ: kỳ ngộ tặng mọi người đã tu luyện và dị tượng của cả thế giới, tự đến theo giờ. Nhận các hàm chung từ cultivationStore.js. */
export function createHeaven({ db, sql, transaction, ensure, addPoints, getOption, setOption, between, pick, read, resetDay, grant, addItem, activityRate, bless }) {
  db.exec(SCHEMA);

  /** Dị tượng đang diễn ra: { kind, ends_at, ...số liệu trong OMENS }, hoặc null. */
  function omenOf(guildId, now) {
    const found = sql('SELECT kind, ends_at FROM omens WHERE guild_id = ? AND ends_at > ?').get(guildId, now);
    return found && OMENS[found.kind] ? { ...OMENS[found.kind], ...found } : null;
  }

  /** Mọi người đã tu luyện của máy chủ, kể cả người không hoạt động. */
  const everyone = (guildId) =>
    sql('SELECT user_id FROM cultivators WHERE guild_id = ? AND (realm > 0 OR qi > 0) ORDER BY user_id').all(guildId).map(({ user_id: userId }) => userId);

  /** Tặng một kỳ ngộ. Mọi người cùng số gốc, linh khí và linh thạch tăng theo từng người. Vật phẩm luôn vào túi, kể cả khi túi đầy. */
  function give(guildId, kind, now) {
    const { minQi, maxQi, minPoints, maxPoints, items, name } = GIFTS[kind];
    const qi = maxQi ? between(minQi, maxQi) : 0;
    const points = maxPoints ? between(minPoints, maxPoints) : 0;
    const item = items ? pick(Object.entries(items).map(([key, { weight }]) => [key, weight])) : null;
    const count = item ? items[item].count : 0;
    const people = everyone(guildId);
    const risen = [];
    for (const userId of people) {
      ensure(guildId, userId);
      const row = read(guildId, userId);
      resetDay(row, now);
      if (points) addPoints(guildId, userId, Math.round(points * (1 + row.realm * config.find.realmBonus)), name);
      if (item) addItem(guildId, userId, item, count);
      if (qi && grant(row, Math.round(qi * activityRate(row, now))).reward) risen.push(userId);
    }
    if (qi) bless(guildId);
    return { guildId, type: 'gift', kind, qi, points, item, count, people: people.length, risen };
  }

  function appear(guildId, kind, now) {
    const { minMs, maxMs } = OMENS[kind];
    const endsAt = now + between(minMs, maxMs);
    sql('INSERT OR REPLACE INTO omens (guild_id, kind, ends_at) VALUES (?, ?, ?)').run(guildId, kind, endsAt);
    return { guildId, type: 'omen', kind, endsAt };
  }

  /** Các máy chủ đã đến giờ `name` và còn người hoạt động gần đây. Đặt luôn giờ kế tiếp, lần đầu chỉ hẹn giờ, bot tắt lâu cũng chỉ tính một lần. */
  function dueGuilds(name, { minWaitMs, maxWaitMs, quietMs }, now) {
    return sql('SELECT guild_id FROM worlds').all().map(({ guild_id: guildId }) => guildId).filter((guildId) => {
      const next = Number(getOption(guildId, name) ?? 0);
      if (next > now) return false;
      setOption(guildId, name, now + between(minWaitMs, maxWaitMs));
      return next > 0 && Boolean(sql('SELECT 1 AS found FROM cultivators WHERE guild_id = ? AND active_at > ? LIMIT 1').get(guildId, now - quietMs));
    });
  }

  return {
    omenOf,
    dueGuilds,

    methods: {
      /**
       * Giáng thiên cơ xuống các máy chủ đã đến giờ, không cần ai đang hoạt động. Trả về danh sách
       * { guildId, type: 'gift', kind, qi, points, item, count, people, risen } hoặc { guildId, type: 'omen', kind, endsAt }.
       */
      rollHeaven: (now) =>
        transaction(() =>
          dueGuilds('next_heaven', HEAVEN, now).map((guildId) => {
            const kind = pick(Object.entries({ ...GIFTS, ...OMENS }).map(([key, { weight }]) => [key, weight]));
            return GIFTS[kind] ? give(guildId, kind, now) : appear(guildId, kind, now);
          }),
        ),
      getOmen: omenOf,
    },
  };
}
