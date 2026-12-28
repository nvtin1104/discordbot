import { vietnamDay } from './attendance.js';
import { fight, fighter, monster } from './combat.js';
import { config } from './config.js';
import { ITEMS, itemLabel } from './items.js';
import {
  PATHS,
  REALMS,
  ROOTS,
  STATS,
  breakthroughChance,
  breakthroughLoss,
  quest,
  realmCost,
  speed,
  tierFromQi,
} from './realms.js';

// `qi` là linh khí trong cảnh giới hiện tại, không giới hạn trên nên tích trữ được khi chưa đột phá.
// `best_tier` là tầng cao nhất đã nhận thưởng trong cảnh giới này.
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS cultivators (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    realm INTEGER NOT NULL DEFAULT 0,
    qi INTEGER NOT NULL DEFAULT 0,
    best_tier INTEGER NOT NULL DEFAULT 1,
    root INTEGER NOT NULL,
    potential INTEGER NOT NULL DEFAULT 0,
    ngo_tinh INTEGER NOT NULL DEFAULT 0,
    can_cot INTEGER NOT NULL DEFAULT 0,
    khi_van INTEGER NOT NULL DEFAULT 0,
    the_phach INTEGER NOT NULL DEFAULT 0,
    quest_messages INTEGER NOT NULL DEFAULT 0,
    quest_minutes INTEGER NOT NULL DEFAULT 0,
    fails INTEGER NOT NULL DEFAULT 0,
    retry_at INTEGER NOT NULL DEFAULT 0,
    boost INTEGER NOT NULL DEFAULT 0,
    guard INTEGER NOT NULL DEFAULT 0,
    day TEXT NOT NULL DEFAULT '',
    pills_today INTEGER NOT NULL DEFAULT 0,
    finds_today INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS inventory (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    item TEXT NOT NULL,
    count INTEGER NOT NULL CHECK (count >= 0),
    PRIMARY KEY (guild_id, user_id, item)
  );
  CREATE TABLE IF NOT EXISTS realm_roles (
    guild_id TEXT NOT NULL,
    realm INTEGER NOT NULL,
    role_id TEXT NOT NULL,
    PRIMARY KEY (guild_id, realm)
  );
  CREATE TABLE IF NOT EXISTS world_events (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    message_id TEXT,
    points INTEGER NOT NULL,
    item TEXT,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS boosts (
    guild_id TEXT PRIMARY KEY,
    channel_id TEXT NOT NULL,
    rate REAL NOT NULL,
    ends_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS pk_pairs (
    guild_id TEXT NOT NULL,
    first_id TEXT NOT NULL,
    second_id TEXT NOT NULL,
    day TEXT NOT NULL,
    PRIMARY KEY (guild_id, first_id, second_id)
  );
`;

// Cột thêm sau khi bảng đã chạy thật, nên phải bổ sung vào bảng đang có. Tất cả đều là số, mặc định 0.
const ADDED_COLUMNS = [
  // Nhiệm vụ đột phá: phút nói chuyện, phút live, điểm săn yêu, điểm tỉ thí.
  'quest_talk', 'quest_live', 'quest_kills', 'quest_pk',
  // Thời điểm hết tác dụng của đan tăng tốc.
  'buff_all', 'buff_voice', 'buff_chat',
  // Phần trăm cộng dồn và số lần đột phá theo từng cấp.
  'dao_speed', 'dao_hp', 'dao_attack', 'dao_defense', 'dao_nhan', 'dao_dia', 'dao_thien',
  'hunt_at', 'hunts_today', 'pk_at', 'pk_wins', 'pk_losses',
];
const DAY_MS = 86_400_000;

/** Phần tu luyện của store. Nhận các hàm chung từ createStore. */
export function createCultivation({ db, sql, transaction, ensure, addPoints, takePoints, getOption, setOption, random }) {
  db.exec(SCHEMA);
  const existing = new Set(
    sql("SELECT name FROM pragma_table_info('cultivators')")
      .all()
      .map(({ name }) => name),
  );
  for (const name of ADDED_COLUMNS) {
    if (!existing.has(name)) db.exec(`ALTER TABLE cultivators ADD COLUMN ${name} INTEGER NOT NULL DEFAULT 0`);
  }

  const between = (min, max) => min + Math.floor(random() * (max - min + 1));

  /** Chọn khóa ngẫu nhiên theo trọng số, từ các cặp [khóa, trọng số]. */
  function pick(entries) {
    let left = random() * entries.reduce((sum, [, weight]) => sum + weight, 0);
    for (const [key, weight] of entries) {
      left -= weight;
      if (left < 0) return key;
    }
    return entries.at(-1)[0];
  }
  const rollRoot = (except = -1) =>
    pick(ROOTS.map((root, index) => [index, root.weight]).filter(([index]) => index !== except));
  const rollItem = () =>
    pick(
      Object.entries(ITEMS)
        .filter(([, item]) => item.find)
        .map(([key, item]) => [key, item.find]),
    );

  /** Sự kiện nhân linh khí đang chạy của máy chủ: { rate, ends_at }, hoặc null. */
  const getBoost = (guildId, now) =>
    sql('SELECT rate, ends_at FROM boosts WHERE guild_id = ? AND ends_at > ?').get(guildId, now) ?? null;
  const gainRate = (row, now, source) => speed(row, now, source) * (getBoost(row.guild_id, now)?.rate ?? 1);

  /** Lưu một cơ duyên chung, chờ người nhặt. */
  function addDrop(guildId, channelId, { points = 0, item = null }, now) {
    const event = { id: crypto.randomUUID(), points, item, expiresAt: now + config.drop.openMs };
    sql(
      'INSERT INTO world_events (id, guild_id, channel_id, points, item, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(event.id, guildId, channelId, points, item, event.expiresAt);
    return event;
  }

  const select = (guildId, userId) =>
    sql('SELECT * FROM cultivators WHERE guild_id = ? AND user_id = ?').get(guildId, userId);

  /** Đọc người tu luyện, tạo mới kèm linh căn ngẫu nhiên nếu chưa có. */
  function read(guildId, userId) {
    const found = select(guildId, userId);
    if (found) return found;
    sql('INSERT INTO cultivators (guild_id, user_id, root) VALUES (?, ?, ?)').run(guildId, userId, rollRoot());
    return select(guildId, userId);
  }

  /** `changes` chỉ dùng tên cột viết sẵn trong mã, không bao giờ từ người dùng. */
  function update(row, changes) {
    const columns = Object.keys(changes);
    sql(`UPDATE cultivators SET ${columns.map((name) => `${name} = ?`).join(', ')} WHERE guild_id = ? AND user_id = ?`).run(
      ...Object.values(changes),
      row.guild_id,
      row.user_id,
    );
    Object.assign(row, changes);
  }

  function resetDay(row, now) {
    const day = vietnamDay(now);
    if (row.day !== day) update(row, { day, pills_today: 0, finds_today: 0, hunts_today: 0 });
  }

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

  /** Thưởng linh thạch cho các tầng vừa đạt lần đầu trong cảnh giới. */
  function rewardTiers(row) {
    const { tier } = tierFromQi(row.realm, row.qi);
    if (tier <= row.best_tier) return 0;
    const reward = (tier - row.best_tier) * config.realm.tierPoints * (row.realm + 1);
    update(row, { best_tier: tier });
    addPoints(row.guild_id, row.user_id, reward, `Lên ${REALMS[row.realm].name} tầng ${tier}`);
    return reward;
  }

  /** Cộng linh khí. Chỉ gọi bên trong transaction, sau ensure(). */
  function grant(row, amount) {
    const before = tierFromQi(row.realm, row.qi);
    update(row, { qi: row.qi + amount });
    return { realm: row.realm, amount, before, after: tierFromQi(row.realm, row.qi), reward: rewardTiers(row) };
  }

  /** Cơ duyên riêng khi đang hoạt động, hoặc null. */
  function find(row, chance, now) {
    if (random() >= chance * (1 + row.khi_van * config.stats.luckFind)) return null;
    resetDay(row, now);
    if (row.finds_today >= config.find.perDay) return null;
    update(row, { finds_today: row.finds_today + 1 });
    const { itemChance, minPoints, maxPoints, realmBonus } = config.find;
    if (random() < itemChance) {
      const item = rollItem();
      addItem(row.guild_id, row.user_id, item, 1);
      return { item, points: 0 };
    }
    const points = Math.round(between(minPoints, maxPoints) * (1 + row.realm * realmBonus));
    addPoints(row.guild_id, row.user_id, points, 'Nhặt được linh thạch');
    return { item: null, points };
  }

  /** Mọi điều kiện đột phá của một người, dùng cho cả hiển thị lẫn kiểm tra. `joinedAt` là lúc vào máy chủ. */
  function requirements(row, now, joinedAt) {
    const progress = tierFromQi(row.realm, row.qi);
    if (row.realm === REALMS.length - 1) return { max: true, progress, row };
    const need = quest(row.realm);
    const pill = REALMS[row.realm + 1].pill;
    const has = {
      messages: row.quest_messages,
      minutes: row.quest_minutes,
      talk: row.quest_talk,
      live: row.quest_live,
      days: joinedAt ? Math.max(0, Math.floor((now - joinedAt) / DAY_MS)) : 0,
      kills: row.quest_kills,
      pk: row.quest_pk,
      cores: countItem(row.guild_id, row.user_id, 'yeu_dan'),
      pill: countItem(row.guild_id, row.user_id, pill),
    };
    const activities = ['messages', 'minutes', 'talk', 'live'].filter((key) => has[key] >= need[key]).length;
    const waiting = row.retry_at > now;
    const common =
      progress.full && !waiting && has.pill > 0 && ['days', 'kills', 'pk', 'cores'].every((key) => has[key] >= need[key]);
    const paths = Object.fromEntries(
      Object.entries(PATHS).map(([key, path]) => {
        const qi = Math.round(realmCost(row.realm) * path.qi);
        const wanted = need.activities + path.activities;
        return [
          key,
          {
            qi,
            activities: wanted,
            chance: breakthroughChance(row, key),
            ready: common && row.qi >= qi && activities >= wanted,
          },
        ];
      }),
    );
    return { max: false, row, progress, need, has, pill, activities, waiting, paths, loss: breakthroughLoss(row) };
  }

  return {
    /** Dùng trong transaction khác của store, ví dụ khi điểm danh. */
    grantCheckIn(guildId, userId, now) {
      const row = read(guildId, userId);
      return grant(row, Math.round(config.attendance.qi * gainRate(row, now)));
    },

    methods: {
      getCultivator: (guildId, userId) => transaction(() => read(guildId, userId)),

      /** Linh khí từ tin nhắn. Trả về null nếu chưa hết thời gian chờ. */
      chat(guildId, userId, now) {
        return transaction(() => {
          ensure(guildId, userId);
          const { changes } = sql(
            'UPDATE members SET last_message_at = ? WHERE guild_id = ? AND user_id = ? AND last_message_at <= ?',
          ).run(now, guildId, userId, now - config.message.cooldownMs);
          if (!changes) return null;
          const row = read(guildId, userId);
          const amount = between(config.message.minQi, config.message.maxQi) * gainRate(row, now, 'chat');
          const result = grant(row, Math.round(amount));
          // Nhiệm vụ chỉ tính từ sau khi viên mãn.
          if (result.before.full) update(row, { quest_messages: row.quest_messages + 1 });
          return { ...result, find: find(row, config.find.message, now) };
        });
      },

      /** Linh khí cho một phút treo voice. `talk`: đang mở mic với người khác, `live`: đang live stream. */
      idle(guildId, userId, rate, now, { talk = false, live = false } = {}) {
        return transaction(() => {
          ensure(guildId, userId);
          const row = read(guildId, userId);
          const result = grant(row, Math.round(config.voice.qiPerMinute * rate * gainRate(row, now, 'voice')));
          if (result.before.full) {
            update(row, {
              quest_minutes: row.quest_minutes + 1,
              quest_talk: row.quest_talk + Number(talk),
              quest_live: row.quest_live + Number(live),
            });
          }
          return { ...result, find: find(row, config.find.voice, now) };
        });
      },

      requirements: (guildId, userId, now, joinedAt) =>
        transaction(() => requirements(read(guildId, userId), now, joinedAt)),

      /** Thử đột phá theo một cấp trong PATHS. Trả về { status: 'blocked' | 'fail' | 'success', ... }. */
      breakthrough(guildId, userId, path, now, joinedAt) {
        return transaction(() => {
          ensure(guildId, userId);
          const row = read(guildId, userId);
          const needs = requirements(row, now, joinedAt);
          if (needs.max || !Object.hasOwn(PATHS, path) || !needs.paths[path].ready) return { status: 'blocked' };
          takeItem(guildId, userId, needs.pill);
          if (random() >= needs.paths[path].chance) {
            const lost = Math.min(needs.loss, row.qi);
            update(row, {
              qi: row.qi - lost,
              fails: row.fails + 1,
              retry_at: now + config.breakthrough.waitMs,
              boost: 0,
              guard: 0,
            });
            return { status: 'fail', lost, realm: row.realm, chance: breakthroughChance(row, path) };
          }
          takeItem(guildId, userId, 'yeu_dan', needs.need.cores);
          const realm = row.realm + 1;
          const gain = PATHS[path];
          update(row, {
            realm,
            qi: row.qi - needs.paths[path].qi,
            best_tier: 1,
            quest_messages: 0,
            quest_minutes: 0,
            quest_talk: 0,
            quest_live: 0,
            quest_kills: 0,
            quest_pk: 0,
            fails: 0,
            boost: 0,
            potential: row.potential + gain.potential,
            dao_speed: row.dao_speed + gain.speed,
            dao_hp: row.dao_hp + gain.hp,
            dao_attack: row.dao_attack + gain.attack,
            dao_defense: row.dao_defense + gain.defense,
            [`dao_${path}`]: row[`dao_${path}`] + 1,
          });
          const points = config.breakthrough.points * realm;
          addPoints(guildId, userId, points, `Đột phá ${REALMS[realm].name}`);
          const reward = points + rewardTiers(row);
          return { status: 'success', realm, reward, progress: tierFromQi(realm, row.qi) };
        });
      },

      /** Săn một yêu thú: { status: 'wait' | 'limit' | 'ok', ... }. */
      hunt(guildId, userId, kind, now) {
        return transaction(() => {
          ensure(guildId, userId);
          const row = read(guildId, userId);
          resetDay(row, now);
          if (row.hunts_today >= config.hunt.perDay) return { status: 'limit' };
          if (row.hunt_at > now) return { status: 'wait', at: row.hunt_at };
          update(row, { hunts_today: row.hunts_today + 1, hunt_at: now + config.hunt.waitMs });
          const me = fighter(row);
          const enemy = monster(row, kind, random);
          const battle = { status: 'ok', me, enemy, ...fight(me, enemy, random), huntsLeft: config.hunt.perDay - row.hunts_today };
          if (!battle.win) return battle;
          const prize = config.hunt.kinds[kind];
          const points = Math.round(
            between(prize.minPoints, prize.maxPoints) * (1 + row.realm * config.find.realmBonus),
          );
          const cores = random() < prize.chance ? prize.cores : 0;
          if (cores) addItem(guildId, userId, 'yeu_dan', cores);
          addPoints(guildId, userId, points, `Săn ${enemy.name}`);
          update(row, { quest_kills: row.quest_kills + prize.kills });
          return { ...battle, points, cores, kills: prize.kills, grant: grant(row, Math.round(prize.qi * gainRate(row, now))) };
        });
      },

      /** Tỉ thí giữa hai người đã đồng ý: { status: 'wait' | 'ok', ... }. `win` là người thứ nhất thắng. */
      spar(guildId, firstId, secondId, now) {
        return transaction(() => {
          const people = [firstId, secondId].map((id) => {
            ensure(guildId, id);
            return read(guildId, id);
          });
          const busy = people.find((row) => row.pk_at > now);
          if (busy) return { status: 'wait', userId: busy.user_id, at: busy.pk_at };
          const [first, second] = people.map(fighter);
          const battle = { status: 'ok', first, second, ...fight(first, second, random) };
          const day = vietnamDay(now);
          const { changes } = sql(`
            INSERT INTO pk_pairs (guild_id, first_id, second_id, day) VALUES (?, ?, ?, ?)
            ON CONFLICT (guild_id, first_id, second_id) DO UPDATE SET day = excluded.day WHERE day <> excluded.day
          `).run(guildId, ...[firstId, secondId].sort(), day);
          const counted = changes > 0;
          const { waitMs, winScore, loseScore, points } = config.pk;
          let reward = 0;
          for (const [index, row] of people.entries()) {
            const won = battle.win === (index === 0);
            update(row, {
              pk_at: now + waitMs,
              pk_wins: row.pk_wins + Number(won),
              pk_losses: row.pk_losses + Number(!won),
              quest_pk: row.quest_pk + (counted ? (won ? winScore : loseScore) : 0),
            });
            if (won && counted) {
              reward = points * (row.realm + 1);
              addPoints(guildId, row.user_id, reward, 'Thắng tỉ thí');
            }
          }
          return { ...battle, counted, reward };
        });
      },

      /** Cộng một điểm tiềm năng vào chỉ số. False nếu hết điểm. */
      raiseStat(guildId, userId, stat) {
        return transaction(() => {
          const row = read(guildId, userId);
          if (!Object.hasOwn(STATS, stat) || row.potential < 1) return false;
          update(row, { potential: row.potential - 1, [stat]: row[stat] + 1 });
          return true;
        });
      },

      topCultivators: (guildId) =>
        sql(
          'SELECT user_id, realm, qi FROM cultivators WHERE guild_id = ? AND (realm > 0 OR qi > 0) ORDER BY realm DESC, qi DESC, user_id LIMIT ?',
        ).all(guildId, config.topSize),

      /** Túi đồ theo thứ tự danh mục: [{ item, count }]. */
      bag: (guildId, userId) =>
        Object.keys(ITEMS)
          .map((item) => ({ item, count: countItem(guildId, userId, item) }))
          .filter(({ count }) => count > 0),

      /** Mua hàng. False nếu thiếu linh thạch. */
      buy(guildId, userId, item, count) {
        return transaction(() => {
          const cost = ITEMS[item].price * count;
          if (!takePoints(guildId, userId, cost, `Mua ${count} ${itemLabel(item)}`)) return false;
          addItem(guildId, userId, item, count);
          return true;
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

      /** Dùng một vật phẩm: { status: 'none' | 'limit' | 'active' | 'ok', ... }. */
      useItem(guildId, userId, item, now) {
        return transaction(() => {
          const { use } = ITEMS[item];
          if (!use || !countItem(guildId, userId, item)) return { status: 'none' };
          ensure(guildId, userId);
          const row = read(guildId, userId);
          resetDay(row, now);
          if (use.qi && row.pills_today >= config.pillsPerDay) return { status: 'limit' };
          if (use.flag && row[use.flag]) return { status: 'active' };
          if (use.buff) {
            const column = `buff_${use.buff}`;
            const until = Math.max(row[column], now) + use.ms;
            if (until > now + config.maxBuffMs) return { status: 'active' };
            takeItem(guildId, userId, item);
            update(row, { [column]: until });
            return { status: 'ok', until };
          }
          takeItem(guildId, userId, item);
          if (use.qi) {
            update(row, { pills_today: row.pills_today + 1 });
            return { status: 'ok', grant: grant(row, use.qi) };
          }
          update(row, use.flag ? { [use.flag]: 1 } : { root: rollRoot(row.root) });
          return { status: 'ok', row };
        });
      },

      /** Tạo cơ duyên chung nếu đã đến giờ, hoặc null. Lần đầu chỉ hẹn giờ. */
      rollDrop(guildId, channelId, now) {
        const next = Number(getOption(guildId, 'next_drop') ?? 0);
        if (next > now) return null;
        return transaction(() => {
          const { minWaitMs, maxWaitMs, minPoints, maxPoints } = config.drop;
          setOption(guildId, 'next_drop', now + between(minWaitMs, maxWaitMs));
          if (!next) return null;
          const item = random() < config.find.itemChance ? rollItem() : null;
          return addDrop(guildId, channelId, { points: item ? 0 : between(minPoints, maxPoints), item }, now);
        });
      },

      /** Thả cơ duyên ngay, không đụng tới lịch thả tự động. */
      addDrop,

      getBoost,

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

      setDropMessage(id, channelId, messageId) {
        sql('UPDATE world_events SET channel_id = ?, message_id = ? WHERE id = ?').run(channelId, messageId, id);
      },

      deleteDrop(id) {
        sql('DELETE FROM world_events WHERE id = ?').run(id);
      },

      /** Nhận cơ duyên chung, chỉ người đầu tiên được. Trả về null nếu đã có người nhận hoặc hết hạn. */
      claimDrop(id, guildId, userId, now) {
        return transaction(() => {
          const event = sql(
            'DELETE FROM world_events WHERE id = ? AND guild_id = ? AND expires_at > ? RETURNING points, item',
          ).get(id, guildId, now);
          if (!event) return null;
          ensure(guildId, userId);
          if (event.item) addItem(guildId, userId, event.item, 1);
          addPoints(guildId, userId, event.points, 'Cơ duyên');
          return { points: event.points, item: event.item };
        });
      },

      /** Xóa và trả về các cơ duyên hết hạn. */
      expireDrops: (now) =>
        sql('DELETE FROM world_events WHERE expires_at <= ? RETURNING channel_id, message_id').all(now),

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
