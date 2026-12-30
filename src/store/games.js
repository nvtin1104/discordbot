const SCHEMA = `
  CREATE TABLE IF NOT EXISTS hands (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    bet INTEGER NOT NULL,
    UNIQUE (guild_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS games (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    state TEXT NOT NULL,
    deadline INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS stakes (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    game_id TEXT NOT NULL,
    amount INTEGER NOT NULL,
    PRIMARY KEY (guild_id, user_id)
  );
`;

/** Ván chơi đang mở: xì dách với nhà cái và các ván nhiều người. Cược được giữ tới khi trả thưởng hoặc hoàn. */
export function createGameStore(tools) {
  const { sql, transaction, db, addPoints, takePoints } = tools;
  db.exec(SCHEMA);

  const parseGame = (row) => row && { ...row, state: JSON.parse(row.state) };

  function stake(gameId, guildId, userId, amount, reason) {
    if (sql('SELECT 1 FROM stakes WHERE guild_id = ? AND user_id = ?').get(guildId, userId)) return 'busy';
    if (!takePoints(guildId, userId, amount, reason)) return 'poor';
    sql('INSERT INTO stakes (guild_id, user_id, game_id, amount) VALUES (?, ?, ?, ?)').run(
      guildId,
      userId,
      gameId,
      amount,
    );
    return 'ok';
  }

  return {
    /** Trừ cược và tạo ván: 'ok', 'busy' (đang có ván) hoặc 'poor' (thiếu linh thạch). */
    openHand(id, guildId, userId, bet) {
      return transaction(() => {
        if (sql('SELECT 1 FROM hands WHERE guild_id = ? AND user_id = ?').get(guildId, userId)) return 'busy';
        if (!takePoints(guildId, userId, bet, 'Cược xì dách')) return 'poor';
        sql('INSERT INTO hands (id, guild_id, user_id, bet) VALUES (?, ?, ?, ?)').run(id, guildId, userId, bet);
        return 'ok';
      });
    },

    /** Xóa ván và trả thưởng. Trả về false nếu ván đã được xử lý trước đó. */
    settleHand(id, payout) {
      return transaction(() => {
        const hand = sql('DELETE FROM hands WHERE id = ? RETURNING guild_id, user_id').get(id);
        if (!hand) return false;
        addPoints(hand.guild_id, hand.user_id, payout, 'Trả thưởng xì dách');
        return true;
      });
    },

    /** Hoàn cược các ván dở từ lần chạy trước. Trả về số ván. */
    refundOpenHands() {
      return transaction(() => {
        const hands = sql('SELECT guild_id, user_id, bet FROM hands').all();
        for (const hand of hands) addPoints(hand.guild_id, hand.user_id, hand.bet, 'Hoàn cược');
        sql('DELETE FROM hands').run();
        return hands.length;
      });
    },

    /** Trò chơi có kết quả ngay: trừ cược rồi cộng `payout` (đã gồm tiền cược). False nếu thiếu linh thạch. */
    play(guildId, userId, bet, payout, name) {
      return transaction(() => {
        if (!takePoints(guildId, userId, bet, `Cược ${name}`)) return false;
        addPoints(guildId, userId, payout, `Trả thưởng ${name}`);
        return true;
      });
    },

    /** Tạo ván nhiều người và trừ cược người mở: 'ok', 'busy' hoặc 'poor'. */
    openGame({ id, guildId, kind, state, deadline, userId, bet }) {
      return transaction(() => {
        const status = stake(id, guildId, userId, bet, 'Cược ván nhóm');
        if (status !== 'ok') return status;
        sql('INSERT INTO games (id, guild_id, kind, state, deadline) VALUES (?, ?, ?, ?, ?)').run(
          id,
          guildId,
          kind,
          JSON.stringify(state),
          deadline,
        );
        return 'ok';
      });
    },

    getGame: (id) => parseGame(sql('SELECT * FROM games WHERE id = ?').get(id)) ?? null,

    saveGame(id, state, deadline) {
      sql('UPDATE games SET state = ?, deadline = ? WHERE id = ?').run(JSON.stringify(state), deadline, id);
    },

    joinGame(id, guildId, userId, bet) {
      return transaction(() => stake(id, guildId, userId, bet, 'Cược ván nhóm'));
    },

    /** Hoàn cược cho một người rời ván. */
    leaveGame(id, userId) {
      return transaction(() => {
        const row = sql('DELETE FROM stakes WHERE game_id = ? AND user_id = ? RETURNING guild_id, amount').get(
          id,
          userId,
        );
        if (row) addPoints(row.guild_id, userId, row.amount, 'Hoàn cược');
        return Boolean(row);
      });
    },

    /** Xóa ván và trả thưởng theo { userId: linh thạch }, hoặc hoàn cược mọi người nếu không truyền payouts. */
    finishGame(id, payouts = null) {
      return transaction(() => {
        const game = sql('DELETE FROM games WHERE id = ? RETURNING guild_id').get(id);
        if (!game) return false;
        for (const row of sql('SELECT user_id, amount FROM stakes WHERE game_id = ?').all(id)) {
          const amount = payouts ? (payouts[row.user_id] ?? 0) : row.amount;
          addPoints(game.guild_id, row.user_id, amount, payouts ? 'Trả thưởng ván nhóm' : 'Hoàn cược');
        }
        sql('DELETE FROM stakes WHERE game_id = ?').run(id);
        return true;
      });
    },

    dueGames: (now) => sql('SELECT * FROM games WHERE deadline <= ?').all(now).map(parseGame),
  };
}
