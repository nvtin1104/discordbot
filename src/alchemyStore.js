import { FORMULAS, alchemyLevel, brewChance, brewGrades } from './alchemy.js';
import { config } from './config.js';
import { sizeOf } from './gear.js';
import { itemLabel, pillKey } from './items.js';

/** Luyện đan. Nhận các hàm chung từ cultivationStore.js. */
export function createAlchemy({ transaction, ensure, takePoints, random, pick, read, update, countItem, addItem, takeItem, gear }) {
  return {
    methods: {
      /**
       * Luyện `count` mẻ: { status: 'none' | 'items' (thiếu nguyên liệu) | 'full' | 'poor' | 'ok', made, failed, exp, before, level }.
       * `made` là { khóa đan: số viên }, `failed` là số mẻ hỏng. Không đủ cho cả `count` mẻ thì không luyện mẻ nào.
       */
      brew(guildId, userId, recipe, count) {
        if (!Object.hasOwn(FORMULAS, recipe) || !(Number.isInteger(count) && count >= 1 && count <= config.alchemy.maxBatch)) return { status: 'none' };
        return transaction(() => {
          ensure(guildId, userId);
          const row = read(guildId, userId);
          const formula = FORMULAS[recipe];
          const items = Object.entries(formula.items).map(([item, need]) => [item, need * count]);
          if (items.some(([item, need]) => countItem(guildId, userId, item) < need)) return { status: 'items' };
          const freed = items.reduce((sum, [item, need]) => sum + sizeOf(item) * need, 0);
          if (gear.freeSpace(row) + freed < sizeOf(recipe) * formula.count * count) return { status: 'full' };
          if (!takePoints(guildId, userId, formula.points * count, `Luyện ${count} mẻ ${itemLabel(recipe)}`)) return { status: 'poor' };
          for (const [item, need] of items) takeItem(guildId, userId, item, need);
          const before = alchemyLevel(row.alchemy_exp);
          const made = {};
          let [failed, exp] = [0, 0];
          for (let i = 0; i < count; i += 1) {
            const level = alchemyLevel(row.alchemy_exp + exp);
            if (random() >= brewChance(recipe, level)) {
              failed += 1;
              exp += config.alchemy.failExp;
              continue;
            }
            const pill = pillKey(recipe, Number(pick(brewGrades(level))));
            addItem(guildId, userId, pill, formula.count);
            made[pill] = (made[pill] ?? 0) + formula.count;
            exp += formula.exp;
          }
          update(row, { alchemy_exp: row.alchemy_exp + exp });
          return { status: 'ok', made, failed, exp, before, level: alchemyLevel(row.alchemy_exp) };
        });
      },
    },
  };
}
