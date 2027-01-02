import { config } from '../../config.js';
import { attributeBonus } from '../../rules/attributes.js';
import { luckOf } from '../../rules/physiques.js';
import { REALMS, costRate, progressOf, realmCost, speed } from '../../rules/realms.js';
import { worldRate } from '../../rules/world.js';

/** Linh khí: hệ số nhận, cộng, trừ và thưởng khi lên tầng. */
export function createQi(tools) {
  const { sql, addPoints, getWorld, update, getBoost, resetDay } = tools;

  const gainRate = (row, now, source) =>
    speed(row, now, source) * (getBoost(row.guild_id, now)?.rate ?? 1) * (tools.omenOf(row.guild_id, now)?.qi ?? 1) * worldRate(getWorld(row.guild_id).level);
  /** Hệ số linh khí của tin nhắn và voice, cảnh giới càng cao càng nhiều. */
  const activityRate = (row, now, source) => gainRate(row, now, source) * config.activity.realmQi ** row.realm;

  /** Trọng số chia cơ duyên. */
  const luckWeight = (row) => (1 + luckOf(row) * config.drop.luckWeight + row.realm * config.drop.realmWeight) * (1 + attributeBonus(row, 'fortuneRate'));

  /** Thưởng linh thạch cho các tầng vừa đạt lần đầu trong cảnh giới. */
  function rewardTiers(row) {
    const { tier } = progressOf(row);
    if (tier <= row.best_tier) return 0;
    const reward = (tier - row.best_tier) * config.realm.tierPoints * (row.realm + 1);
    update(row, { best_tier: tier });
    addPoints(row.guild_id, row.user_id, reward, `Lên ${REALMS[row.realm].name} tầng ${tier}`);
    return reward;
  }

  /** Cộng linh khí cho một người và cho thế giới. Chỉ gọi bên trong transaction, sau ensure(). */
  function grant(row, amount) {
    const before = progressOf(row);
    update(row, { qi: row.qi + amount, earned_today: row.earned_today + amount });
    if (!row.an_the) {
      sql(
        'INSERT INTO worlds (guild_id, qi) VALUES (?, ?) ON CONFLICT (guild_id) DO UPDATE SET qi = qi + excluded.qi',
      ).run(row.guild_id, amount);
    }
    return { realm: row.realm, amount, before, after: progressOf(row), reward: rewardTiers(row) };
  }

  /**
   * Số linh khí thật sự mất nếu bị trừ `amount`, không tụt cảnh giới. Mỗi ngày mất tối đa một phần cảnh giới và một phần
   * linh khí đã nhận trong ngày, để cảnh giới cao không mất nhiều hơn kiếm được.
   */
  function lossOf(row, amount, now) {
    resetDay(row, now);
    const { maxLostShare, maxLostEarned } = config.woe;
    const most = Math.min(Math.round(realmCost(row.realm, costRate(row)) * maxLostShare), Math.round(row.earned_today * maxLostEarned));
    return Math.min(Math.round(amount * (1 - attributeBonus(row, 'lossReduction'))), Math.max(0, most - row.lost_today), row.qi);
  }

  /** Trừ linh khí trong giới hạn của lossOf. Trả về số đã mất. */
  function takeQi(row, amount, now) {
    const lost = lossOf(row, amount, now);
    if (lost) update(row, { qi: row.qi - lost, lost_today: row.lost_today + lost });
    return lost;
  }

  /** Trừ linh khí theo phần của cả cảnh giới. Trả về số đã mất. */
  const loseQi = (row, share, now) => takeQi(row, realmCost(row.realm, costRate(row)) * share, now);

  return {
    gainRate, activityRate, luckWeight, rewardTiers, grant, lossOf, takeQi, loseQi,
  };
}
