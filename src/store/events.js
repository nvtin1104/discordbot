import { EVENT_KINDS, TRIAL_KINDS, crowdRate, trialChance } from '../rules/events.js';
import { fighter, powerOf } from '../rules/combat.js';
import { config } from '../config.js';
import { coreKey } from '../rules/items.js';
import { BOND, NPC, bondLevel } from '../rules/npc.js';
import { REALMS } from '../rules/realms.js';
import { split } from '../rules/share.js';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS world_events (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    message_id TEXT,
    points INTEGER NOT NULL,
    item TEXT,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS event_members (
    event_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    PRIMARY KEY (event_id, user_id)
  );
`;
/** Cột thêm sau khi bảng đã chạy thật. */
const ADDED_COLUMNS = {
  kind: "TEXT NOT NULL DEFAULT 'drop'",
  qi: 'INTEGER NOT NULL DEFAULT 0',
  power: 'INTEGER NOT NULL DEFAULT 0',
  // NPC giảng đạo, và các NPC cùng tham gia, cách nhau bằng dấu phẩy.
  host: 'INTEGER NOT NULL DEFAULT 0',
  allies: "TEXT NOT NULL DEFAULT ''",
};
/** Sự kiện cả nhóm cùng đánh, có NPC tham gia. */
const GROUP_KINDS = new Set(['secretRealm', 'raid']);

/** Sự kiện nhóm của store: cơ duyên, bí cảnh, yêu thú tập kích và các thử thách riêng. Nhận các hàm chung từ cultivation/index.js. */
export function createEvents(tools) {
  const { db, sql, transaction, ensure, addPoints, getOption, setOption, random, between, pick, rollItem } = tools;
  const { read, grant, gainRate, receive, activePeople, isSafe, lossOf, takeQi, shielded, tryFortune, rollExotic, rollTreasure, offerLegacy, offerBody, npcs, luckWeight, addRenown, addMind } = tools;

  db.exec(SCHEMA);
  const existing = sql("SELECT name FROM pragma_table_info('world_events')").all().map(({ name }) => name);
  for (const [name, type] of Object.entries(ADDED_COLUMNS)) {
    if (!existing.includes(name)) db.exec(`ALTER TABLE world_events ADD COLUMN ${name} ${type}`);
  }

  const powerFor = (row, now) => powerOf(fighter(row, now));
  /** Căn bậc hai để người cảnh giới cao không lấy gần hết phần của người mới. */
  const powerWeight = (row, now) => Math.sqrt(powerFor(row, now));
  const totalPower = (people, now) => people.reduce((sum, row) => sum + powerFor(row, now), 0);
  /** Độ khó của bí cảnh hoặc tập kích với nhóm này: theo tổng chiến lực, thêm mỗi người thì dễ hơn một chút. */
  function difficulty(kind, people, now) {
    const { power, soloPower } = config[kind];
    const { crowdEase, maxEase } = config.world;
    if (!people.length) return Math.round(powerOf(REALMS[0].stats) * soloPower);
    const rate = people.length > 1 ? power * (1 - Math.min((people.length - 1) * crowdEase, maxEase)) : soloPower;
    return Math.round(totalPower(people, now) * rate);
  }
  const average = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

  const enter = (id, userId) =>
    sql('INSERT OR IGNORE INTO event_members (event_id, user_id) VALUES (?, ?)').run(id, userId).changes > 0;

  /**
   * Tạo một sự kiện và tự ghi danh những người đang hoạt động, trả về kèm `members`.
   * Cơ duyên cần `points` hoặc `item`, các loại khác tự tính theo những người đó.
   */
  function create(guildId, channelId, { kind = 'drop', points = 0, item = null, host = 0 }, now) {
    const settings = config[kind];
    const event = { id: crypto.randomUUID(), kind, points, item, qi: 0, power: 0, expiresAt: now + settings.openMs };
    const people = activePeople(guildId, now, config.world.activeMs);
    if (TRIAL_KINDS.includes(kind)) {
      event.item = null;
      event.points = settings.maxPoints ? between(settings.minPoints, settings.maxPoints) : 0;
      event.qi = settings.maxQi ? between(settings.minQi, settings.maxQi) : 0;
    } else if (kind !== 'drop') {
      const realm = people.length ? average(people.map((row) => row.realm)) : 0;
      const bonus = 1 + realm * config.find.realmBonus;
      event.item = null;
      event.points = Math.round(between(settings.minPoints, settings.maxPoints) * bonus);
      event.qi = between(settings.minQi, settings.maxQi);
      event.power = difficulty(kind, people, now);
    }
    const allies = GROUP_KINDS.has(kind) ? npcs.volunteers(guildId) : [];
    event.host = host;
    event.allies = allies.map(({ id }) => id).join(',');
    sql(
      'INSERT INTO world_events (id, guild_id, channel_id, points, item, expires_at, kind, qi, power, host, allies) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(event.id, guildId, channelId, event.points, event.item, event.expiresAt, kind, event.qi, event.power, event.host, event.allies);
    for (const { user_id: userId } of people) enter(event.id, userId);
    return withNpcs({ ...event, members: membersOf(event.id) });
  }

  const idsOf = (event) => [event.host, ...event.allies.split(',')].map(Number).filter(Boolean);
  /** Kèm tên các NPC để hiển thị: `hostNpc` và `allyNpcs`. */
  const withNpcs = (event) => ({
    ...event,
    hostNpc: event.host ? npcs.byId(event.host) : null,
    allyNpcs: event.allies.split(',').map(Number).filter(Boolean).map(npcs.byId).filter(Boolean),
  });
  /** Sức nhóm được NPC tăng thêm bấy nhiêu lần. NPC không tính vào độ khó và không chia thưởng. */
  const support = (event) => 1 + event.allyNpcs.length * NPC.allies.bonus;

  const membersOf = (id) =>
    sql('SELECT user_id FROM event_members WHERE event_id = ? ORDER BY rowid')
      .all(id)
      .map(({ user_id: userId }) => userId);

  /** Phạt một người, trừ người mới và người có Hộ Thân Phù. Không mất gì thì không tốn phù. */
  function punish(row, amount, now) {
    if (isSafe(row) || !lossOf(row, amount, now)) return { userId: row.user_id, lost: 0 };
    if (shielded(row)) return { userId: row.user_id, lost: 0, blocked: true };
    return { userId: row.user_id, lost: takeQi(row, amount, now) };
  }

  /** Linh khí một người thực nhận từ sự kiện nhóm: theo tốc độ tu luyện, cảnh giới càng cao càng nhiều. */
  const eventQi = (row, qi, now) => Math.round(qi * gainRate(row, now) * config.world.realmQi ** row.realm);

  /** Phần của từng người trong quỹ `amount`, theo chiến lực. Quỹ tăng theo số người. */
  const portions = (amount, people, rate, now) =>
    split(Math.round(amount * rate * crowdRate(people.length)), people.map((row) => powerWeight(row, now)));

  /** Chia linh thạch và linh khí cho cả nhóm theo chiến lực. */
  function sharePrize(event, people, rate, reason, now) {
    const points = portions(event.points, people, rate, now);
    const qi = portions(event.qi, people, rate, now);
    return people.map((row, index) => {
      addPoints(event.guild_id, row.user_id, points[index], reason);
      const gained = grant(row, eventQi(row, qi[index], now));
      return { userId: row.user_id, points: points[index], qi: gained.amount, grant: gained, items: [] };
    });
  }

  /** Người thân với NPC giảng đạo thì dễ ngộ hơn. */
  function hostBonus(event, row) {
    if (!event.host) return 0;
    const { points, partner } = npcs.bondOf({ id: event.host }, row.user_id);
    return NPC.lectureBonus * (partner ? BOND.levels.length : bondLevel(points));
  }

  /** Từng người tự thử: qua thì nhận thưởng từ `reward`, không qua thì vào `fails` và có thể mất linh khí. */
  function attempt(event, people, now, reward) {
    const { lostShare = 0, lostQi = event.qi * lostShare } = config[event.kind];
    const shares = [];
    const fails = [];
    for (const row of people) {
      if (random() < trialChance(row, event.kind) + hostBonus(event, row)) shares.push({ userId: row.user_id, points: 0, qi: 0, items: [], ...reward(row) });
      else {
        addMind(row, config.mind.trial);
        fails.push({ userId: row.user_id, lost: lostQi && !isSafe(row) ? takeQi(row, eventQi(row, lostQi, now), now) : 0 });
      }
    }
    return { shares, fails };
  }
  /** Linh thạch của một người qua thử thách, cảnh giới cao được nhiều hơn. */
  function reward(event, row, reason) {
    const points = Math.round(event.points * (1 + row.realm * config.find.realmBonus));
    addPoints(event.guild_id, row.user_id, points, reason);
    return points;
  }

  const finish = {
    cave: (event, people, now) =>
      attempt(event, people, now, (row) => {
        const items = [receive(row, rollTreasure(), now)];
        if (random() < config.cave.lootChance) items.push(receive(row, rollItem(), now));
        return { points: reward(event, row, 'Động phủ'), items };
      }),

    legacy: (event, people, now) => attempt(event, people, now, (row) => ({ offer: offerLegacy(row, now) })),

    body: (event, people, now) => attempt(event, people, now, (row) => ({ offer: offerBody(row, now) })),

    trial: (event, people, now) =>
      attempt(event, people, now, (row) => {
        const gained = grant(row, eventQi(row, event.qi, now));
        const { lootChance, loot } = config.trial;
        const items = random() < lootChance ? [receive(row, pick(Object.entries(loot)), now, config.legacy.grades)] : [];
        return { points: reward(event, row, 'Thí luyện'), qi: gained.amount, grant: gained, items };
      }),

    mentor: (event, people, now) =>
      attempt(event, people, now, (row) => {
        const gained = grant(row, eventQi(row, event.qi, now));
        return { qi: gained.amount, grant: gained };
      }),

    drop(event, people, now) {
      const weights = people.map(luckWeight);
      if (event.item) {
        const winner = pick(people.map((row, index) => [row, weights[index]]));
        const items = [receive(winner, event.item, now)];
        return { shares: [{ userId: winner.user_id, points: 0, qi: 0, grant: items[0].grant, items }] };
      }
      const parts = split(event.points, weights);
      return {
        shares: people.map((row, index) => {
          addPoints(event.guild_id, row.user_id, parts[index], 'Cơ duyên');
          return { userId: row.user_id, points: parts[index], qi: 0, items: [] };
        }),
      };
    },

    secretRealm(event, people, now) {
      const { low, high, lootChance, bookChance } = config.secretRealm;
      const strength = totalPower(people, now) * support(event) * (0.8 + random() * 0.4);
      const ratio = strength / difficulty(event.kind, people, now);
      const rate = ratio < low ? 0.5 : ratio < high ? 1 : 1.5;
      const shares = sharePrize(event, people, rate, 'Bí cảnh', now);
      for (const row of people) addRenown(row, config.renown.secretRealm);
      for (const [index, row] of people.entries()) {
        if (random() < lootChance) {
          const item = random() < bookChance ? pick([['bi_tich', 1], ['ngoc_gian', 1]]) : rollItem();
          shares[index].items.push(receive(row, item, now, config.technique.secretRealm));
        }
        if (random() < config.root.secretRealmChance) shares[index].items.push(receive(row, rollExotic(), now));
        shares[index].offer = tryFortune(row, config.fortune.secretRealm, now);
      }
      return { rate, shares };
    },

    raid(event, people, now) {
      const strength = totalPower(people, now) * support(event) * (0.8 + random() * 0.4);
      const win = strength >= difficulty(event.kind, people, now);
      if (!win) {
        for (const row of people) addMind(row, config.mind.trial);
        const qi = portions(event.qi, people, config.raid.lostShare, now);
        return { win, victims: people.map((row, index) => punish(row, eventQi(row, qi[index], now), now)) };
      }
      for (const row of people) addRenown(row, config.renown.raid);
      const shares = sharePrize(event, people, 1, 'Đẩy lùi yêu thú', now);
      const cores = Math.ceil(people.length / config.raid.peoplePerCore);
      const weights = people.map((row, index) => [index, powerWeight(row, now)]);
      for (let i = 0; i < cores; i += 1) {
        const index = pick(weights);
        shares[index].items.push(receive(people[index], coreKey(people[index].realm), now));
      }
      return { win, shares };
    },
  };

  return {
    /** Ghi danh người vừa hoạt động vào các sự kiện đang mở. Gọi bên trong transaction. */
    enroll(row, now) {
      sql('INSERT OR IGNORE INTO event_members (event_id, user_id) SELECT id, ? FROM world_events WHERE guild_id = ? AND expires_at > ?')
        .run(row.user_id, row.guild_id, now);
    },

    /** Mở sự kiện nhóm nếu đã đến giờ, hoặc null. Lần đầu chỉ hẹn giờ. */
    rollEvent(guildId, channelId, now) {
      const next = Number(getOption(guildId, 'next_drop') ?? 0);
      if (next > now) return null;
      return transaction(() => {
        setOption(guildId, 'next_drop', now + between(config.world.minWaitMs, config.world.maxWaitMs));
        if (!next) return null;
        const kind = pick(EVENT_KINDS.map((key) => [key, config[key].weight]));
        if (kind !== 'drop') return create(guildId, channelId, { kind }, now);
        const item = random() < config.drop.itemChance ? rollItem() : null;
        const { minPoints, maxPoints } = config.drop;
        return create(guildId, channelId, { points: item ? 0 : between(minPoints, maxPoints), item }, now);
      });
    },

    /** Mở sự kiện ngay, không đụng tới lịch tự động. */
    addEvent: (guildId, channelId, event, now) => transaction(() => create(guildId, channelId, event, now)),

    setEventMessage(id, channelId, messageId) {
      sql('UPDATE world_events SET channel_id = ?, message_id = ? WHERE id = ?').run(channelId, messageId, id);
    },

    deleteEvent(id) {
      sql('DELETE FROM event_members WHERE event_id = ?').run(id);
      sql('DELETE FROM world_events WHERE id = ?').run(id);
    },

    /** Danh sách riêng của máy chủ, không trả danh tính người tham gia. */
    openSecretRealms(guildId, userId, now) {
      const rows = sql(`
        SELECT e.*, COUNT(m.user_id) AS participants, MAX(m.user_id = ?) AS joined
        FROM world_events e LEFT JOIN event_members m ON m.event_id = e.id
        WHERE e.guild_id = ? AND e.kind = 'secretRealm' AND e.expires_at > ?
        GROUP BY e.id ORDER BY e.expires_at, e.id
      `).all(userId, guildId, now);
      return rows.map((row) => ({
        id: row.id, expiresAt: row.expires_at, participants: row.participants, joined: Boolean(row.joined),
        allies: withNpcs(row).allyNpcs.map((npc) => npc.name),
        points: Math.round(row.points * crowdRate(row.participants)),
        qi: Math.round(row.qi * crowdRate(row.participants)),
        messageUrl: row.message_id ? `https://discord.com/channels/${guildId}/${row.channel_id}/${row.message_id}` : null,
      }));
    },

    /** Tham gia: { status: 'gone' | 'joined' (đã vào từ trước) | 'ok', event, members }. */
    joinEvent(id, guildId, userId, now, expectedKind = null) {
      return transaction(() => {
        const event = sql('SELECT * FROM world_events WHERE id = ? AND guild_id = ? AND expires_at > ?').get(
          id,
          guildId,
          now,
        );
        if (!event || (expectedKind && event.kind !== expectedKind)) return { status: 'gone' };
        ensure(guildId, userId);
        read(guildId, userId);
        const status = enter(id, userId) ? 'ok' : 'joined';
        const members = membersOf(id);
        // Độ khó chốt theo nhóm cuối cùng, số này để hiển thị.
        const power = event.power ? difficulty(event.kind, members.map((member) => read(guildId, member)), now) : 0;
        return { status, event: withNpcs({ ...event, power, expiresAt: event.expires_at }), members };
      });
    },

    /**
     * Chốt các sự kiện hết giờ, mỗi sự kiện đúng một lần. Mỗi kết quả là
     * { event, empty, rate?, win?, shares?: [{ userId, points, qi, grant?, items, offer? }],
     *   victims?: [{ userId, lost, blocked? }], fails?: [{ userId, lost }] }.
     */
    settleEvents(now) {
      const due = sql('SELECT id FROM world_events WHERE expires_at <= ?').all(now);
      return due.map(({ id }) =>
        transaction(() => {
          const event = withNpcs(sql('DELETE FROM world_events WHERE id = ? RETURNING *').get(id));
          const people = membersOf(id).map((userId) => read(event.guild_id, userId));
          sql('DELETE FROM event_members WHERE event_id = ?').run(id);
          if (!people.length) return { event, empty: true };
          const result = finish[event.kind](event, people, now);
          npcs.shared(idsOf(event), people);
          const successful = result.shares?.length && (event.kind !== 'secretRealm' || result.rate >= 1);
          const worldStat = successful ? tools.serverStatReward(event.guild_id, config.world.statRewards[event.kind], now) : null;
          return { event, empty: false, ...result, ...(worldStat ? { worldStat } : {}) };
        }),
      );
    },
  };
}
