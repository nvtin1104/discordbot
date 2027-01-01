import { GIFTS, HEAVEN, OMENS } from '../rules/heaven.js';
import { config } from '../config.js';
import { maxDurability } from '../rules/gear.js';
import { ITEMS } from '../rules/items.js';
import { progressOf } from '../rules/realms.js';
import { worldInfo, worldLevel } from '../rules/world.js';

const NEW_YEAR_2027_OPTION = 'gift_dinh_mui_2027';
/** 00:00:00 ngày 01/01/2027 giờ Việt Nam (UTC+7). */
export const NEW_YEAR_2027_AT = Date.parse('2027-01-01T00:00:00+07:00');
const EARLY_NEW_YEAR_QI = 31_122_027;
const OLD_CONSUMABLE_PILLS = Object.entries(ITEMS)
  .filter(([key, item]) => (item.grade === 1 && (item.use || item.energy || item.heal || item.chance || item.keep)) || key === 'thanh_tam')
  .map(([key]) => key);
/** Chỉ các đan dùng bình thường (không gồm đan đột phá / hỗ trợ đột phá / đan linh mạch). */
export const NORMAL_USABLE_PILLS = [
  'tu_linh',
  'an_than',
  'ngo_dao',
  'tu_khi',
  'boi_nguyen',
  'thanh_tam',
  'hoi_luc',
  'hoi_linh',
  'hoi_huyet',
  'cuong_huyet',
  'kim_than',
  'huyen_bo',
  'thiet_cot',
  'tat_phong',
  'ngung_giap',
  'ngo_phap',
  'hon_nguyen_dan',
];

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS omens (
    guild_id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    ends_at INTEGER NOT NULL
  );
