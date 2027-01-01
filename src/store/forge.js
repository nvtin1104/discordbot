import { enlightened } from '../rules/insight.js';
import { professionExpDelta } from '../rules/alchemy.js';
import { config } from '../config.js';
import { attributeBonus } from '../rules/attributes.js';
import {
  BLUEPRINTS, COMMON_BLUEPRINTS, NO_BOOST, RICH, armorTarget, forgeBoost, forgeChance, forgeGrades, forgeLevel, forgeMastery, gatherOres, isUnique,
  pickedAids, planOf, blueprintWorldLevel,
} from '../rules/forge.js';
import { SLOTS, sizeOf } from '../rules/gear.js';
import { FLYING_SWORDS } from '../rules/flying-swords.js';
import { ITEMS, oreKey, oreWeights } from '../rules/items.js';
import { tired, willOf } from '../rules/journey.js';
import { craftMs } from '../rules/furnace.js';
import { WEAPONS } from '../rules/weapons.js';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS blueprints (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    blueprint TEXT NOT NULL,
    exp INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id, blueprint)
  );
`;

/** Khí phổ và luyện khí. Nhận các hàm chung từ cultivation/index.js. */
export function createForge({ db, sql, transaction, ensure, random, pick, read, update, bagOf, addItem, takeItem, gear, furnace, getWorld }) {
  db.exec(SCHEMA);

  /** Khí phổ đã biết: Map khóa -> số lần luyện, theo thứ tự danh mục. */
  function knownBy(row) {
    const rows = new Map(config.forge.start.map((key) => [key, 0]));
    const { level } = getWorld(row.guild_id);
    for (const key of COMMON_BLUEPRINTS) {
      const required = blueprintWorldLevel(key);
      if (required && required <= level) rows.set(key, 0);
    }
    for (const { blueprint, exp } of sql('SELECT blueprint, exp FROM blueprints WHERE guild_id = ? AND user_id = ?').all(row.guild_id, row.user_id)) {
      rows.set(blueprint, exp);
    }
    return new Map(BLUEPRINTS.filter((key) => rows.has(key) && blueprintWorldLevel(key) <= level).map((key) => [key, rows.get(key)]));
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
    const realmOf = (key) => WEAPONS[key]?.realm ?? FLYING_SWORDS[key]?.realm ?? 0;
    const near = BLUEPRINTS.filter((key) => isUnique(key) && !FLYING_SWORDS[key]?.event && (!row || realmOf(key) <= row.realm + uniqueReach));
    const all = near.length && (unique || (row && random() < uniqueChance)) ? near : COMMON_BLUEPRINTS.filter((key) => !blueprintWorldLevel(key));
    const known = row ? knownBy(row) : new Map();
    const fresh = all.filter((key) => !known.has(key));
    const pool = fresh.length ? fresh : all;
    return pool[Math.floor(random() * pool.length)];
  }

  const stockOf = (row) => Object.fromEntries(bagOf(row.guild_id, row.user_id).map(({ item, count }) => [item, count]));

  /** Vì sao chưa luyện được: 'level' | 'items' | 'aid' | 'will' | 'full', hoặc null nếu luyện được. */
  function blocked(row, { level, will, piece, goods }, stock, { used, lack }, aids, now) {
    if (forgeLevel(row.forge_exp) < level) return 'level';
    if (lack) return 'items';
    if (aids.some((aid) => (stock[aid] ?? 0) <= (used[aid] ?? 0))) return 'aid';
    if (willOf(row, now).now < will) return 'will';
    const freed = [...Object.entries(used), ...aids.map((aid) => [aid, 1])].reduce((sum, [item, count]) => sum + sizeOf(item) * count, 0);
    return gear.freeSpace(row) + freed < (piece ? SLOTS[piece.slot].size : sizeOf(goods.item) * goods.count) ? 'full' : null;
  }

  /** Khoáng tốt làm đồ ra lò có sẵn cấp nâng, đồ dùng thì ra thêm món. Phần lẻ là tỉ lệ được thêm một. */
  const surplus = (fine) => (fine > 0 ? Math.floor(fine + random()) : 0);
  /** Món vừa luyện thành: { piece } hoặc { goods }. */
  function produce(row, plan, level, mastery, boost) {
    if (plan.goods) {
      const goods = { item: plan.goods.item, count: plan.goods.count + surplus(boost.fine / 2) };
      addItem(row.guild_id, row.user_id, goods.item, goods.count);
      return { piece: null, goods };
    }
    const { slot, grade, model } = plan.piece;
    const made = model ? gear.mint(model, Number(pick(forgeGrades(plan, level, mastery, boost))), boost.spirit) : { slot, grade };
    return { piece: gear.gain(row, { ...made, level: surplus(boost.fine) }, true), goods: null };
  }
  /** Trả lại một phần nguyên liệu khi hỏng: { khóa: số lượng }. */
  function refund(row, used, rate) {
    const back = Object.fromEntries(Object.entries(used).map(([item, count]) => [item, Math.round(count * rate)]).filter(([, count]) => count));
    for (const [item, count] of Object.entries(back)) addItem(row.guild_id, row.user_id, item, count);
    return back;
  }

  /** Mở lò: { target, plan, success, piece, goods, back (nguyên liệu giữ lại khi hỏng), exp, before, level, mastery }. */
  function finish(row, target, _count, now = 0, extra) {
    const { used: spent, boost } = extra ?? { used: {}, boost: NO_BOOST };
    const plan = planOf(target);
    const used = knownBy(row).get(plan.blueprint) ?? 0;
    const before = { level: forgeLevel(row.forge_exp), mastery: forgeMastery(used) };
    const success = random() < forgeChance(plan, before.level, before.mastery, boost, attributeBonus(row, 'craftChance'));
    const debuffed = row.debuff_combat > now;
    const rawExp = professionExpDelta({
      base: plan.exp,
      levelDiff: plan.level - before.level,
      success,
      failExp: config.forge.failExp,
      debuffed,
    });
    const exp = rawExp > 0 ? enlightened(row, rawExp, random) : rawExp;
    const made = success ? produce(row, plan, before.level, before.mastery, boost) : { piece: null, goods: null };
    const back = success ? {} : refund(row, spent, boost.refund);
    practise(row, plan.blueprint, 1);
    const nextExp = Math.max(0, row.forge_exp + exp);
    update(row, { forge_exp: nextExp, tam_tinh: row.tam_tinh + (success ? 0 : config.mind.craft) });
    return { target, plan, success, ...made, back, exp, before, level: forgeLevel(nextExp), mastery: forgeMastery(used + 1) };
  }
  furnace.finishers.khi = finish;

  /** Phân giải một món đã bỏ khỏi túi: { khóa: số lượng }. Thu lại một phần Huyền Thiết và khoáng thạch, không thu lại thiên tài địa bảo. */
  function melt({ slot, grade, level, model }) {
    const { salvageRate, salvageLevel, salvageEdge } = config.forge;
    const spent = Array.from({ length: level }, (_, index) => index + 1 + grade).reduce((sum, ore) => sum + ore, 0); // xem gearCost
    const parts = {};
    for (const [item, need] of Object.entries(planOf(model ?? armorTarget(slot, grade)).items)) {
      const iron = item === 'huyen_thiet';
      if (!iron && !ITEMS[item].purity) continue;
      const count = Math.round(need * salvageRate + (iron ? spent * salvageLevel : 0));
      if (count) parts[iron ? item : oreKey(item, Number(pick(oreWeights(grade * salvageEdge))))] = count;
    }
    return parts;
  }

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
       * 'level' | 'items' | 'aid' (thiếu phụ trợ đã chọn) | 'will' | 'full' | 'ok', endsAt }. `picks` là lựa chọn khoáng và phụ trợ,
       * xem aidBit trong forge.js. Kết quả ở `finishCrafts`, xem `finish`.
       */
      forge(guildId, userId, target, now, channelId, picks = 0) {
        const plan = planOf(target);
        if (!plan) return { status: 'none' };
        return transaction(() => {
          ensure(guildId, userId);
          if (plan.worldLevel && getWorld(guildId).level < plan.worldLevel) return { status: 'world' };
          const row = read(guildId, userId);
          const known = knownBy(row);
          if (!known.has(plan.blueprint)) return { status: 'none' };
          const stock = stockOf(row);
          const ores = gatherOres(plan.items, stock, picks & RICH);
          const aids = pickedAids(plan, picks);
          const status = furnace.burning(row) ? 'busy' : blocked(row, plan, stock, ores, aids, now);
          if (status) return { status };
          for (const [item, count] of Object.entries(ores.used)) takeItem(guildId, userId, item, count);
          for (const aid of aids) takeItem(guildId, userId, aid);
          const boost = forgeBoost(ores.fine, aids);
          update(row, tired(row, plan.will, now));
          const ms = craftMs(config.forge, plan.minutes * (1 - boost.time), 1, forgeLevel(row.forge_exp) - plan.level, forgeMastery(known.get(plan.blueprint)), attributeBonus(row, 'craftSpeed'));
          const { ends_at: endsAt } = furnace.light(row, { kind: 'khi', recipe: target, count: 1, ms, now, channelId, extra: { used: ores.used, boost } });
          return { status: 'ok', endsAt };
        });
      },

      /** Phân giải các món không mặc: { pieces: [món], parts: { khóa: số lượng } }. Bỏ qua món không còn hoặc đang mặc. */
      salvage: (guildId, userId, ids) =>
        transaction(() => {
          ensure(guildId, userId);
          const row = read(guildId, userId);
          const pieces = [...new Set(ids)].map((id) => gear.discard(row, id)).filter(Boolean);
          const parts = {};
          for (const piece of pieces) for (const [item, count] of Object.entries(melt(piece))) parts[item] = (parts[item] ?? 0) + count;
          for (const [item, count] of Object.entries(parts)) addItem(guildId, userId, item, count);
          return { pieces, parts };
        }),
    },
  };
}
