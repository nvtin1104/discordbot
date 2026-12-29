import { fight, fighter, monster } from './combat.js';
import { config } from './config.js';
import { LURES, SLOTS } from './gear.js';
import { luckOf } from './physiques.js';

// Yêu thú đang chặn đường, chờ người chơi chọn đánh hay chạy.
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS encounters (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    name TEXT NOT NULL,
    PRIMARY KEY (guild_id, user_id)
  );
`;
const ARMOR = ['ao', 'mu', 'giay'];

/** Nghị lực hiện có và thời điểm hồi thêm: { now, max, fullAt, readyAt } (`readyAt` là lúc đủ một lần đi). */
export function willOf(row, now) {
  const { will: max, cost, regenMs } = config.journey;
  const back = Math.max(0, Math.floor((now - row.will_at) / regenMs));
  const used = Math.max(0, row.will_used - back);
  const at = used ? row.will_at + back * regenMs : now;
  return { now: max - used, used, at, max, fullAt: at + used * regenMs, readyAt: at + Math.max(0, used + cost - max) * regenMs };
}

/** Tỉ lệ chạy thoát: tốc đánh (giày, công pháp) và khí vận giúp chạy dễ hơn. */
export const fleeChance = (row, kind, now) => {
  const { kinds, luckFlee, maxFlee } = config.journey;
  return Math.min(kinds[kind].flee + (fighter(row, now).haste - 100) / 100 + luckOf(row) * luckFlee, maxFlee);
};

/** Lịch luyện: chu du tốn nghị lực, gặp yêu thú thì đánh hoặc chạy. Nhận các hàm chung từ cultivationStore.js. */
export function createJourney(tools) {
  const { db, sql, transaction, ensure, addPoints, random, between, pick, read, update } = tools;
  const { grant, gainRate, receive, rollItem, rollTreasure, rollExotic, shielded, gear, battler, spendPills } = tools;
  db.exec(SCHEMA);
  const owner = (row) => [row.guild_id, row.user_id];
  const encounterOf = (row) => sql('SELECT kind, name FROM encounters WHERE guild_id = ? AND user_id = ?').get(...owner(row)) ?? null;
  const clear = (row) => sql('DELETE FROM encounters WHERE guild_id = ? AND user_id = ?').run(...owner(row));

  /** Trừ nghị lực, không xuống dưới 0. */
  function tire(row, amount, now) {
    const { used, at, max } = willOf(row, now);
    update(row, { will_used: Math.min(max, used + amount), will_at: at });
  }
  const findGear = (row, grades) =>
    gear.gain(row, pick(Object.keys(SLOTS).map((slot) => [slot, 1])), pick(grades.map((weight, grade) => [grade, weight])));

  /** Đánh một trận. `surprised`: yêu thú ra đòn trước. `ambush`: bị tập kích, yêu thú còn mạnh hơn. */
  function battle(row, kind, name, now, { surprised = false, ambush = false } = {}) {
    const { kinds, ambushAttack, lostWill, gearWear, gearWearLost } = config.journey;
    const prize = kinds[kind];
    const me = { ...battler(row, now), delay: surprised || ambush ? 1 : 0 };
    const enemy = monster(row, kind, random, name);
    if (ambush) enemy.attack = Math.round(enemy.attack * ambushAttack);
    const { win, left, rounds, used } = fight(me, enemy, random);
    spendPills(row, used[0]);
    const result = { kind, me, enemy, left, rounds, win, used: used[0] };
    if (!win) {
      if (random() < prize.death) {
        if (!shielded(row)) return { ...result, dead: gear.loseAll(row) };
        result.saved = true;
      }
      tire(row, lostWill, now);
      result.broken = [...gear.wear(row, ARMOR, gearWearLost), ...gear.wear(row, ['nhan', 'tui'], 1)];
      return result;
    }
    result.broken = gear.wear(row, ARMOR, gearWear);
    const points = Math.round(between(prize.minPoints, prize.maxPoints) * (1 + row.realm * config.find.realmBonus));
    addPoints(...owner(row), points, `Hạ ${enemy.name}`);
    update(row, { quest_kills: row.quest_kills + prize.kills });
    const loot = [];
    if (random() < prize.chance) for (let i = 0; i < prize.cores; i += 1) loot.push(receive(row, 'yeu_dan', now));
    if (kind === 'boss' && random() < config.journey.bossBook) loot.push(receive(row, 'ngoc_gian', now));
    if (kind === 'boss' && random() < config.root.bossChance) loot.push(receive(row, rollExotic(), now));
    const treasure = config.journey.treasureChance[kind];
    if (treasure && random() < treasure) loot.push(receive(row, rollTreasure(), now));
    const found = random() < prize.gear ? findGear(row, prize.grades) : null;
    return { ...result, points, kills: prize.kills, loot, gear: found, grant: grant(row, Math.round(prize.qi * gainRate(row, now))) };
  }

  const events = {
    calm: (row, now) => ({ grant: grant(row, Math.round(config.journey.calmQi * gainRate(row, now))) }),
    stones(row) {
      const { minPoints, maxPoints } = config.journey;
      const points = Math.round(between(minPoints, maxPoints) * (1 + row.realm * config.find.realmBonus));
      addPoints(...owner(row), points, 'Lịch luyện');
      return { points };
    },
    item(row, now) {
      const item = pick(Object.entries(config.journey.items));
      const loot = receive(row, { khac: rollItem, bao: rollTreasure }[item]?.() ?? item, now);
      return { loot: [loot], grant: loot.grant };
    },
    gear: (row) => ({ gear: findGear(row, config.journey.grades) }),
    beast: (row, now, kind = pick(Object.entries(config.journey.beasts))) => {
      const { name } = monster(row, kind, random);
      sql('INSERT INTO encounters (guild_id, user_id, kind, name) VALUES (?, ?, ?, ?)').run(...owner(row), kind, name);
      return { encounter: { kind, name } };
    },
    ambush: (row, now) => battle(row, pick(Object.entries(config.journey.ambushers)), undefined, now, { ambush: true }),
  };

  return {
    methods: {
      /** { row, will, encounter }. `encounter` là yêu thú đang chặn đường hoặc null. */
      journey: (guildId, userId, now) =>
        transaction(() => {
          const row = read(guildId, userId);
          return { row, will: willOf(row, now), encounter: encounterOf(row) };
        }),

      /**
       * Đi một chuyến. `lure`: đốt 1 đan dụ yêu đang lắp để chắc chắn gặp yêu thú loại đó.
       * { status: 'blocked' (còn yêu thú chặn đường) | 'tired' | 'lure' (ô đan trống) | 'ok', event, ... }.
       */
      roam(guildId, userId, now, lure = false) {
        return transaction(() => {
          ensure(guildId, userId);
          const row = read(guildId, userId);
          if (encounterOf(row)) return { status: 'blocked' };
          if (lure && !row.lure_count) return { status: 'lure' };
          if (willOf(row, now).now < config.journey.cost) return { status: 'tired' };
          tire(row, config.journey.cost, now);
          if (lure) {
            const item = LURES[row.lure];
            const left = row.lure_count - 1;
            update(row, { lure_count: left, lure: left ? row.lure : 0 });
            const kind = Object.keys(config.journey.kinds).find((key) => config.journey.kinds[key].lure === item);
            return { status: 'ok', event: 'beast', lured: item, ...events.beast(row, now, kind) };
          }
          const event = pick(Object.entries(config.journey.outcomes));
          return { status: 'ok', event, ...events[event](row, now) };
        });
      },

      /** Đánh hoặc chạy khỏi yêu thú đang chặn đường: { status: 'none' | 'fled' | 'ok', caught?, ... }. */
      face(guildId, userId, action, now) {
        return transaction(() => {
          ensure(guildId, userId);
          const row = read(guildId, userId);
          const encounter = encounterOf(row);
          if (!encounter) return { status: 'none' };
          clear(row);
          const fleeing = action === 'flee';
          if (fleeing && random() < fleeChance(row, encounter.kind, now)) return { status: 'fled', ...encounter };
          return { status: 'ok', caught: fleeing, ...battle(row, encounter.kind, encounter.name, now, { surprised: fleeing }) };
        });
      },
    },
  };
}
