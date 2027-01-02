import { ASCEND } from '../../rules/dai-nang.js';
import { REALMS, progressOf, realmCost } from '../../rules/realms.js';

/** Đưa một người thẳng lên cảnh giới cao nhất mà không đụng tới thế giới (ẩn thế). Nhận các hàm chung từ cultivation/index.js. */
export function createAscend({ sql, transaction, read, update, getOption, setOption }) {
  /** Mỗi người chỉ một lần. Trả về false nếu người này chưa tu luyện hoặc đã phi thăng rồi. */
  function ascend(guildId, userId) {
    return transaction(() => {
      const name = `ascended:${userId}`;
      if (getOption(guildId, name) || !sql('SELECT 1 AS found FROM cultivators WHERE guild_id = ? AND user_id = ?').get(guildId, userId)) return false;
      const row = read(guildId, userId);
      const top = REALMS.length - 1;
      update(row, { realm: top, qi: realmCost(top), an_the: 1 });
      // Không thưởng linh thạch cho các tầng nhảy qua.
      update(row, { best_tier: progressOf(row).tier });
      setOption(guildId, name, '1');
      return true;
    });
  }
  for (const { guild, user } of ASCEND) ascend(guild, user);
  /** Những lần phi thăng chưa báo, mỗi lần chỉ trả về một lần: [{ guildId, userId }]. */
  const takeAscensions = () =>
    transaction(() =>
      sql("SELECT guild_id, name FROM guild_options WHERE name LIKE 'ascended:%' AND value = '1'").all().map(({ guild_id: guildId, name }) => {
        setOption(guildId, name, '2'); // 2: đã báo
        return { guildId, userId: name.slice('ascended:'.length) };
      }),
    );
  return { methods: { ascend, takeAscensions } };
}
