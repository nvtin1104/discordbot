import { fight, fighter, monster } from '../rules/combat.js';
import { config } from '../config.js';
import { LURES, SLOTS } from '../rules/gear.js';
import { ITEMS, oreKey, oreWeights } from '../rules/items.js';
import { BOND } from '../rules/npc.js';
import { luckOf } from '../rules/physiques.js';
import { dread, outcomesFor } from '../rules/personality.js';
import { luckRate } from '../rules/renown.js';
import { WEAPON_ELEMENTS, WEAPON_TYPES, weaponKey } from '../rules/weapons.js';

export const ARMOR = ['vu_khi', 'ao', 'mu', 'giay', 'dai', 'ngoc'];
/** Tự ném khi gặp yêu thú mạnh. */
const BOMB = 'phich_lich';

/** Tinh lực hiện có và lúc hồi đầy: { now, max, fullAt }. */
export function willOf(row, now) {
  const { will, willRealm, willTier, regenMs } = config.journey;
  const max = will + row.realm * willRealm + (row.best_tier - 1) * willTier;
  const back = Math.max(0, Math.floor((now - row.will_at) / regenMs));
  const used = Math.max(0, row.will_used - back);
  const at = used ? row.will_at + back * regenMs : now;
  return { now: max - used, used, at, max, fullAt: at + used * regenMs };
}

/** Các cột cần đổi khi tốn thêm tinh lực, không xuống dưới 0. */
export function tired(row, amount, now) {
  const { used, at, max } = willOf(row, now);
  return { will_used: Math.min(max, used + amount), will_at: at };
}

/** Tỉ lệ chạy thoát: tốc đánh (giày, công pháp) và khí vận giúp chạy dễ hơn. */
export const fleeChance = (row, kind, now) => {
  const { kinds, luckFlee, maxFlee } = config.journey;
  return Math.min(kinds[kind].flee + (fighter(row, now).haste - 100) / 100 + luckOf(row) * luckFlee, maxFlee);
};

