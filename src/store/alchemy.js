import { FORMULAS, RARITIES, alchemyLevel, bonusChance, brewChance, brewGrades, isFormula, masteryLevel, professionExpDelta, rarityOf } from '../rules/alchemy.js';
import { config } from '../config.js';
import { attributeBonus, maxAttributeBonus } from '../rules/attributes.js';
import { sizeOf } from '../rules/gear.js';
import { ITEMS, pillKey } from '../rules/items.js';
import { canMultitask } from '../rules/physiques.js';
import { enlightened } from '../rules/insight.js';
import { tired, willOf } from '../rules/journey.js';
import { craftMs } from '../rules/furnace.js';
import { REALMS, pathsFrom, quest } from '../rules/realms.js';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS formulas (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    formula TEXT NOT NULL,
    exp INTEGER NOT NULL DEFAULT 0,
    successes INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id, formula)
  );
`;
/** Các đan phương ai cũng luyện được trước khi có đan phương riêng. */
const OLD_FORMULAS = [
  'hoi_linh', 'hoi_huyet', 'hoi_luc', 'tu_khi', 'an_than', 'ngo_dao', 'cuong_huyet', 'kim_than', 'huyen_bo', 'tu_linh', 'ho_mach', 'pha_chuong', 'boi_nguyen',
];
const PILLS = new Set(REALMS.map(({ pill }) => pill));
const RANKS = Object.keys(RARITIES);

/** Đan phương và luyện đan. Nhận các hàm chung từ cultivation/index.js. */
export function createAlchemy({ db, sql, transaction, ensure, random, pick, read, update, bagOf, addItem, takeItem, gear, furnace, getWorld }) {
  const isNew = !sql("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'formulas'").get();
  db.exec(SCHEMA);
  // EXP bao gồm cả mẻ hỏng và đọc đan phương trùng: không thể suy ra số mẻ thành công từ dữ liệu cũ.
  const columns = sql("SELECT name FROM pragma_table_info('formulas')").all();
  if (!columns.some(({ name }) => name === 'successes')) {
    db.exec('ALTER TABLE formulas ADD COLUMN successes INTEGER NOT NULL DEFAULT 0');
  }
  if (isNew) {
    // Người đã luyện đan từ bản trước giữ được các đan phương đang dùng.
    transaction(() => {
      for (const formula of OLD_FORMULAS) {
        sql('INSERT INTO formulas (guild_id, user_id, formula) SELECT guild_id, user_id, ? FROM cultivators WHERE alchemy_exp > 0').run(formula);
      }
    });
  }

  /** Đan phương đã biết: Map khóa -> số lần luyện, theo thứ tự danh mục. */
  function knownBy(row) {
    const rows = new Map(config.alchemy.start.map((key) => [key, 0]));
    const { level } = getWorld(row.guild_id);
    for (const [key, formula] of Object.entries(FORMULAS)) {
      if (formula.worldLevel && formula.worldLevel <= level) rows.set(key, 0);
    }
    for (const { formula, exp } of sql('SELECT formula, exp FROM formulas WHERE guild_id = ? AND user_id = ?').all(row.guild_id, row.user_id)) {
      rows.set(formula, exp);
    }
    return new Map(Object.keys(FORMULAS).filter((key) => rows.has(key) && (!FORMULAS[key].worldLevel || FORMULAS[key].worldLevel <= level)).map((key) => [key, rows.get(key)]));
  }
  const practise = (row, formula, exp, successes = 0) =>
    sql(
      `INSERT INTO formulas (guild_id, user_id, formula, exp, successes) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (guild_id, user_id, formula) DO UPDATE SET exp = exp + excluded.exp, successes = successes + excluded.successes`,
    ).run(row.guild_id, row.user_id, formula, exp, successes);

  /** Học một đan phương, đã biết thì tăng thông thạo: { formula, known }. */
  function learn(row, formula) {
    const known = knownBy(row).has(formula);
    practise(row, formula, known ? config.alchemy.readExp : 0);
    return { formula, known };
  }

  /** Bốc một đan phương theo độ hiếm. Có `row` thì ưu tiên loại người đó chưa biết trong độ hiếm vừa bốc. */
  function rollFormula(row = null, rarities = RANKS) {
    const rarity = pick(rarities.map((key) => [key, RARITIES[key].weight]));
    const all = Object.keys(FORMULAS).filter((key) => FORMULAS[key].rarity === rarity && !FORMULAS[key].worldLevel);
    const known = row && knownBy(row);
    const fresh = known ? all.filter((key) => !known.has(key)) : all;
    const pool = fresh.length ? fresh : all;
    return pool[Math.floor(random() * pool.length)];
  }

  /** Số viên đang có của một loại đan, tính mọi phẩm, và số nguyên liệu: Map khóa -> số lượng. */
  function stockOf(row) {
    const stock = new Map();
    for (const { item, count } of bagOf(row.guild_id, row.user_id)) {
      const key = ITEMS[item].base ?? item;
      stock.set(key, (stock.get(key) ?? 0) + count);
    }
    return stock;
  }

  /** Vì sao chưa luyện được `count` mẻ: 'level' | 'items' | 'full' | 'will', hoặc null nếu luyện được. */
  function blocked(row, recipe, count, now, stock, spare = {}) {
    const { level, items, count: yields, worldLevel } = FORMULAS[recipe];
    if (worldLevel && getWorld(row.guild_id).level < worldLevel) return 'world';
    if (alchemyLevel(row.alchemy_exp) < level) return 'level';
    const needs = Object.entries(items).map(([item, need]) => [item, need * count]);
    if (needs.some(([item, need]) => (stock.get(item) ?? 0) - (spare[item] ?? 0) < need)) return 'items';
    if (willOf(row, now).now < rarityOf(recipe).will * count) return 'will';
    const freed = needs.reduce((sum, [item, need]) => sum + sizeOf(item) * need, 0);
    return gear.freeSpace(row) + freed < sizeOf(recipe) * (yields + 1) * count ? 'full' : null;
  }

  /** Khai lò luyện `count` mẻ, đã chắc là luyện được: { status: 'ok', recipe, count, endsAt, will }. */
  function start(row, recipe, count, now, channelId) {
    const { items, minutes, level } = FORMULAS[recipe];
    for (const [item, need] of Object.entries(items)) takeItem(row.guild_id, row.user_id, item, need * count);
    update(row, tired(row, rarityOf(recipe).will * count, now));
    const ms = craftMs(config.alchemy, minutes, count, alchemyLevel(row.alchemy_exp) - level, masteryLevel(knownBy(row).get(recipe)), attributeBonus(row, 'craftSpeed'));
    const { ends_at: endsAt } = furnace.light(row, { kind: 'dan', recipe, count, ms, now, channelId });
    return { status: 'ok', recipe, count, endsAt, will: willOf(row, now), sealed: furnace.sealed(row, now) };
  }

  /** Mở lò: tính kết quả từng mẻ. */
  function refine(row, recipe, count, now = 0) {
    const { count: yields, level: reqLevel } = FORMULAS[recipe];
    const { exp: gain } = rarityOf(recipe);
    const { guild_id: guildId, user_id: userId } = row;
    const mastery = knownBy(row).get(recipe) ?? 0;
    const before = { level: alchemyLevel(row.alchemy_exp), mastery: masteryLevel(mastery) };
    const debuffed = row.debuff_combat > now;
    const made = {};
    let [failed, bonus, exp] = [0, 0, 0];
    for (let i = 0; i < count; i += 1) {
      const level = alchemyLevel(Math.max(0, row.alchemy_exp + exp));
      const skill = masteryLevel(mastery + i);
      const levelDiff = reqLevel - level;
      if (random() >= brewChance(recipe, level, skill, attributeBonus(row, 'craftChance'))) {
        failed += 1;
        exp += professionExpDelta({ base: gain, levelDiff, success: false, failExp: config.alchemy.failExp, debuffed });
        continue;
      }
      const pill = ITEMS[recipe].grade ? pillKey(recipe, Number(pick(brewGrades(level)))) : recipe;
      const more = bonusChance(recipe, level, skill);
      const extra = more && random() < more ? 1 : 0;
      addItem(guildId, userId, pill, yields + extra);
      made[pill] = (made[pill] ?? 0) + yields + extra;
      bonus += extra;
      exp += professionExpDelta({ base: gain, levelDiff, success: true, debuffed });
    }
    exp = exp > 0 ? enlightened(row, exp, random) : exp;
    practise(row, recipe, count, count - failed);
    const nextExp = Math.max(0, row.alchemy_exp + exp);
    update(row, {
      alchemy_exp: nextExp,
      brew_count: (row.brew_count ?? 0) + (count - failed),
      tam_tinh: row.tam_tinh + failed * config.mind.craft,
    });
    return {
      recipe, count, made, failed, bonus, exp, before,
      level: alchemyLevel(nextExp), mastery: masteryLevel(mastery + count),
    };
  }
  furnace.finishers.dan = refine;

  /** Tự luyện chỉ bật sẵn cho thể chất vừa luyện vừa tu luyện được, người khác phải tự bật vì luyện đan làm ngừng tu luyện. */
  const autoOn = (row) => !row.brew_off && (Boolean(row.brew_on) || canMultitask(row, 'dan'));

  /** Vật phẩm phải chừa lại cho lần đột phá sắp tới, và những đan mà lần đó cần. */
  function breakthroughNeeds(row) {
    if (row.realm === REALMS.length - 1) return { spare: {}, pills: new Set() };
    const spare = { yeu_dan: quest(row.realm).cores };
    for (const { items } of Object.values(pathsFrom(row.realm))) {
      for (const [item, count] of Object.entries(items)) spare[item] = Math.max(spare[item] ?? 0, count);
    }
    return { spare, pills: new Set([REALMS[row.realm + 1].pill, ...Object.keys(spare)]) };
  }

  /**
   * Đan phương nên tự luyện lúc này, hoặc null. Loại hiếm được xét trước. Không luyện đan đột phá chưa cần tới,
   * loại đã có đủ dùng, và không động đến nguyên liệu dành cho đột phá.
   */
  function chooseRecipe(row, now) {
    const stock = stockOf(row);
    const { spare, pills } = breakthroughNeeds(row);
    const rank = (key) => RANKS.indexOf(FORMULAS[key].rarity);
    return (
      [...knownBy(row).keys()]
        .filter((key) => {
          if ((PILLS.has(key) || key === 'ngung_nguyen') && !pills.has(key)) return false;
          return (stock.get(key) ?? 0) < (FORMULAS[key].keep ?? config.alchemy.keep) && !blocked(row, key, 1, now, stock, spare);
        })
        .toSorted((a, b) => rank(b) - rank(a) || (stock.get(a) ?? 0) - (stock.get(b) ?? 0))[0] ?? null
    );
  }

  return {
    learn,
    rollFormula,
    /** Nhận một đan phương ngẫu nhiên và tự học. */
    readFormula: (row) => learn(row, rollFormula(row)),

    methods: {
      /** Người luyện đan và các đan phương đã biết: { row, known: [{ key, exp, mastery }], auto }. */
      formulas: (guildId, userId) =>
        transaction(() => {
          const row = read(guildId, userId);
          return { row, known: [...knownBy(row)].map(([key, exp]) => ({ key, exp, mastery: masteryLevel(exp) })), auto: autoOn(row) };
        }),

      /**
       * Khai lò luyện `count` mẻ: { status: 'none' (không có hoặc chưa biết đan phương) | 'busy' (lò đang cháy) | 'level' | 'items' | 'will' |
       * 'full' | 'ok', endsAt, will, sealed }. Không đủ cho cả `count` mẻ thì không luyện mẻ nào. Kết quả ở `finishCrafts`:
       * { made, failed, bonus, exp, before, level, mastery }, `made` là { khóa đan: số viên }, `failed` là số mẻ hỏng, `bonus` là số viên ra thêm.
       */
      brew(guildId, userId, recipe, count, now, channelId) {
        if (!isFormula(recipe) || !(Number.isInteger(count) && count >= 1 && count <= config.alchemy.maxBatch)) return { status: 'none' };
        return transaction(() => {
          ensure(guildId, userId);
          const row = read(guildId, userId);
          if (FORMULAS[recipe].worldLevel && getWorld(guildId).level < FORMULAS[recipe].worldLevel) return { status: 'world' };
          if (!knownBy(row).has(recipe)) return { status: 'none' };
          const status = furnace.burning(row) ? 'busy' : blocked(row, recipe, count, now, stockOf(row));
          return status ? { status } : start(row, recipe, count, now, channelId);
        });
      },

      /** Có thể tự khai lò luyện một mẻ khi vừa hoạt động. `source`: 'chat' hoặc 'voice'. Null nếu không luyện. */
      autoBrew: (guildId, userId, source, now, channelId) =>
        transaction(() => {
          // Chỉ đọc chỉ số gọn nhẹ khi kết quả nằm trong vùng bonus có thể kích hoạt.
          const roll = random();
          const base = config.alchemy.autoChance[source];
          if (roll >= base * (1 + maxAttributeBonus('autoBrew'))) return null;
          if (roll >= base) {
            const stats = sql('SELECT ngo_tinh FROM cultivators WHERE guild_id = ? AND user_id = ?').get(guildId, userId) ?? {};
            if (roll >= base * (1 + attributeBonus(stats, 'autoBrew'))) return null;
          }
          const row = read(guildId, userId);
          if (!autoOn(row) || furnace.burning(row)) return null;
          const recipe = chooseRecipe(row, now);
          return recipe ? start(row, recipe, 1, now, channelId) : null;
        }),

      setAutoBrew: (guildId, userId, on) => transaction(() => update(read(guildId, userId), { brew_off: on ? 0 : 1, brew_on: on ? 1 : 0 })),
    },
  };
}
