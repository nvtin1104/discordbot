import { fighter, powerOf } from './combat.js';
import { config } from './config.js';
import { split } from './share.js';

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
};
/** Loại sự kiện nhóm. Khóa cũng là tên mục trong config. */
export const EVENT_KINDS = ['drop', 'secretRealm', 'raid'];

/** Sự kiện nhóm của store: cơ duyên, bí cảnh và yêu thú tập kích. Nhận các hàm chung từ cultivationStore.js. */
export function createEvents(tools) {
  const { db, sql, transaction, ensure, addPoints, getOption, setOption, random, between, pick, rollItem } = tools;
  const { read, update, grant, gainRate, receive, activePeople, isSafe, loseQi, shielded, tryFortune, rollExotic, luckWeight, addItem } = tools;

  db.exec(SCHEMA);
  const existing = sql("SELECT name FROM pragma_table_info('world_events')").all().map(({ name }) => name);
  for (const [name, type] of Object.entries(ADDED_COLUMNS)) {
    if (!existing.includes(name)) db.exec(`ALTER TABLE world_events ADD COLUMN ${name} ${type}`);
  }

  const powerFor = (row, now) => powerOf(fighter(row, now));
  /** Căn bậc hai để người cảnh giới cao không lấy gần hết phần của người mới. */
  const powerWeight = (row, now) => Math.sqrt(powerFor(row, now));
  const average = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

  /** Tạo một sự kiện. Cơ duyên cần `points` hoặc `item`, hai loại kia tự tính theo những người đang hoạt động. */
  function create(guildId, channelId, { kind = 'drop', points = 0, item = null }, now) {
    const settings = config[kind];
    const event = { id: crypto.randomUUID(), kind, points, item, qi: 0, power: 0, expiresAt: now + settings.openMs };
    if (kind !== 'drop') {
      const people = activePeople(guildId, now, config.world.activeMs);
      const realm = people.length ? average(people.map((row) => row.realm)) : 0;
      const { hp, attack, defense } = config.combat;
      const power = people.length
        ? average(people.map((row) => powerFor(row, now)))
        : powerOf({ hp, attack, defense });
      const bonus = 1 + realm * config.find.realmBonus;
      event.item = null;
      event.points = Math.round(between(settings.minPoints, settings.maxPoints) * bonus);
      event.qi = between(settings.minQi, settings.maxQi);
      event.power = Math.round(power * (people.length > 1 ? settings.power : settings.soloPower));
    }
    sql(
      'INSERT INTO world_events (id, guild_id, channel_id, points, item, expires_at, kind, qi, power) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(event.id, guildId, channelId, event.points, event.item, event.expiresAt, kind, event.qi, event.power);
    return event;
  }

  const membersOf = (id) =>
    sql('SELECT user_id FROM event_members WHERE event_id = ? ORDER BY rowid')
      .all(id)
      .map(({ user_id: userId }) => userId);

  /** Phạt một người, trừ người mới và người có Hộ Thân Phù. */
  function punish(row, share, now) {
    if (isSafe(row)) return { userId: row.user_id, lost: 0 };
    if (shielded(row)) return { userId: row.user_id, lost: 0, blocked: true };
    return { userId: row.user_id, lost: loseQi(row, share, now) };
  }

  /** Chia linh thạch và linh khí cho cả nhóm theo chiến lực. */
  function sharePrize(event, people, rate, reason, now) {
    const weights = people.map((row) => powerWeight(row, now));
    const points = split(Math.round(event.points * rate), weights);
    const qi = split(Math.round(event.qi * rate), weights);
    return people.map((row, index) => {
      addPoints(event.guild_id, row.user_id, points[index], reason);
      const gained = grant(row, Math.round(qi[index] * gainRate(row, now)));
      return { userId: row.user_id, points: points[index], qi: gained.amount, grant: gained, items: [] };
    });
  }

  const finish = {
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
      const strength = people.reduce((sum, row) => sum + powerFor(row, now), 0) * (0.8 + random() * 0.4);
      const ratio = strength / event.power;
      const rate = ratio < low ? 0.5 : ratio < high ? 1 : 1.5;
      const shares = sharePrize(event, people, rate, 'Bí cảnh', now);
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
      const strength = people.reduce((sum, row) => sum + powerFor(row, now), 0) * (0.8 + random() * 0.4);
      const win = strength >= event.power;
      if (!win) return { win, victims: people.map((row) => punish(row, config.raid.lostShare, now)) };
      const shares = sharePrize(event, people, 1, 'Đẩy lùi yêu thú', now);
      const cores = Math.ceil(people.length / config.raid.peoplePerCore);
      const weights = people.map((row, index) => [index, powerWeight(row, now)]);
      for (let i = 0; i < cores; i += 1) {
        const index = pick(weights);
        addItem(event.guild_id, people[index].user_id, 'yeu_dan', 1);
        shares[index].items.push({ item: 'yeu_dan', used: false });
      }
      for (const row of people) update(row, { quest_kills: row.quest_kills + 1 });
      return { win, shares };
    },
  };

  return {
    /** Mở sự kiện nhóm nếu đã đến giờ, hoặc null. Lần đầu chỉ hẹn giờ. */
    rollEvent(guildId, channelId, now) {
      const next = Number(getOption(guildId, 'next_drop') ?? 0);
      if (next > now) return null;
      return transaction(() => {
        setOption(guildId, 'next_drop', now + between(config.world.minWaitMs, config.world.maxWaitMs));
        if (!next) return null;
        const kind = pick(EVENT_KINDS.map((key) => [key, config[key].weight]));
        if (kind !== 'drop') return create(guildId, channelId, { kind }, now);
        const item = random() < config.find.itemChance ? rollItem() : null;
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

    /** Tham gia: { status: 'gone' | 'joined' (đã vào từ trước) | 'ok', event, members }. */
    joinEvent(id, guildId, userId, now) {
      return transaction(() => {
        const event = sql('SELECT * FROM world_events WHERE id = ? AND guild_id = ? AND expires_at > ?').get(
          id,
          guildId,
          now,
        );
        if (!event) return { status: 'gone' };
        ensure(guildId, userId);
        read(guildId, userId);
        const { changes } = sql('INSERT OR IGNORE INTO event_members (event_id, user_id) VALUES (?, ?)').run(id, userId);
        return {
          status: changes ? 'ok' : 'joined',
          event: { ...event, expiresAt: event.expires_at },
          members: membersOf(id),
        };
      });
    },

    /**
     * Chốt các sự kiện hết giờ, mỗi sự kiện đúng một lần. Mỗi kết quả là
     * { event, empty, rate?, win?, shares?: [{ userId, points, qi, grant?, items, offer? }], victims?: [{ userId, lost, blocked? }] }.
     */
    settleEvents(now) {
      const due = sql('SELECT id FROM world_events WHERE expires_at <= ?').all(now);
      return due.map(({ id }) =>
        transaction(() => {
          const event = sql('DELETE FROM world_events WHERE id = ? RETURNING *').get(id);
          const people = membersOf(id).map((userId) => read(event.guild_id, userId));
          sql('DELETE FROM event_members WHERE event_id = ?').run(id);
          if (people.length) return { event, empty: false, ...finish[event.kind](event, people, now) };
          const victims =
            event.kind === 'raid'
              ? activePeople(event.guild_id, now, config.world.activeMs).map((row) =>
                  punish(row, config.raid.ignoredShare, now),
                )
              : [];
          return { event, empty: true, victims };
        }),
      );
    },
  };
}