`;

/** Thiên cơ: kỳ ngộ tặng mọi người đã tu luyện và dị tượng của cả thế giới, tự đến theo giờ. Nhận các hàm chung từ cultivation/index.js. */
export function createHeaven({ db, sql, transaction, ensure, addPoints, getOption, setOption, between, pick, read, resetDay, grant, addItem, activityRate, bless, serverStatReward }) {
  db.exec(SCHEMA);

  /** Dị tượng đang diễn ra: { kind, ends_at, ...số liệu trong OMENS }, hoặc null. */
  function omenOf(guildId, now) {
    const found = sql('SELECT kind, ends_at FROM omens WHERE guild_id = ? AND ends_at > ?').get(guildId, now);
    return found && OMENS[found.kind] ? { ...OMENS[found.kind], ...found } : null;
  }

  /** Mọi người đã tu luyện của máy chủ, kể cả người không hoạt động. */
  const everyone = (guildId) =>
    sql('SELECT user_id FROM cultivators WHERE guild_id = ? AND (realm > 0 OR qi > 0 OR active_at > 0) ORDER BY user_id').all(guildId).map(({ user_id: userId }) => userId);

  /** Fallback khi bot không được phép đọc Presence: chỉ coi hoạt động vừa xảy ra là dấu hiệu online. */
  function hasRecentActivity(guildId, now) {
    return Boolean(sql('SELECT 1 FROM cultivators WHERE guild_id = ? AND active_at > ? AND active_at <= ? LIMIT 1').get(guildId, now - HEAVEN.onlineMs, now));
  }

  /** Tặng một kỳ ngộ. Mọi người cùng số gốc, linh khí và linh thạch tăng theo từng người. Vật phẩm luôn vào túi, kể cả khi túi đầy. */
  function give(guildId, kind, now) {
    const { minQi, maxQi, minPoints, maxPoints, items, name, stat } = GIFTS[kind];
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
    const worldStat = stat ? serverStatReward(guildId, stat, now) : null;
    return { guildId, type: 'gift', kind, qi, points, item, count, people: people.length, risen, ...(worldStat ? { worldStat } : {}) };
  }

  function appear(guildId, kind, now) {
    const { minMs, maxMs } = OMENS[kind];
    const endsAt = now + between(minMs, maxMs);
    sql('INSERT OR REPLACE INTO omens (guild_id, kind, ends_at) VALUES (?, ?, ?)').run(guildId, kind, endsAt);
    return { guildId, type: 'omen', kind, endsAt };
  }

  /** Các máy chủ đã đến giờ `name` và còn người hoạt động gần đây. Đặt luôn giờ kế tiếp, lần đầu chỉ hẹn giờ, bot tắt lâu cũng chỉ tính một lần. */
  function dueGuilds(name, { minWaitMs, maxWaitMs, quietMs }, now, online = () => false) {
    // Chạy mỗi vài giây nên chỉ hỏi một câu cho mọi máy chủ.
    const due = sql(`
      SELECT guild_id, next FROM (
        SELECT worlds.guild_id, CAST(COALESCE(value, 0) AS INTEGER) AS next
        FROM worlds LEFT JOIN guild_options ON guild_options.guild_id = worlds.guild_id AND name = ?
      ) WHERE next <= ? ORDER BY guild_id
    `).all(name, now);
    return due.filter(({ guild_id: guildId, next }) => {
      setOption(guildId, name, now + between(minWaitMs, maxWaitMs));
      return next > 0 && (online(guildId, now) || Boolean(sql('SELECT 1 AS found FROM cultivators WHERE guild_id = ? AND active_at > ? AND active_at <= ? LIMIT 1').get(guildId, now - quietMs, now)));
    }).map(({ guild_id: guildId }) => guildId);
  }

  return {
    omenOf,
    dueGuilds,

    methods: {
      /**
       * Giáng thiên cơ xuống các máy chủ đã đến giờ, không cần ai đang hoạt động. Trả về danh sách
       * { guildId, type: 'gift', kind, qi, points, item, count, people, risen } hoặc { guildId, type: 'omen', kind, endsAt }.
       */
      hasRecentActivity,
      rollHeaven: (now, online = hasRecentActivity) =>
        transaction(() =>
          dueGuilds('next_heaven', HEAVEN, now, online).flatMap((guildId) => {
            const pending = getOption(guildId, 'next_omen_kind');
            const kind = Object.hasOwn(OMENS, pending) ? pending : pick(Object.entries({ ...GIFTS, ...OMENS }).map(([key, { weight }]) => [key, weight]));
            if (GIFTS[kind]) return [give(guildId, kind, now)];
            // Không đổi sang quà hoặc tiêu hết thời gian buff khi chưa ai online: giữ đúng dị tượng để thử lại.
            if (!online(guildId, now) || omenOf(guildId, now)) {
              setOption(guildId, 'next_omen_kind', kind);
              setOption(guildId, 'next_heaven', now + HEAVEN.retryMs);
              return [];
            }
            setOption(guildId, 'next_omen_kind', null);
            return [appear(guildId, kind, now)];
          }),
        ),
      getOmen: omenOf,

      /** Khôi phục đợt phát quà sớm trước 00h ngày 01/01/2027 (chỉ chạy nếu đã từng phát trước giờ đó). */
      rollbackEarlyNewYear2027: () =>
        transaction(() => {
          const rows = sql("SELECT guild_id, value FROM guild_options WHERE name = ?").all(NEW_YEAR_2027_OPTION);
          const reverted = [];
          for (const { guild_id: guildId, value } of rows) {
            const giftAt = Number(value);
            if (!Number.isFinite(giftAt) || giftAt <= 0 || giftAt >= NEW_YEAR_2027_AT) continue;
            const people = sql('SELECT user_id FROM cultivators WHERE guild_id = ? ORDER BY user_id').all(guildId).map(({ user_id: userId }) => userId);

            // 1. Thu hồi Đinh Mùi Kiếm, đan cũ và 31.122.027 linh khí của từng người.
            sql("DELETE FROM gear WHERE guild_id = ? AND model = 'pk_dd_dinh_mui'").run(guildId);
            for (const userId of people) {
              for (const pill of OLD_CONSUMABLE_PILLS) {
                sql('UPDATE inventory SET count = MAX(0, count - 1) WHERE guild_id = ? AND user_id = ? AND item = ?').run(guildId, userId, pill);
              }
              sql('DELETE FROM inventory WHERE guild_id = ? AND user_id = ? AND count <= 0').run(guildId, userId);
              const row = read(guildId, userId);
              const nextQi = Math.max(0, row.qi - EARLY_NEW_YEAR_QI);
              const nextEarned = Math.max(0, (row.earned_today ?? 0) - EARLY_NEW_YEAR_QI);
              const nextTier = Math.max(1, Math.min(row.best_tier, progressOf({ ...row, qi: nextQi }).tier));
              sql('UPDATE cultivators SET qi = ?, earned_today = ?, best_tier = ? WHERE guild_id = ? AND user_id = ?').run(
                nextQi, nextEarned, nextTier, guildId, userId,
              );
            }

            // 2. Thu hồi linh thạch quà tặng, thưởng lên tầng và thưởng thế giới lên cấp phát sinh trong đợt đó.
            const windowStart = giftAt - 10_000;
            const windowEnd = giftAt + 60_000;
            const histories = sql(
              `SELECT id, user_id, amount, reason FROM history
               WHERE guild_id = ? AND at >= ? AND at <= ?
                 AND (reason = 'Quà Chúc Mừng Năm Mới Đinh Mùi 2027' OR reason LIKE 'Lên %' OR reason LIKE 'Thế giới lên cấp %')`,
            ).all(guildId, windowStart, windowEnd);
            for (const entry of histories) {
              sql('UPDATE members SET points = MAX(0, points - ?) WHERE guild_id = ? AND user_id = ?').run(entry.amount, guildId, entry.user_id);
              const worldMatch = entry.reason.match(/^Thế giới lên cấp (\d+)$/);
              if (worldMatch) {
                const { items } = worldInfo(Number(worldMatch[1]));
                for (const [item, count] of Object.entries(items)) {
                  sql('UPDATE inventory SET count = MAX(0, count - ?) WHERE guild_id = ? AND user_id = ? AND item = ?').run(
                    count, guildId, entry.user_id, item,
                  );
                }
                sql('DELETE FROM inventory WHERE guild_id = ? AND user_id = ? AND count <= 0').run(guildId, entry.user_id);
              }
              sql('DELETE FROM history WHERE id = ?').run(entry.id);
            }

            // 3. Giảm lại linh khí và cấp thế giới.
            const worldRow = sql('SELECT qi FROM worlds WHERE guild_id = ?').get(guildId);
            if (worldRow) {
              const nextWorldQi = Math.max(0, worldRow.qi - EARLY_NEW_YEAR_QI * people.length);
              const nextWorldLevel = worldLevel(nextWorldQi);
              sql('UPDATE worlds SET qi = ?, rewarded = ? WHERE guild_id = ?').run(nextWorldQi, nextWorldLevel, guildId);
            }

            // 4. Xóa dòng nhật ký Thiên Đạo của đợt phát sớm và đặt lại cờ để 00h phát chính thức.
            sql(
              `DELETE FROM chronicle
               WHERE guild_id = ? AND at >= ? AND at <= ?
                 AND (text LIKE '%Chúc Mừng Năm Mới Đinh Mùi 2027%' OR text LIKE '%Thế giới lên cấp%')`,
            ).run(guildId, windowStart, windowEnd);
            setOption(guildId, NEW_YEAR_2027_OPTION, null);
            reverted.push({ guildId, giftAt, count: people.length });
          }
          return reverted;
        }),

      /** Quà Chúc Mừng Năm Mới Đinh Mùi 2027: chỉ phát từ 00:00:00 ngày 01/01/2027 (UTC+7), mỗi máy chủ đúng 1 lần. */
      grantNewYear2027: (now = Date.now()) =>
        transaction(() => {
          if (now < NEW_YEAR_2027_AT) return [];
          const guilds = sql('SELECT DISTINCT guild_id FROM cultivators ORDER BY guild_id').all().map(({ guild_id: guildId }) => guildId);
          const gifted = [];
          const swordModel = 'pk_dd_dinh_mui';
          const swordDurability = maxDurability({ grade: 4, model: swordModel });
          for (const guildId of guilds) {
            if (getOption(guildId, NEW_YEAR_2027_OPTION)) continue;
            const people = sql('SELECT user_id FROM cultivators WHERE guild_id = ? ORDER BY user_id').all(guildId).map(({ user_id: userId }) => userId);
            if (!people.length) continue;
            setOption(guildId, NEW_YEAR_2027_OPTION, now);
            for (const userId of people) {
              ensure(guildId, userId);
              const row = read(guildId, userId);
              resetDay(row, now);
              sql("UPDATE gear SET worn = 0 WHERE guild_id = ? AND user_id = ? AND slot = 'phi_kiem' AND worn = 1").run(guildId, userId);
              sql('INSERT INTO gear (guild_id, user_id, slot, grade, level, durability, worn, model, spirit, skill) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
                guildId,
                userId,
                'phi_kiem',
                4,
                0,
                swordDurability,
                1,
                swordModel,
                1,
                'dinh_mui',
              );
              addPoints(guildId, userId, 2027, 'Quà Chúc Mừng Năm Mới Đinh Mùi 2027');
              for (const pill of NORMAL_USABLE_PILLS) addItem(guildId, userId, pill, 1);
              grant(row, 2027);
            }
            gifted.push({ guildId, count: people.length, pills: NORMAL_USABLE_PILLS.length });
          }
          return gifted;
        }),
    },
  };
}
