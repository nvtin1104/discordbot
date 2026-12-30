import { config } from '../../config.js';
import { sizeOf } from '../../rules/gear.js';
import { INSIGHT_PILLS } from '../../rules/insight.js';
import { FOUND_GRADES, ITEMS, itemLabel, pillKey } from '../../rules/items.js';
import { priceFor } from '../../rules/renown.js';
import { EXOTICS } from '../../rules/roots.js';

/** Túi đồ: đếm, thêm, bớt, bốc vật phẩm, mua và bán. */
export function createBag(tools) {
  const { read, pick, takePoints, sql, ensure, addPoints, transaction } = tools;

  const countItem = (guildId, userId, item) =>
    sql('SELECT count FROM inventory WHERE guild_id = ? AND user_id = ? AND item = ?').get(guildId, userId, item)
      ?.count ?? 0;

  function addItem(guildId, userId, item, count) {
    sql(
      'INSERT INTO inventory (guild_id, user_id, item, count) VALUES (?, ?, ?, ?) ON CONFLICT (guild_id, user_id, item) DO UPDATE SET count = count + excluded.count',
    ).run(guildId, userId, item, count);
  }

  const takeItem = (guildId, userId, item, count = 1) =>
    sql('UPDATE inventory SET count = count - ? WHERE guild_id = ? AND user_id = ? AND item = ? AND count >= ?').run(
      count,
      guildId,
      userId,
      item,
      count,
    ).changes > 0;

  /** Vật phẩm trong túi theo thứ tự danh mục: [{ item, count }]. */
  const bagOf = (guildId, userId) => {
    const counts = new Map(
      sql('SELECT item, count FROM inventory WHERE guild_id = ? AND user_id = ? AND count > 0')
        .all(guildId, userId)
        .map(({ item, count }) => [item, count]),
    );
    return Object.keys(ITEMS)
      .filter((item) => counts.has(item))
      .map((item) => ({ item, count: counts.get(item) }));
  };

  const shielded = (row) => takeItem(row.guild_id, row.user_id, 'ho_than');

  /** Một vật phẩm cơ duyên, đan thì kèm phẩm ngẫu nhiên. */
  function rollItem() {
    const item = pick(
      Object.entries(ITEMS)
        .filter(([, { find }]) => find)
        .map(([key, { find }]) => [key, find]),
    );
    return ITEMS[item].grade ? pillKey(item, Number(pick(FOUND_GRADES))) : item;
  }

  /** Một viên đan ngộ tính vừa cảnh giới và còn dùng được, tính cả số đang có trong túi. Null nếu không còn loại nào. */
  function rollInsight(row) {
    const open = INSIGHT_PILLS.filter((key) => {
      const { realm, limit } = ITEMS[key].use;
      return row.realm >= realm && row[key] + countItem(row.guild_id, row.user_id, key) < limit;
    });
    return open.length ? pick(open.map((key) => [key, ITEMS[key].use.weight])) : null;
  }

  /** Một loại thiên tài địa bảo. */
  const rollTreasure = () => pick(Object.entries(config.journey.treasures));

  /** Linh Căn Cổ Phương hoặc một dị vật linh căn. */
  const rollExotic = () => pick(['dan_phuong', ...EXOTICS].map((key) => [key, ITEMS[key].find]));

  return {
    countItem, addItem, takeItem, bagOf, shielded, rollItem, rollInsight, rollTreasure, rollExotic,
    methods: {
      /** Túi đồ theo thứ tự danh mục: [{ item, count }]. */
      bag: bagOf,

      /** Mua hàng: 'ok', 'poor' (thiếu linh thạch) hoặc 'full' (túi không đủ chỗ). */
      buy(guildId, userId, item, count) {
        return transaction(() => {
          ensure(guildId, userId);
          const row = read(guildId, userId);
          const cost = priceFor(row, ITEMS[item].price) * count;
          if (tools.gear.freeSpace(row) < sizeOf(item) * count) return 'full';
          if (!takePoints(guildId, userId, cost, `Mua ${count} ${itemLabel(item)}`)) return 'poor';
          addItem(guildId, userId, item, count);
          return 'ok';
        });
      },

      /** Bán hết một loại vật phẩm. Trả về { count, points }, count là 0 nếu không có. */
      sellAll(guildId, userId, item) {
        return transaction(() => {
          const count = countItem(guildId, userId, item);
          if (!count) return { count, points: 0 };
          ensure(guildId, userId);
          takeItem(guildId, userId, item, count);
          const points = ITEMS[item].sell * count;
          addPoints(guildId, userId, points, `Bán ${count} ${itemLabel(item)}`);
          return { count, points };
        });
      },

      /** Vứt hết một loại vật phẩm, không được gì. Trả về số đã vứt. */
      discardAll(guildId, userId, item) {
        return transaction(() => {
          const count = countItem(guildId, userId, item);
          if (count) takeItem(guildId, userId, item, count);
          return count;
        });
      },
    },
  };
}
