import { config } from '../../config.js';
import { vietnamDay } from '../../rules/attendance.js';
import { fight, fighter } from '../../rules/combat.js';
import { ITEMS, pillFor } from '../../rules/items.js';

/** Ra trận với đan mang theo, và tỉ thí giữa hai người. */
export function createDuel(tools) {
  const {
    read, random, takeItem, takePoints, sql, addMind, ensure, addPoints, update, addRenown, transaction, resetDay, bagOf,
  } = tools;

  /** Người ra trận kèm đan hồi linh lực và hồi HP mang theo, phẩm cao dùng trước. */
  function battler(row, now) {
    const { maxPills, maxHeals, energy, energyRealm } = config.combat;
    const bag = bagOf(row.guild_id, row.user_id);
    const carry = (base, max) =>
      bag
        .filter(({ item }) => ITEMS[item].base === base)
        .toReversed()
        .flatMap(({ item, count }) => Array(Math.min(count, max)).fill(item))
        .slice(0, max);
    const rate = 1 + (row.realm * energyRealm) / energy; // linh lực tối đa tăng theo cảnh giới thì đan cũng vậy
    return {
      ...fighter(row, now),
      pills: carry('hoi_linh', maxPills).map((item) => ({ item, energy: pillFor(item, row.realm).energy * rate })),
      heals: carry('hoi_huyet', maxHeals).map((item) => ({ item, heal: pillFor(item, row.realm).heal })),
    };
  }

  /** Trừ các viên đan đã dùng trong trận. */
  const spendPills = (row, used) => used.forEach((item) => takeItem(row.guild_id, row.user_id, item));

  return {
    battler, spendPills,
    methods: {
      /** Tỉ lệ thắng ước tính (0-1) của người thứ nhất nếu tỉ thí lúc này, nhờ đánh thử nhiều trận. Không tốn đan và không đổi gì. */
      sparOdds(guildId, firstId, secondId, now) {
        const [first, second] = transaction(() => [firstId, secondId].map((id) => battler(read(guildId, id), now)));
        const { oddsRuns } = config.pk;
        let wins = 0;
        for (let i = 0; i < oddsRuns; i += 1) wins += Number(fight(first, second, Math.random).win);
        return wins / oddsRuns;
      },

      /** Tỉ thí giữa hai người đã đồng ý: { status: 'wait' | 'poor' (`userId` không đủ linh thạch cược) | 'ok', ... }. `win` là người thứ nhất thắng.
       * `counted`: trận đầu trong ngày của cặp này. `paid`: từng người có được danh vọng, tâm tính và thuần thục không, mỗi người chỉ vài trận mỗi ngày.
       * `bet`: linh thạch mỗi bên đặt cược, người thắng lấy hết. Không cược thì không ai được hay mất linh thạch. */
      spar(guildId, firstId, secondId, now, bet = 0) {
        return transaction(() => {
          const people = [firstId, secondId].map((id) => {
            ensure(guildId, id);
            return read(guildId, id);
          });
          const busy = people.find((row) => row.pk_at > now);
          if (busy) return { status: 'wait', userId: busy.user_id, at: busy.pk_at };
          if (bet) {
            const poor = [firstId, secondId].find((id) => sql('SELECT points FROM members WHERE guild_id = ? AND user_id = ?').get(guildId, id).points < bet);
            if (poor) return { status: 'poor', userId: poor };
            for (const id of [firstId, secondId]) takePoints(guildId, id, bet, 'Cược tỉ thí');
          }
          const [first, second] = people.map((row) => battler(row, now));
          const battle = { status: 'ok', first, second, ...fight(first, second, random) };
          people.forEach((row, index) => spendPills(row, battle.used[index]));
          const day = vietnamDay(now);
          const { changes } = sql(`
            INSERT INTO pk_pairs (guild_id, first_id, second_id, day) VALUES (?, ?, ?, ?)
            ON CONFLICT (guild_id, first_id, second_id) DO UPDATE SET day = excluded.day WHERE day <> excluded.day
          `).run(guildId, ...[firstId, secondId].sort(), day);
          const counted = changes > 0;
          const { waitMs, perDay, winExp, loseExp, affection } = config.pk;
          const paid = [];
          for (const [index, row] of people.entries()) {
            const won = battle.win === (index === 0);
            resetDay(row, now);
            paid[index] = counted && row.spars_today < perDay;
            update(row, {
              pk_at: now + waitMs,
              pk_wins: row.pk_wins + Number(won),
              pk_losses: row.pk_losses + Number(!won),
              spars_today: row.spars_today + Number(paid[index]),
            });
            if (paid[index]) {
              addRenown(row, config.renown[won ? 'sparWin' : 'sparLose']);
              addMind(row, config.mind[won ? 'sparWin' : 'sparLose']);
              tools.talents.train(row, won ? winExp : loseExp);
            }
          }
          if (bet) addPoints(guildId, battle.win ? firstId : secondId, bet * 2, 'Thắng cược tỉ thí');
          // Tỉ thí là giao hữu: chỉ thêm thân thiết, cừu hận chỉ đến từ đánh nhau, cướp hoặc đột kích.
          if (counted) tools.npcs?.addUserRelation?.(guildId, firstId, secondId, { affection });
          return { ...battle, counted, paid, bet };
        });
      },
    },
  };
}
