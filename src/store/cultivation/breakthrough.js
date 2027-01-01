import { config } from '../../config.js';
import { CORE_KEYS } from '../../rules/items.js';
import { focusOf } from '../../rules/powers.js';
import {
  REALMS,
  breakthroughChance,
  breakthroughLoss,
  costRate,
  pathGain,
  pathsFrom,
  progressOf,
  quest,
  realmCost,
} from '../../rules/realms.js';

const DAY_MS = 86_400_000;

/** Điều kiện đột phá và đột phá. */
export function createBreakthrough(tools) {
  const {
    sql, read, random, takeItem, addMind, rewardTiers, learnPower, ensure, update, addPoints, addRenown, transaction,
    countItem, tryFortune,
  } = tools;

  /** Mọi điều kiện đột phá của một người, dùng cho cả hiển thị lẫn kiểm tra. `joinedAt` là lúc vào máy chủ. */
  function requirements(row, now, joinedAt) {
    const progress = progressOf(row);
    if (row.realm === REALMS.length - 1) return { max: true, progress, row };
    const need = quest(row.realm);
    const pill = REALMS[row.realm + 1].pill;
    const brewedPill = sql('SELECT successes FROM formulas WHERE guild_id = ? AND user_id = ? AND formula = ?')
      .get(row.guild_id, row.user_id, pill)?.successes ?? 0;
    const has = {
      messages: row.quest_messages,
      minutes: row.quest_minutes,
      talk: row.quest_talk,
      live: row.quest_live,
      days: joinedAt ? Math.max(0, Math.floor((now - joinedAt) / DAY_MS)) : 0,
      cores: CORE_KEYS.reduce((sum, key) => sum + countItem(row.guild_id, row.user_id, key), 0),
      brews: brewedPill,
      pill: countItem(row.guild_id, row.user_id, pill),
    };
    const activities = ['messages', 'minutes', 'talk', 'live'].filter((key) => has[key] >= need[key]).length;
    const waiting = row.retry_at > now;
    const common =
      progress.full && !waiting && has.pill > 0 && ['days', 'cores', 'brews'].every((key) => has[key] >= need[key]);
    const cost = realmCost(row.realm, costRate(row));
    const paths = Object.fromEntries(
      Object.entries(pathsFrom(row.realm)).map(([key, path]) => {
        const qi = Math.round(cost * path.qi);
        const wanted = need.activities + path.activities;
        const items = Object.entries(path.items).map(([item, count]) => ({ item, count, has: countItem(row.guild_id, row.user_id, item) }));
        return [
          key,
          {
            qi,
            activities: wanted,
            items,
            gain: pathGain(row, key),
            chance: breakthroughChance(row, key),
            ready: common && row.qi >= qi && activities >= wanted && items.every(({ has: owned, count }) => owned >= count),
          },
        ];
      }),
    );
    return { max: false, row, progress, need, has, pill, activities, waiting, paths, focus: focusOf(row, now, joinedAt), loss: breakthroughLoss(row) };
  }

  return {
    methods: {
      requirements: (guildId, userId, now, joinedAt) =>
        transaction(() => requirements(read(guildId, userId), now, joinedAt)),

      /** Thử đột phá theo một cấp trong pathsFrom(cảnh giới hiện tại). Trả về { status: 'blocked' | 'fail' | 'success', ... }. */
      breakthrough(guildId, userId, path, now, joinedAt) {
        return transaction(() => {
          ensure(guildId, userId);
          const row = read(guildId, userId);
          const needs = requirements(row, now, joinedAt);
          if (needs.max || !Object.hasOwn(needs.paths, path) || !needs.paths[path].ready) return { status: 'blocked' };
          const { items, qi, gain } = needs.paths[path];
          takeItem(guildId, userId, needs.pill);
          if (random() >= needs.paths[path].chance) {
            for (const { item, count } of items) {
              if (config.breakthrough.lostItems.includes(item)) takeItem(guildId, userId, item, count);
            }
            const lost = Math.min(needs.loss, row.qi);
            update(row, {
              qi: row.qi - lost,
              fails: row.fails + 1,
              retry_at: now + config.breakthrough.waitMs,
              boost: 0,
              guard: 0,
            });
            addMind(row, config.mind.breakthrough);
            return { status: 'fail', lost, mind: config.mind.breakthrough, realm: row.realm, chance: breakthroughChance(row, path) };
          }
          let remainCores = needs.need.cores;
          for (const key of CORE_KEYS) {
            if (remainCores <= 0) break;
            const take = Math.min(remainCores, countItem(guildId, userId, key));
            if (take > 0) {
              takeItem(guildId, userId, key, take);
              remainCores -= take;
            }
          }
          for (const { item, count } of items) takeItem(guildId, userId, item, count);
          const table = pathsFrom(row.realm);
          const realm = row.realm + 1;
          const graded = REALMS[realm].paths;
          update(row, {
            realm,
            qi: row.qi - qi,
            best_tier: 1,
            quest_messages: 0,
            quest_minutes: 0,
            quest_talk: 0,
            quest_live: 0,
            fails: 0,
            boost: 0,
            potential: row.potential + table[path].potential,
            dao_speed: row.dao_speed + gain.speed,
            dao_hp: row.dao_hp + gain.hp,
            dao_attack: row.dao_attack + gain.attack,
            dao_defense: row.dao_defense + gain.defense,
            ...(graded && { [graded]: Object.keys(table).indexOf(path) + 1 }),
          });
          const points = config.breakthrough.points * realm;
          addPoints(guildId, userId, points, `Đột phá ${REALMS[realm].name}`);
          const reward = points + rewardTiers(row);
          const power = learnPower(row, realm, needs.focus);
          const renown = config.renown.breakthrough * realm;
          addRenown(row, renown);
          tools.autoMergeCores?.(row);
          const offer = tryFortune(row, table[path].fortune, now);
          return { status: 'success', offer, renown, realm, reward, path: table[path], graded: Boolean(graded), power, progress: progressOf(row) };
        });
      },
    },
  };
}
