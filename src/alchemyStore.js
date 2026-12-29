import { FORMULAS, RARITIES, alchemyLevel, bonusChance, brewChance, brewGrades, isFormula, masteryLevel, rarityOf } from './alchemy.js';
import { config } from './config.js';
import { sizeOf } from './gear.js';
import { ITEMS, pillKey } from './items.js';
import { tired, willOf } from './journeyStore.js';
import { REALMS, pathsFrom, quest } from './realms.js';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS formulas (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    formula TEXT NOT NULL,
    exp INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id, formula)
  );
`;
/** Các đan phương ai cũng luyện được trước khi có đan phương riêng. */
const OLD_FORMULAS = [
  'hoi_linh', 'hoi_huyet', 'hoi_luc', 'tu_khi', 'an_than', 'ngo_dao', 'cuong_huyet', 'kim_than', 'huyen_bo', 'tu_linh', 'ho_mach', 'pha_chuong', 'boi_nguyen',
];
const PILLS = new Set(REALMS.map(({ pill }) => pill));
const RANKS = Object.keys(RARITIES);

/** Đan phương và luyện đan. Nhận các hàm chung từ cultivationStore.js. */
export function createAlchemy({ db, sql, transaction, ensure, random, pick, read, update, bagOf, addItem, takeItem, gear }) {
  const isNew = !sql("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'formulas'").get();
  db.exec(SCHEMA);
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
    for (const { formula, exp } of sql('SELECT formula, exp FROM formulas WHERE guild_id = ? AND user_id = ?').all(row.guild_id, row.user_id)) {
      rows.set(formula, exp);
    }
    return new Map(Object.keys(FORMULAS).filter((key) => rows.has(key)).map((key) => [key, rows.get(key)]));
  }
  const practise = (row, formula, exp) =>
    sql(
      'INSERT INTO formulas (guild_id, user_id, formula, exp) VALUES (?, ?, ?, ?) ON CONFLICT (guild_id, user_id, formula) DO UPDATE SET exp = exp + excluded.exp',
    ).run(row.guild_id, row.user_id, formula, exp);

  /** Học một đan phương, đã biết thì tăng thông thạo: { formula, known }. */
  function learn(row, formula) {
    const known = knownBy(row).has(formula);
    practise(row, formula, known ? config.alchemy.readExp : 0);
    return { formula, known };
  }

  /** Bốc một đan phương theo độ hiếm. Có `row` thì ưu tiên loại người đó chưa biết trong độ hiếm vừa bốc. */
  function rollFormula(row = null, rarities = RANKS) {
    const rarity = pick(rarities.map((key) => [key, RARITIES[key].weight]));
    const all = Object.keys(FORMULAS).filter((key) => FORMULAS[key].rarity === rarity);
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
    const { level, items, count: yields } = FORMULAS[recipe];
    if (alchemyLevel(row.alchemy_exp) < level) return 'level';
    const needs = Object.entries(items).map(([item, need]) => [item, need * count]);
    if (needs.some(([item, need]) => (stock.get(item) ?? 0) - (spare[item] ?? 0) < need)) return 'items';
    if (willOf(row, now).now < rarityOf(recipe).will * count) return 'will';
    const freed = needs.reduce((sum, [item, need]) => sum + sizeOf(item) * need, 0);
    return gear.freeSpace(row) + freed < sizeOf(recipe) * (yields + 1) * count ? 'full' : null;
  }

  /** Luyện `count` mẻ, đã chắc là luyện được. */
  function refine(row, recipe, count, now) {
    const { items, count: yields } = FORMULAS[recipe];
    const { will, exp: gain } = rarityOf(recipe);
    const { guild_id: guildId, user_id: userId } = row;
    const mastery = knownBy(row).get(recipe);
    const before = { level: alchemyLevel(row.alchemy_exp), mastery: masteryLevel(mastery) };
    for (const [item, need] of Object.entries(items)) takeItem(guildId, userId, item, need * count);
    const made = {};
    let [failed, bonus, exp] = [0, 0, 0];
    for (let i = 0; i < count; i += 1) {
      const level = alchemyLevel(row.alchemy_exp + exp);
      const skill = masteryLevel(mastery + i);
      if (random() >= brewChance(recipe, level, skill)) {
        failed += 1;
        exp += config.alchemy.failExp;
        continue;
      }
      const pill = ITEMS[recipe].grade ? pillKey(recipe, Number(pick(brewGrades(level)))) : recipe;
      const more = bonusChance(recipe, level, skill);
      const extra = more && random() < more ? 1 : 0;
      addItem(guildId, userId, pill, yields + extra);
      made[pill] = (made[pill] ?? 0) + yields + extra;
      bonus += extra;
      exp += gain;
    }
    practise(row, recipe, count);
    update(row, { alchemy_exp: row.alchemy_exp + exp, ...tired(row, will * count, now) });
    return {
      status: 'ok', recipe, count, made, failed, bonus, exp, before,
      level: alchemyLevel(row.alchemy_exp), mastery: masteryLevel(mastery + count), will: willOf(row, now),
    };
  }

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
      /** Người luyện đan và các đan phương đã biết: { row, known: [{ key, exp, mastery }] }. */
      formulas: (guildId, userId) =>
        transaction(() => {
          const row = read(guildId, userId);
          return { row, known: [...knownBy(row)].map(([key, exp]) => ({ key, exp, mastery: masteryLevel(exp) })) };
        }),

      /**
       * Luyện `count` mẻ: { status: 'none' (không có hoặc chưa biết đan phương) | 'level' | 'items' | 'will' | 'full' | 'ok',
       * made, failed, bonus, exp, before, level, mastery, will }. `made` là { khóa đan: số viên }, `failed` là số mẻ hỏng,
       * `bonus` là số viên ra thêm. Không đủ cho cả `count` mẻ thì không luyện mẻ nào.
       */
      brew(guildId, userId, recipe, count, now) {
        if (!isFormula(recipe) || !(Number.isInteger(count) && count >= 1 && count <= config.alchemy.maxBatch)) return { status: 'none' };
        return transaction(() => {
          ensure(guildId, userId);
          const row = read(guildId, userId);
          if (!knownBy(row).has(recipe)) return { status: 'none' };
          const status = blocked(row, recipe, count, now, stockOf(row));
          return status ? { status } : refine(row, recipe, count, now);
        });
      },

      /** Có thể tự luyện một mẻ khi vừa hoạt động. `source`: 'chat' hoặc 'voice'. Null nếu không luyện. */
      autoBrew: (guildId, userId, source, now) =>
        transaction(() => {
          const row = read(guildId, userId);
          if (row.brew_off) return null;
          const recipe = chooseRecipe(row, now);
          return recipe && random() < config.alchemy.autoChance[source] ? refine(row, recipe, 1, now) : null;
        }),

      setAutoBrew: (guildId, userId, on) => transaction(() => update(read(guildId, userId), { brew_off: on ? 0 : 1 })),
    },
  };
}
