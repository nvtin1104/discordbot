import { config } from './config.js';
import { BLUEPRINTS, COMMON_BLUEPRINTS, forgeChance, forgeGrades, forgeLevel, forgeMastery, isUnique, planOf } from './forge.js';
import { craftMs } from './furnaceStore.js';
import { SLOTS, sizeOf } from './gear.js';
import { tired, willOf } from './journeyStore.js';
import { WEAPONS } from './weapons.js';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS blueprints (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    blueprint TEXT NOT NULL,
    exp INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id, blueprint)
  );
`;

/** Khí phổ và luyện khí. Nhận các hàm chung từ cultivationStore.js. */
export function createForge({ db, sql, transaction, ensure, random, pick, read, update, bagOf, takeItem, gear, furnace }) {
  db.exec(SCHEMA);

  /** Khí phổ đã biết: Map khóa -> số lần luyện, theo thứ tự danh mục. */
  function knownBy(row) {
    const rows = new Map(config.forge.start.map((key) => [key, 0]));
    for (const { blueprint, exp } of sql('SELECT blueprint, exp FROM blueprints WHERE guild_id = ? AND user_id = ?').all(row.guild_id, row.user_id)) {
      rows.set(blueprint, exp);
    }
    return new Map(BLUEPRINTS.filter((key) => rows.has(key)).map((key) => [key, rows.get(key)]));
  }
  const practise = (row, blueprint, exp) =>
    sql(
      'INSERT INTO blueprints (guild_id, user_id, blueprint, exp) VALUES (?, ?, ?, ?) ON CONFLICT (guild_id, user_id, blueprint) DO UPDATE SET exp = exp + excluded.exp',
    ).run(row.guild_id, row.user_id, blueprint, exp);

  /** Học một khí phổ, đã biết thì tăng thông thạo: { formula, known }, cùng dạng với đan phương. */
  function learn(row, blueprint) {
    const known = knownBy(row).has(blueprint);
    practise(row, blueprint, known ? config.forge.readExp : 0);
    return { formula: blueprint, known };
  }

  /** Bốc một khí phổ, ưu tiên quyển chưa biết. Có `row` thì chỉ ra bản vẽ độc bản gần cảnh giới của người đó, `unique` thì chắc chắn là độc bản. */
  function rollBlueprint(row = null, unique = false) {
    const { uniqueChance, uniqueReach } = config.forge;
    const near = BLUEPRINTS.filter((key) => isUnique(key) && (!row || WEAPONS[key].realm <= row.realm + uniqueReach));
    const all = near.length && (unique || (row && random() < uniqueChance)) ? near : COMMON_BLUEPRINTS;
    const known = row ? knownBy(row) : new Map();
    const fresh = all.filter((key) => !known.has(key));
    const pool = fresh.length ? fresh : all;
    return pool[Math.floor(random() * pool.length)];
  }

  /** Vì sao chưa luyện được: 'level' | 'items' | 'will' | 'full', hoặc null nếu luyện được. */
  function blocked(row, { level, items, will, piece }, now) {
    if (forgeLevel(row.forge_exp) < level) return 'level';
    const stock = new Map(bagOf(row.guild_id, row.user_id).map(({ item, count }) => [item, count]));
    const needs = Object.entries(items);
    if (needs.some(([item, need]) => (stock.get(item) ?? 0) < need)) return 'items';
    if (willOf(row, now).now < will) return 'will';
    const freed = needs.reduce((sum, [item, need]) => sum + sizeOf(item) * need, 0);
    return gear.freeSpace(row) + freed < SLOTS[piece.slot].size ? 'full' : null;
  }

  /** Mở lò: { target, plan, piece (null nếu hỏng), exp, before, level, mastery }. */
  function finish(row, target) {
    const plan = planOf(target);
    const used = knownBy(row).get(plan.blueprint) ?? 0;
    const before = { level: forgeLevel(row.forge_exp), mastery: forgeMastery(used) };
    const success = random() < forgeChance(plan, before.level, before.mastery);
    const exp = success ? plan.exp : config.forge.failExp;
    let piece = null;
    if (success) {
      const { slot, grade, model } = plan.piece;
      const made = model ? gear.mint(model, Number(pick(forgeGrades(plan, before.level, before.mastery)))) : { slot, grade };
      piece = gear.gain(row, made, true);
    }
    practise(row, plan.blueprint, 1);
    update(row, { forge_exp: row.forge_exp + exp });
    return { target, plan, piece, exp, before, level: forgeLevel(row.forge_exp), mastery: forgeMastery(used + 1) };
  }
  furnace.finishers.khi = finish;

  return {
    learn,
    rollBlueprint,
    /** Nhận một khí phổ ngẫu nhiên và tự học. */
    readBlueprint: (row) => learn(row, rollBlueprint(row)),

    methods: {
      /** Luyện khí sư và các khí phổ đã biết: { row, known: Map khóa -> số lần luyện }. */
      blueprints: (guildId, userId) =>
        transaction(() => {
          const row = read(guildId, userId);
          return { row, known: knownBy(row) };
        }),

      /**
       * Khai lò luyện một món (xem planOf): { status: 'none' (không có món này hoặc chưa biết khí phổ) | 'busy' (lò đang cháy) |
       * 'level' | 'items' | 'will' | 'full' | 'ok', endsAt }. Kết quả ở `finishCrafts`, xem `finish`.
       */
      forge(guildId, userId, target, now, channelId) {
        const plan = planOf(target);
        if (!plan) return { status: 'none' };
        return transaction(() => {
          ensure(guildId, userId);
          const row = read(guildId, userId);
          const known = knownBy(row);
          if (!known.has(plan.blueprint)) return { status: 'none' };
          const status = furnace.burning(row) ? 'busy' : blocked(row, plan, now);
          if (status) return { status };
          for (const [item, need] of Object.entries(plan.items)) takeItem(guildId, userId, item, need);
          update(row, tired(row, plan.will, now));
          const ms = craftMs(config.forge, plan.minutes, 1, forgeLevel(row.forge_exp) - plan.level, forgeMastery(known.get(plan.blueprint)));
          const { ends_at: endsAt } = furnace.light(row, { kind: 'khi', recipe: target, count: 1, ms, now, channelId });
          return { status: 'ok', endsAt };
        });
      },
    },
  };
}