/** Lịch luyện: tự diễn ra khi hoạt động, tốn tinh lực, gặp yêu thú thì tự đánh hoặc chạy. Nhận các hàm chung từ cultivationStore.js. */
export function createJourney(tools) {
  const { transaction, ensure, addPoints, random, between, pick, read, update, takeItem } = tools;
  const { grant, gainRate, receive, rollItem, rollTreasure, rollExotic, rollInsight, gear, battler, spendPills, readFormula, readBlueprint, market, sealed, addRenown, addMind, npcs } = tools;
  const owner = (row) => [row.guild_id, row.user_id];
  /** Người ra trận, mạnh hơn khi có NPC đồng hành (`row.companion`, chỉ có trong một chuyến). */
  function warrior(row, now) {
    const me = battler(row, now);
    if (!row.companion) return me;
    const rate = 1 + BOND.company.boost;
    return { ...me, hp: Math.round(me.hp * rate), attack: Math.round(me.attack * rate) };
  }

  /** Có nên đánh không: thử một trận không may rủi, mọi xúc xắc ở mức trung bình. Tính cách làm yêu thú trông yếu hơn hoặc mạnh hơn. */
  function promising(row, kind, now) {
    const average = () => 0.5;
    const enemy = monster(row, kind, average);
    const fear = dread(row);
    return fight(warrior(row, now), { ...enemy, hp: enemy.hp * fear, attack: enemy.attack * fear }, average).win;
  }

  const tire = (row, amount, now) => update(row, tired(row, amount, now));
  const any = (list) => list[Math.floor(random() * list.length)];
  /** Một món ngẫu nhiên. Vũ khí thì vừa với cảnh giới hiện tại hoặc thấp hơn một bậc, không có món độc bản. */
  function findGear(row, grades) {
    const slot = any(Object.keys(SLOTS));
    const grade = pick(grades.map((weight, index) => [index, weight]));
    if (slot !== 'vu_khi') return gear.gain(row, { slot, grade });
    const realm = between(Math.max(0, row.realm - 1), row.realm);
    return gear.gain(row, gear.mint(weaponKey(any(Object.keys(WEAPON_TYPES)), any(WEAPON_ELEMENTS), realm), grade));
  }
  /** Bốc một nguyên liệu theo bảng { khóa: { weight, realm, min, max } }, cảnh giới càng cao càng dễ gặp loại hiếm và khoáng phẩm chất tốt. */
  function gather(row, table) {
    const base = pick(Object.entries(table).map(([key, { weight, realm }]) => [key, weight + realm * row.realm]));
    const count = between(table[base].min, table[base].max);
    const item = ITEMS[base].purity ? oreKey(base, Number(pick(oreWeights(row.realm)))) : base;
    gear.stow(row, item, count);
    return { item, count };
  }

  /** Đánh một trận. `surprised`: yêu thú ra đòn trước. `ambush`: bị tập kích, yêu thú còn mạnh hơn. */
  function battle(row, kind, name, now, { surprised = false, ambush = false } = {}) {
    const { kinds, ambushAttack, lostWill, gearWear, gearWearLost } = config.journey;
    const prize = kinds[kind];
    const me = { ...warrior(row, now), delay: surprised || ambush ? 1 : 0 };
    const enemy = monster(row, kind, random, name);
    if (ambush) enemy.attack = Math.round(enemy.attack * ambushAttack);
    const bombed = kind !== 'thuong' && takeItem(...owner(row), BOMB);
    if (bombed) enemy.hp = Math.round(enemy.hp * (1 - ITEMS[BOMB].strike));
    const { win, left, rounds, used } = fight(me, enemy, random);
    spendPills(row, used[0]);
    gear.nurture(row, win);
    const result = { kind, me, enemy, left, rounds, win, used: used[0], bombed };
    if (!win) {
      tire(row, lostWill, now);
      addMind(row, config.mind.lost);
      result.broken = [...gear.wear(row, ARMOR, gearWearLost), ...gear.wear(row, ['nhan', 'tui'], 1)];
      return result;
    }
    result.broken = gear.wear(row, ARMOR, gearWear);
    if (config.renown[kind]) addRenown(row, config.renown[kind]);
    const points = Math.round(between(prize.minPoints, prize.maxPoints) * (1 + row.realm * config.find.realmBonus));
    addPoints(...owner(row), points, `Hạ ${enemy.name}`);
    const loot = [];
    if (random() < prize.chance) for (let i = 0; i < prize.cores; i += 1) loot.push(receive(row, 'yeu_dan', now));
    if (kind === 'boss' && random() < config.journey.bossBook) loot.push(receive(row, 'ngoc_gian', now));
    if (kind === 'boss' && random() < config.root.bossChance) loot.push(receive(row, rollExotic(), now));
    const treasure = config.journey.treasureChance[kind];
    if (treasure && random() < treasure) loot.push(receive(row, rollTreasure(), now));
    const found = random() < prize.gear ? findGear(row, prize.grades) : null;
    return { ...result, points, loot, gear: found, grant: grant(row, Math.round(prize.qi * gainRate(row, now))) };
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
    /** Đan ngộ tính cực hiếm. Không còn viên nào dùng được thì chỉ dạo chơi. */
    insight(row, now) {
      const item = rollInsight(row);
      return item ? { loot: [receive(row, item, now)] } : { event: 'calm', ...events.calm(row, now) };
    },
    herb: (row) => ({ herb: gather(row, config.journey.herbs) }),
    /** Mỏ khoáng: khoáng thạch để luyện khí, thỉnh thoảng có khí phổ tiền nhân để lại. */
    ore(row) {
      const ore = gather(row, config.journey.ores);
      return { ore, ...(random() < config.journey.blueprintChance && { learned: readBlueprint(row) }) };
    },
    recipe: (row) => ({ learned: readFormula(row) }),
    merchant: (row, now) => ({ deal: market.meet(row, now) }),
    /** Máy chủ đang có phiên khác thì chỉ gặp thương nhân. */
    auction(row, now) {
      const auction = market.openAuction(row, now);
      return auction ? { auction } : { event: 'merchant', ...events.merchant(row, now) };
    },
    gear: (row) => ({ gear: findGear(row, config.journey.grades) }),
    /** Đủ sức hoặc tự dụ tới thì đánh, không thì chạy, chạy hụt thì bị đánh trước. */
    beast(row, now, lured) {
      const kind = lured ?? pick(Object.entries(config.journey.beasts));
      if (lured || promising(row, kind, now)) return battle(row, kind, undefined, now);
      if (random() < fleeChance(row, kind, now)) return { fled: true, kind, enemy: monster(row, kind, random) };
      return { caught: true, ...battle(row, kind, undefined, now, { surprised: true }) };
    },
    ambush: (row, now) => battle(row, pick(Object.entries(config.journey.ambushers)), undefined, now, { ambush: true }),
  };

  /** Đi một chuyến, có thể gặp NPC (event 'npc', xem npcStore.js) nếu không đi cùng ai: { event, lured?, will, ... }, hoặc null nếu không đủ tinh lực. Đang lắp đan dụ yêu thì tự đốt 1 viên. */
  function travel(row, now) {
    if (willOf(row, now).now < config.journey.cost) return null;
    tire(row, config.journey.cost, now);
    row.companion = npcs.companionOf(row);
    const met = row.lure_count || row.companion ? null : npcs.meet(row, now);
    if (met) return { event: 'npc', ...met, will: willOf(row, now) };
    const lured = row.lure_count ? LURES[row.lure] : undefined;
    const event = lured ? 'beast' : pick(Object.entries(outcomesFor(row, { ...config.journey.outcomes, merchant: config.journey.outcomes.merchant * luckRate(row) })));
    if (lured) update(row, { lure_count: row.lure_count - 1, lure: row.lure_count > 1 ? row.lure : 0 });
    const kind = lured && Object.keys(config.journey.kinds).find((key) => config.journey.kinds[key].lure === lured);
    const result = events[event](row, now, kind);
    if (row.companion) npcs.travelled(row.companion, row);
    return { event, lured, ...result, companion: row.companion, will: willOf(row, now) };
  }
  const start = (guildId, userId) => {
    ensure(guildId, userId);
    return read(guildId, userId);
  };

  return {
    methods: {
      /** Đi ngay một chuyến, xem `travel`. */
      roam: (guildId, userId, now) => transaction(() => travel(start(guildId, userId), now)),

      /** Có thể tự đi một chuyến khi vừa hoạt động. `source`: 'chat' hoặc 'voice'. Null nếu không đi, ví dụ khi đang canh lò. */
      wander: (guildId, userId, source, now) =>
        transaction(() => {
          if (random() >= config.journey.chance[source]) return null;
          const row = start(guildId, userId);
          return sealed(row, now) ? null : travel(row, now);
        }),
    },
  };
}
