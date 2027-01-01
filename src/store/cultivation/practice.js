import { config } from '../../config.js';
import { attributeBonus, reducedWillLoss } from '../../rules/attributes.js';
import { FORMULAS } from '../../rules/alchemy.js';
import { fight, monster } from '../../rules/combat.js';
import { CORE_KEYS, ITEMS, coreKey } from '../../rules/items.js';
import { ARMOR, coCultivateBonus, tired, willOf } from '../../rules/journey.js';
import { luckOf } from '../../rules/physiques.js';
import { REALMS, costRate, pathsFrom, progressOf, quest, realmCost } from '../../rules/realms.js';
import { luckRate } from '../../rules/renown.js';

/** Tu luyện khi nhắn tin và treo voice: linh khí, bình cảnh, cơ duyên riêng và kiếp nạn. */
export function createPractice(tools) {
  const {
    receive, enroll, takePoints, addMind, sql, ensure, spendPills, gainRate, resetDay, loseQi, rollItem, transaction,
    isSafe, rollInsight, random, pick, read, grant, between, battler, addPoints, update, shielded, activityRate,
    tryFortune,
  } = tools;

  /** Kiếp nạn khi đang hoạt động: { kind, blocked?, lost?, until?, enemy?, win?, points?, will?, broken? }, hoặc null. */
  function woe(row, chance, now) {
    if (isSafe(row) || random() >= chance * (1 - attributeBonus(row, 'woeAvoid'))) return null;
    resetDay(row, now);
    const { perDay, kinds, minLostShare, maxTauHoaShare, ambushShare, debuffMs } = config.woe;
    if (row.woes_today >= perDay) return null;
    update(row, { woes_today: row.woes_today + 1 });
    const kind = pick(Object.entries(kinds));
    if (shielded(row)) return { kind, blocked: true };
    const until = now + debuffMs;
    if (kind === 'tau_hoa') {
      const lost = loseQi(row, minLostShare + random() * (maxTauHoaShare - minLostShare), now);
      update(row, { debuff_speed: until });
      return { kind, lost, until };
    }
    if (kind === 'tam_ma') {
      update(row, { debuff_combat: until });
      return { kind, until };
    }
    if (kind === 'cuop') {
      const { robShare, robMax } = config.woe;
      const has = sql('SELECT points FROM members WHERE guild_id = ? AND user_id = ?').get(row.guild_id, row.user_id)?.points ?? 0;
      const points = Math.min(Math.ceil(has * robShare), robMax * (row.realm + 1));
      if (points) takePoints(row.guild_id, row.user_id, points, 'Bị cướp');
      return { kind, points };
    }
    if (kind === 'bi_danh') {
      const { now: will } = willOf(row, now);
      const loss = reducedWillLoss(row, config.woe.beatenWill);
      update(row, tired(row, loss, now));
      return { kind, will: Math.min(will, loss), broken: tools.gear.wear(row, ARMOR, config.woe.wear) };
    }
    if (kind === 'set_danh') {
      return { kind, lost: loseQi(row, config.woe.strikeShare, now), broken: tools.gear.wear(row, ARMOR, config.woe.wear) };
    }
    const enemy = monster(row, 'tinhanh', random);
    const { win, used } = fight(battler(row, now), enemy, random);
    spendPills(row, used[0]);
    if (win) return { kind, enemy, win };
    return { kind, enemy, win, lost: loseQi(row, ambushShare, now) };
  }

  /** Ở bình cảnh mà đang tu công pháp: vẫn tích trữ một phần linh khí nếu còn cần cho phẩm cấp đột phá cao nhất. */
  function hoardRate(row) {
    if (row.realm === REALMS.length - 1) return 0;
    const most = Math.max(...Object.values(pathsFrom(row.realm)).map(({ qi }) => qi));
    return row.qi < Math.round(realmCost(row.realm, costRate(row)) * most) ? config.technique.focus.qi : 0;
  }

  /** Cộng linh khí từ hoạt động, bình cảnh thì chuyển sang tu công pháp, rồi xét cơ duyên và kiếp nạn. Đang canh lò thì không có linh khí, thuần thục và kiếp nạn. */
  function practice(row, amount, exp, chances, now) {
    resetDay(row, now);
    const sealed = tools.furnace.sealed(row, now);
    const omen = tools.omenOf(row.guild_id, now);
    exp *= omen?.exp ?? 1;
    const comprehended = !sealed && progressOf(row).full ? tools.talents.comprehend(row, exp, now) : null;
    const rate = sealed ? 0 : comprehended ? hoardRate(row) : 1;
    const gained = grant(row, Math.round(amount * rate));
    update(row, { active_at: now });
    enroll(row, now);
    if (!sealed) {
      tools.talents.train(row, exp);
      tools.autoAbsorbCores?.(row, now);
    }
    const luck = find(row, chances.find * (omen?.find ?? 1), now);
    if (luck) luck.offer = tryFortune(row, config.fortune.find, now, { pity: true });
    const trouble = sealed || omen?.calm ? null : woe(row, chances.woe, now);
    if (trouble && !trouble.blocked) addMind(row, config.mind.woe);
    const result = {
      ...gained,
      find: luck,
      comprehended,
      woe: trouble,
      reward: gained.reward + (luck ? [luck, ...luck.items].reduce((sum, one) => sum + (one.grant?.reward ?? 0), 0) : 0),
    };
    return { ...result, after: progressOf(row) };
  }

  /**
   * Tìm cơ duyên liên quan tới vật liệu đột phá khi sắp đột phá (tầng >= 10 hoặc đại viên mãn):
   * - Đủ linh thạch -> mua thẳng vật liệu còn thiếu.
   * - Không đủ -> cho đan phương (nếu có), chìa khóa bí cảnh, hoặc manh mối tìm kiếm.
   */
  function breakthroughFortune(row, now) {
    if (row.realm >= REALMS.length - 1) return null;
    const prog = progressOf(row);
    if (!prog.full && prog.tier < 10) return null;
    const have = (item) => tools.countItem(row.guild_id, row.user_id, item);
    const missing = [];
    const pill = REALMS[row.realm + 1].pill;
    if (pill && ITEMS[pill] && have(pill) < 1) missing.push(pill);
    if (ITEMS.pha_chuong && have('pha_chuong') < 1) missing.push('pha_chuong');
    if (ITEMS.ho_mach && have('ho_mach') < 1) missing.push('ho_mach');
    for (const { items } of Object.values(pathsFrom(row.realm))) {
      for (const [item, need] of Object.entries(items)) {
        if (ITEMS[item] && have(item) < need && !missing.includes(item)) missing.push(item);
      }
    }
    const totalCores = CORE_KEYS.reduce((sum, key) => sum + have(key), 0);
    if (totalCores < quest(row.realm).cores) missing.push(coreKey(row.realm));
    if (!missing.length) return null;

    const target = missing[Math.floor(random() * missing.length)];
    const price = ITEMS[target].price ?? Math.round((ITEMS[target].sell ?? 200) * 2);
    const points = sql('SELECT points FROM members WHERE guild_id = ? AND user_id = ?').get(row.guild_id, row.user_id)?.points ?? 0;
    if (points >= price && takePoints(row.guild_id, row.user_id, price, `Cơ duyên mua ${ITEMS[target].name}`)) {
      return { points: 0, items: [receive(row, target, now)], breakthrough: { kind: 'bought', item: target, price } };
    }
    if (Object.hasOwn(FORMULAS, target) && tools.alchemy?.learn) {
      const learned = tools.alchemy.learn(row, target);
      return { points: 0, items: [], breakthrough: { kind: 'formula', item: target, formula: learned.formula, known: learned.known } };
    }
    if (random() < 0.5) {
      return { points: 0, items: [], breakthrough: { kind: 'secretKey', item: target, clue: `Bí cảnh gần đây có thể xuất hiện ${ITEMS[target].name}` } };
    }
    return { points: 0, items: [], breakthrough: { kind: 'clue', item: target, clue: `Thương nhân lang thang hoặc săn yêu thú có thể kiếm được ${ITEMS[target].name}` } };
  }

  /** Cơ duyên riêng khi đang hoạt động, người gặp nhận trọn: { points, items: [vật phẩm], master?, grant?, breakthrough? } hoặc null. */
  function find(row, chance, now) {
    if (random() >= chance * (1 + luckOf(row) * config.stats.luckFind) * luckRate(row)) return null;
    resetDay(row, now);
    if (row.finds_today >= config.find.perDay) return null;
    update(row, { finds_today: row.finds_today + 1 });
    const nearBreak = breakthroughFortune(row, now);
    if (nearBreak) return nearBreak;
    const { outcomes, counts, minPoints, maxPoints, realmBonus } = config.find;
    const outcome = pick(Object.entries(outcomes));
    if (outcome === 'stat') {
      const stat = tools.personalStatReward(row, now);
      if (stat) return { points: 0, items: [], stat };
    }
    if (outcome === 'item') {
      const count = Number(pick(Object.entries(counts)));
      return { points: 0, items: Array.from({ length: count }, () => receive(row, rollItem(), now)) };
    }
    if (outcome === 'master') {
      const { name, qi } = pick(config.masters.map((master) => [master, master.weight]));
      return { points: 0, items: [], master: name, grant: grant(row, Math.round(qi * gainRate(row, now))) };
    }
    const insight = outcome === 'insight' ? rollInsight(row) : null;
    if (insight) return { points: 0, items: [receive(row, insight, now)] };
    const points = Math.round(between(minPoints, maxPoints) * (1 + row.realm * realmBonus));
    addPoints(row.guild_id, row.user_id, points, 'Nhặt được linh thạch');
    return { points, items: [] };
  }

  return {
    methods: {
      /** Linh khí từ tin nhắn. Trả về null nếu chưa hết thời gian chờ. */
      chat(guildId, userId, now) {
        return transaction(() => {
          ensure(guildId, userId);
          const { changes } = sql(
            'UPDATE members SET last_message_at = ? WHERE guild_id = ? AND user_id = ? AND last_message_at <= ?',
          ).run(now, guildId, userId, now - config.message.cooldownMs);
          if (!changes) return null;
          const row = read(guildId, userId);
          const amount = between(config.message.minQi, config.message.maxQi) * activityRate(row, now, 'chat');
          const chances = { find: config.find.message, woe: config.woe.message };
          const result = practice(row, amount, config.technique.chatExp, chances, now);
          // Nhiệm vụ chỉ tính từ sau khi viên mãn.
          if (result.before.full) update(row, { quest_messages: row.quest_messages + 1 });
          return result;
        });
      },

      /** Linh khí cho một phút treo voice. `talk`: đang mở mic với người khác, `live`: đang live stream, `roomPeers`: số người cùng phòng voice. */
      idle(guildId, userId, rate, now, { talk = false, live = false, roomPeers = 1 } = {}) {
        return transaction(() => {
          ensure(guildId, userId);
          const row = read(guildId, userId);
          const co = coCultivateBonus(roomPeers);
          const amount = config.voice.qiPerMinute * rate * activityRate(row, now, 'voice') * (1 + co.speed);
          const chances = { find: config.find.voice * (1 + co.reward * 0.5), woe: config.woe.voice };
          if (co.peers >= 2 && willOf(row, now).used > 0) {
            const { used, at } = willOf(row, now);
            update(row, { will_used: Math.max(0, used - config.journey.coCultivate.willRegen), will_at: at });
          }
          const result = practice(row, amount, config.technique.voiceExp * (1 + co.speed), chances, now);
          if (result.before.full) {
            update(row, {
              quest_minutes: row.quest_minutes + 1,
              quest_talk: row.quest_talk + Number(talk),
              quest_live: row.quest_live + Number(live),
            });
          }
          return co.peers >= 2 ? { ...result, coCultivate: { peers: co.peers, speedBonus: co.speed } } : result;
        });
      },
    },
  };
}
