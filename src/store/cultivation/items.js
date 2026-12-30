import { config } from '../../config.js';
import { ITEMS, battlePill, battlePillId, formation, formationId, pillFor, pillRealmRate } from '../../rules/items.js';
import { willOf } from '../../rules/journey.js';
import { ROOTS, rootSize } from '../../rules/realms.js';

/** Nhận và dùng vật phẩm. */
export function createItems(tools) {
  const {
    read, debuffed, takeItem, grant, ensure, update, transaction, resetDay, countItem, rollElements,
  } = tools;

  /**
   * Thời điểm hết tác dụng sau khi dùng thêm đan cùng loại, 0 nếu không nên dùng. Cùng phẩm thì nối tiếp,
   * phẩm cao hơn thì thay thế và tính lại từ đầu, phẩm thấp hơn thì không dùng được.
   */
  function extend(now, ms, until, rank, grade) {
    if (until <= now || grade > rank) return now + ms;
    return grade < rank || until + ms > now + config.maxBuffMs ? 0 : until + ms;
  }

  /**
   * Nhận một vật phẩm rơi được, tự dùng nếu là loại tự dùng.
   * Trả về { item, used, grant?, learned?, skill?, recipe?, exotic?, formula?, known?, left? }.
   * `used` là đã tự dùng nên không vào túi, `left` là túi đầy nên phải bỏ lại.
   */
  function receive(row, item, now, grades = config.technique.find) {
    const { auto, use } = ITEMS[item];
    if (auto && use.qi) return { item, used: true, grant: grant(row, use.qi) };
    if (auto && use.book) return { item, used: true, learned: tools.talents.readBook(row, grades, now) };
    if (auto && use.jade) return { item, used: true, skill: tools.talents.readJade(row) };
    if (auto && use.recipe) return { item, used: true, ...tools.talents.readRecipe(row) };
    if (auto && use.blueprint) return { item, used: true, ...tools.forge.readBlueprint(row) };
    if (auto && use.formula) return { item, used: true, ...tools.alchemy.readFormula(row) };
    if (auto && use.cleanse && debuffed(row, now)) {
      update(row, { debuff_speed: 0, debuff_combat: 0 });
      return { item, used: true };
    }
    return { item, used: false, left: !tools.gear.stow(row, item) };
  }

  return {
    receive,
    methods: {
      /** Dùng một vật phẩm: { status: 'none' | 'limit' | 'active' | 'useless' (dùng cũng không có tác dụng) | 'realm' (chưa đủ cảnh giới) | 'full' (đã dùng hết số viên cả đời) | 'ok', ... }. */
      useItem(guildId, userId, item, now) {
        return transaction(() => {
          const { grade = 1, base = item } = ITEMS[item];
          if (!ITEMS[item].use || !countItem(guildId, userId, item)) return { status: 'none' };
          ensure(guildId, userId);
          const row = read(guildId, userId);
          const { use } = pillFor(item, row.realm);
          resetDay(row, now);
          if (use.qi && row.pills_today >= config.pillsPerDay) return { status: 'limit' };
          if (use.will && row.will_pills >= config.journey.pillsPerDay) return { status: 'limit' };
          if (use.will && !willOf(row, now).used) return { status: 'useless' };
          if (use.flag && row[use.flag]) return { status: 'active' };
          if (use.cleanse && !debuffed(row, now)) return { status: 'useless' };
          if (use.technique && tools.talents.mastered(row, use.technique)) return { status: 'useless' };
          if (use.insight && row.realm < use.realm) return { status: 'realm' };
          if (use.insight && row[item] >= use.limit) return { status: 'full' };
          const physique = use.physique ? tools.talents.siblingPhysique(row) : null;
          if (use.physique && !physique) return { status: 'useless' };
          // Ngũ linh căn có đủ mọi hệ nên không đổi được.
          if (use.root && rootSize(row.root) === ROOTS.length) return { status: 'useless' };
          if (use.buff) {
            const column = `buff_${use.buff}`;
            const until = extend(now, use.ms, row[column], Math.max(row[`${column}_rank`], 1), grade);
            if (!until) return { status: 'active' };
            takeItem(guildId, userId, item);
            update(row, { [column]: until, [`${column}_rank`]: grade });
            return { status: 'ok', until };
          }
          if (use.battle) {
            const active = battlePill(row, now);
            if (active && ITEMS[active.item].base !== base) return { status: 'active' };
            const until = extend(now, use.ms, row.war_until, row.war_rank, grade);
            if (!until) return { status: 'active' };
            takeItem(guildId, userId, item);
            update(row, { war_pill: battlePillId(base), war_rank: grade, war_until: until });
            return { status: 'ok', until };
          }
          if (use.formation) {
            if (formation(row, now)) return { status: 'active' };
            takeItem(guildId, userId, item);
            update(row, { tran: formationId(item), tran_until: now + use.ms });
            return { status: 'ok', until: row.tran_until };
          }
          takeItem(guildId, userId, item);
          if (use.qi) {
            update(row, { pills_today: row.pills_today + 1 });
            return { status: 'ok', grant: grant(row, Math.round(use.qi * pillRealmRate(row.realm))) };
          }
          if (use.insight) update(row, { ngo_tinh: row.ngo_tinh + use.insight, [item]: row[item] + 1 });
          else if (use.train) tools.talents.train(row, Math.round(use.train));
          else if (use.technique) return { status: 'ok', known: tools.talents.study(row, use.technique, now) };
          else if (use.will) {
            const { used, at } = willOf(row, now);
            update(row, { will_used: Math.max(0, used - Math.round(use.will)), will_at: at, will_pills: row.will_pills + 1 });
          } else if (use.flag) update(row, { [use.flag]: grade });
          else if (use.cleanse) update(row, { debuff_speed: 0, debuff_combat: 0 });
          else if (use.physique) update(row, { physique });
          else {
            update(row, { elements: rollElements(row.root, row.elements) });
            tools.talents.dropRootOffers(row);
          }
          return { status: 'ok', row };
        });
      },
    },
  };
}
