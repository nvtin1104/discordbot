import { ARMOR, coCultivateBonus, fleeChance, journeyCost, tired, willOf } from '../rules/journey.js';
import { attributeBonus, extraLootChance, maxAttributeBonus, reducedWillLoss } from '../rules/attributes.js';
import { fight, monster, speciesOf } from '../rules/combat.js';
import { config } from '../config.js';
import { LURES, SLOTS, flyingSwordEffect } from '../rules/gear.js';
import { FLYING_SWORD_ELEMENTS, flyingSwordKey } from '../rules/flying-swords.js';
import { ITEMS, PILL_GRADES, coreKey, oreKey, oreWeights, pillFor, pillKey } from '../rules/items.js';
import { BOND } from '../rules/npc.js';
import { dread, outcomesFor } from '../rules/personality.js';
import { luckRate } from '../rules/renown.js';
import { WEAPON_ELEMENTS, WEAPON_TYPES, weaponKey } from '../rules/weapons.js';

/** Tự ném khi gặp yêu thú mạnh. */
const BOMB = 'phich_lich';

/** Lịch luyện: tự diễn ra khi hoạt động, tốn tinh lực, gặp yêu thú thì tự đánh hoặc chạy. Nhận các hàm chung từ cultivation/index.js. */
export function createJourney(tools) {
  const { sql, transaction, ensure, addPoints, random, between, pick, read, update, takeItem, countItem, resetDay } = tools;
  const { grant, gainRate, receive, rollItem, rollTreasure, rollExotic, rollInsight, gear, battler, spendPills, readFormula, readBlueprint, market, sealed, addRenown, addMind, npcs, tryFortune, feuds } = tools;
  const owner = (row) => [row.guild_id, row.user_id];
  /** Tự ăn Hồi Lực Đan khi tinh lực không đủ đi lịch luyện (nếu có trong túi và chưa quá giới hạn ngày). */
  function autoRecoverWill(row, now) {
    resetDay(row, now);
    if (row.will_pills >= config.journey.pillsPerDay) return null;
    for (let grade = 1; grade <= PILL_GRADES; grade += 1) {
      const key = pillKey('hoi_luc', grade);
      if (!countItem(...owner(row), key)) continue;
      takeItem(...owner(row), key);
      const amount = Math.round(pillFor(key, row.realm).use.will);
      const { used, at } = willOf(row, now);
      update(row, { will_used: Math.max(0, used - amount), will_at: at, will_pills: row.will_pills + 1 });
      return { item: key, amount };
    }
    return null;
  }
  /** Người ra trận, mạnh hơn khi có NPC đồng hành (`row.companion`) hoặc đang tu luyện chung trong phòng (`row.partyBonus`). */
  function warrior(row, now) {
    const me = battler(row, now);
    const companionRate = row.companion ? 1 + BOND.company.boost : 1;
    const partyRate = 1 + (row.partyBonus ?? 0);
    const rate = companionRate * partyRate;
    if (rate === 1) return me;
    return {
      ...me,
      hp: Math.round(me.hp * rate),
      attack: Math.round(me.attack * rate),
      defense: Math.round(me.defense * partyRate),
    };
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
  /** Một món ngẫu nhiên. Vũ khí và phi kiếm thì vừa với cảnh giới hiện tại hoặc thấp hơn một bậc, không có món độc bản. */
  function findGear(row, grades) {
    const slot = any(Object.keys(SLOTS));
    const grade = pick(grades.map((weight, index) => [index, weight]));
    if (slot === 'phi_kiem') {
      const realm = between(Math.max(0, row.realm - 1), row.realm);
      return gear.gain(row, gear.mint(flyingSwordKey(any(FLYING_SWORD_ELEMENTS), realm), grade));
    }
    if (slot !== 'vu_khi') return gear.gain(row, { slot, grade });
    const realm = between(Math.max(0, row.realm - 1), row.realm);
    return gear.gain(row, gear.mint(weaponKey(any(Object.keys(WEAPON_TYPES)), any(WEAPON_ELEMENTS), realm), grade));
  }
  const lootChance = (row, base) => Math.min(1, extraLootChance(row, base) * (1 + flyingSwordEffect(row, 'lootChance') + flyingSwordEffect(row, 'luck')));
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
      result.lostWill = Math.min(willOf(row, now).now, reducedWillLoss(row, lostWill));
      tire(row, result.lostWill, now);
      addMind(row, config.mind.lost);
      result.broken = [...gear.wear(row, ARMOR, gearWearLost), ...gear.wear(row, ['nhan', 'tui'], 1)];
      return result;
    }
    result.broken = gear.wear(row, ARMOR, gearWear);
    feuds.slain(row, kind, speciesOf(row, enemy.name));
    if (config.renown[kind]) addRenown(row, config.renown[kind]);
    const points = Math.round(between(prize.minPoints, prize.maxPoints) * (1 + row.realm * config.find.realmBonus));
    addPoints(...owner(row), points, `Hạ ${enemy.name}`);
    const loot = [];
    if (random() < lootChance(row, prize.chance)) {
      for (let i = 0; i < prize.cores; i += 1) {
        const coreRealm = kind === 'boss' && i === 0 && random() < 0.5 ? row.realm + 1 : row.realm;
        loot.push(receive(row, coreKey(coreRealm), now));
      }
    }
    if (kind === 'boss' && random() < lootChance(row, config.journey.bossBook)) loot.push(receive(row, 'ngoc_gian', now));
    if (kind === 'boss' && random() < lootChance(row, config.root.bossChance)) loot.push(receive(row, rollExotic(), now));
    const treasure = config.journey.treasureChance[kind];
    if (treasure && random() < lootChance(row, treasure)) loot.push(receive(row, rollTreasure(), now));
    const found = random() < lootChance(row, prize.gear) ? findGear(row, prize.grades) : null;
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
      return { ore, ...(random() < lootChance(row, config.journey.blueprintChance) && { learned: readBlueprint(row) }) };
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

  /** Nâng cấp trọng số phẩm trang bị khi lịch luyện chung. */
  const shiftGrades = (grades, shift) =>
    shift ? grades.map((weight, index) => (index === 0 ? Math.max(0, weight - 15 * shift) : weight + (index <= 2 ? 8 * shift : 4 * shift))) : grades;

  /** Đi một chuyến, có thể gặp NPC (event 'npc', xem npcs.js) nếu không đi cùng ai: { event, lured?, will, coCultivate?, ... }, hoặc null nếu không đủ tinh lực. Đang lắp đan dụ yêu thì tự đốt 1 viên. */
  function travel(row, now, { roomPeers = 1 } = {}) {
    let recoveredPill = null;
    const cost = journeyCost(row);
    if (willOf(row, now).now < cost) {
      recoveredPill = autoRecoverWill(row, now);
      if (willOf(row, now).now < cost) return null;
    }
    const co = coCultivateBonus(roomPeers);
    row.partyBonus = co.combat;
    tire(row, cost, now);
    row.companion = npcs.companionOf(row);
    const met = row.lure_count || row.companion ? null : npcs.meet(row, now);
    if (met) {
      const bonusQi = co.reward && met.grant ? grant(row, Math.round(met.grant.amount * co.reward)) : null;
      return {
        event: 'npc',
        cost,
        ...met,
        ...(bonusQi && { grant: { ...met.grant, amount: met.grant.amount + bonusQi.amount, after: bonusQi.after, reward: met.grant.reward + bonusQi.reward } }),
        ...(co.peers >= 2 && { coCultivate: { peers: co.peers, combatBonus: co.combat, rewardBonus: co.reward, recoveredPill } }),
        will: willOf(row, now),
      };
    }
    const lured = row.lure_count ? LURES[row.lure] : undefined;
    const event = lured ? 'beast' : pick(Object.entries(outcomesFor(row, { ...config.journey.outcomes, merchant: config.journey.outcomes.merchant * luckRate(row) })));
    if (lured) update(row, { lure_count: row.lure_count - 1, lure: row.lure_count > 1 ? row.lure : 0 });
    const kind = lured && Object.keys(config.journey.kinds).find((key) => config.journey.kinds[key].lure === lured);
    const result = events[event](row, now, kind);
    // Tu luyện chung: nâng cấp phần thưởng, tăng cơ duyên và có cơ hội tăng tinh lực tối đa.
    let fortuneOffer = null;
    let willGained = 0;
    if (co.peers >= 2) {
      if (result.points) {
        const extraPoints = Math.round(result.points * co.reward);
        if (extraPoints > 0) {
          addPoints(...owner(row), extraPoints, 'Thưởng lịch luyện chung');
          result.points += extraPoints;
        }
      }
      if (result.grant) {
        const extraQi = Math.round(result.grant.amount * co.reward);
        if (extraQi > 0) {
          const bonus = grant(row, extraQi);
          result.grant = { ...result.grant, amount: result.grant.amount + bonus.amount, after: bonus.after, reward: result.grant.reward + bonus.reward };
        }
      }
      if (result.herb) {
        gear.stow(row, result.herb.item, 1);
        result.herb = { ...result.herb, count: result.herb.count + 1 };
      }
      if (result.ore) {
        gear.stow(row, result.ore.item, 1);
        result.ore = { ...result.ore, count: result.ore.count + 1 };
      }
      if (result.event === 'gear' || (result.gear && co.gradeShift && random() < 0.35)) {
        const upgraded = findGear(row, shiftGrades(config.journey.grades, co.gradeShift));
        if (upgraded.grade > (result.gear?.grade ?? -1)) result.gear = upgraded;
      }
      fortuneOffer = tryFortune ? tryFortune(row, co.fortuneChance, now, { pity: true }) : null;
      if (random() < co.willGainChance) {
        willGained = 1;
        update(row, { will_bonus: (row.will_bonus ?? 0) + willGained });
      }
    }
    if (row.companion) npcs.travelled(row.companion, row);
    const coCultivate = co.peers >= 2 || recoveredPill
      ? { peers: co.peers, combatBonus: co.combat, rewardBonus: co.reward, fortuneOffer, willGained, recoveredPill }
      : undefined;
    return { event, lured, ...result, cost, ...(coCultivate && { coCultivate }), companion: row.companion, will: willOf(row, now) };
  }
  const start = (guildId, userId) => {
    ensure(guildId, userId);
    return read(guildId, userId);
  };

  return {
    methods: {
      /** Đi ngay một chuyến, xem `travel`. */
      roam: (guildId, userId, now, options = {}) => transaction(() => travel(start(guildId, userId), now, options)),

      /** Có thể tự đi một chuyến khi vừa hoạt động. `source`: 'chat' hoặc 'voice'. Null nếu không đi, ví dụ khi đang canh lò. */
      wander: (guildId, userId, source, now, options = {}) =>
        transaction(() => {
          const roll = random();
          const base = config.journey.chance[source];
          if (roll >= base * (1 + maxAttributeBonus('autoJourney'))) return null;
          if (roll >= base) {
            const stats = sql('SELECT can_cot FROM cultivators WHERE guild_id = ? AND user_id = ?').get(guildId, userId) ?? {};
            if (roll >= base * (1 + attributeBonus(stats, 'autoJourney'))) return null;
          }
          const row = start(guildId, userId);
          return sealed(row, now) ? null : travel(row, now, options);
        }),

      /** Đồng đội cùng phòng voice nhận phần thưởng chia sẻ khi đi lịch luyện chung. */
      shareRoomJourney: (guildId, userIds, now) =>
        transaction(() => {
          const co = coCultivateBonus(userIds.length + 1);
          return userIds.map((userId) => {
            const row = start(guildId, userId);
            const bonusQi = grant(row, Math.round(config.journey.calmQi * 0.5 * (1 + co.reward) * gainRate(row, now)));
            const bonusPoints = Math.round(between(10, 30) * (1 + row.realm * config.find.realmBonus) * (1 + co.reward));
            addPoints(guildId, userId, bonusPoints, 'Đi lịch luyện chung');
            return { userId, grant: bonusQi, points: bonusPoints };
          });
        }),
    },
  };
}
