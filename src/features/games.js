import { randomInt } from 'node:crypto';
import { config } from '../config.js';
import { COLOR, number } from '../format.js';
import {
  autoFinishTable,
  compare,
  kind,
  payout,
  score,
  startTable,
  tableHit,
  tableStand,
  tieRefund,
} from '../games/blackjack.js';
import { button, option, row } from './api.js';
import { ANIMALS, SIDES } from './commands.js';

const DICE = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
const KIND_NAMES = { 'xi-bang': 'Xì bàng', 'xi-dach': 'Xì dách', 'ngu-linh': 'Ngũ linh', bust: 'Quắc' };
const MOVES = { bua: '🔨 Búa', bao: '📄 Bao', keo: '✂️ Kéo' };
const BEATS = { bua: 'keo', bao: 'bua', keo: 'bao' };
const ENDED = 'Ván này đã kết thúc hoặc đã được hoàn cược.';

const show = (cards) => cards.map((card) => `\`${card.face}${card.suit}\``).join(' ');
const summary = (cards) => KIND_NAMES[kind(cards)] ?? `${score(cards)} điểm`;
const mention = (id) => `<@${id}>`;

export const rollDice = () => [randomInt(6), randomInt(6), randomInt(6)];

/** Tổng nhận lại (gồm cược). Ba con giống nhau thì nhà cái ăn cả hai cửa. */
export function taixiuPayout(dice, side, bet) {
  const total = dice.reduce((sum, die) => sum + die + 1, 0);
  const triple = dice.every((die) => die === dice[0]);
  return !triple && (total >= 11 ? 'tai' : 'xiu') === side ? bet * 2 : 0;
}

export function baucuaPayout(dice, animal, bet) {
  const hits = dice.filter((die) => Object.keys(ANIMALS)[die] === animal).length;
  return hits ? bet * (hits + 1) : 0;
}

export function createGames({ store, api, roll = rollDice, newDeck = () => undefined }) {
  async function refuse(interaction, status) {
    const { points } = store.getMember(interaction.guild_id, interaction.member.user.id);
    await api.whisper(
      interaction,
      status === 'busy'
        ? 'Bạn đang ở trong một ván nhóm chưa xong.'
        : `Bạn không đủ linh thạch, hiện có **${number(points)}**. Mỗi ngày hoạt động lần đầu được tự điểm danh nhận thêm.`,
    );
  }

  /** Lưu ván kèm token mới nhất, để còn sửa được tin nhắn khi hết giờ. */
  function save(game, interaction, timeoutMs) {
    if (interaction) game.state.token = interaction.token;
    store.saveGame(game.id, game.state, Date.now() + timeoutMs);
  }

  async function open(interaction, gameKind, bet, state, render, timeoutMs) {
    const { id, guild_id: guildId, application_id: app, token } = interaction;
    const game = { id, guild_id: guildId, kind: gameKind, state: { ...state, bet, app, token } };
    const status = store.openGame({
      id,
      guildId,
      kind: gameKind,
      state: game.state,
      deadline: Date.now() + timeoutMs,
      userId: interaction.member.user.id,
      bet,
    });
    if (status !== 'ok') {
      await refuse(interaction, status);
      return;
    }
    try {
      await api.reply(interaction, render(game));
    } catch (error) {
      store.finishGame(id); // không ai thấy ván thì hoàn cược
      throw error;
    }
  }

  // ----- Xúc xắc -----

  async function dice(interaction, title, bet, describe) {
    const result = roll();
    const { payout: total, text } = describe(result);
    const guildId = interaction.guild_id;
    const userId = interaction.member.user.id;
    if (!store.play(guildId, userId, bet, total, title.toLowerCase())) {
      await refuse(interaction, 'poor');
      return;
    }
    const { points } = store.getMember(guildId, userId);
    await api.reply(interaction, {
      embeds: [
        {
          color: COLOR,
          title: `🎲 ${title}`,
          description: [
            text,
            total
              ? `🎉 ${mention(userId)} thắng, lãi **${number(total - bet)} linh thạch**!`
              : `😢 ${mention(userId)} thua **${number(bet)} linh thạch**.`,
            `💎 Linh thạch hiện có: **${number(points)}**`,
          ].join('\n'),
        },
      ],
    });
  }

  function taixiu(interaction) {
    const side = option(interaction, 'cua');
    const bet = option(interaction, 'cuoc');
    return dice(interaction, 'Tài xỉu', bet, (result) => {
      const total = result.reduce((sum, die) => sum + die + 1, 0);
      const triple = result.every((die) => die === result[0]);
      const name = triple ? 'Bộ ba, nhà cái ăn' : total >= 11 ? 'Tài' : 'Xỉu';
      return {
        payout: taixiuPayout(result, side, bet),
        text: `Đặt **${SIDES[side]}**, cược **${number(bet)}**\n# ${result.map((die) => DICE[die]).join(' ')}\n**${total}: ${name}**`,
      };
    });
  }

  function baucua(interaction) {
    const animal = option(interaction, 'con');
    const bet = option(interaction, 'cuoc');
    return dice(interaction, 'Bầu cua', bet, (result) => ({
      payout: baucuaPayout(result, animal, bet),
      text: `Đặt **${ANIMALS[animal]}**, cược **${number(bet)}**\n### ${result.map((die) => Object.values(ANIMALS)[die]).join(' | ')}`,
    }));
  }

  // ----- Oẳn tù tì -----

  function duelView({ id, state }, result) {
    const line = (userId) => {
      const move = state.moves[userId];
      if (result && move) return `${mention(userId)}: ${MOVES[move]}`;
      return `${mention(userId)}: ${move ? '✅ đã chọn' : '⏳ chưa chọn'}`;
    };
    return {
      content: result ? '' : `${mention(state.rival)}, bạn được thách đấu!`,
      embeds: [
        {
          color: COLOR,
          title: '✊ Oẳn tù tì',
          description: [
            `Mỗi người cược **${number(state.bet)} linh thạch**, người thắng lấy hết.`,
            line(state.host),
            line(state.rival),
            ...(result ? [`\n${result}`] : ['\nĐối thủ chọn là nhận lời, lúc đó mới bị trừ linh thạch cược.']),
          ].join('\n'),
        },
      ],
      components: result
        ? []
        : [
            row(
              ...Object.entries(MOVES).map(([move, label]) => button(`duel:${move}:${id}`, label)),
              button(`duel:quit:${id}`, 'Từ chối / Hủy', 'danger'),
            ),
          ],
      allowed_mentions: { users: result ? [] : [state.rival] },
    };
  }

  async function duel(interaction) {
    const host = interaction.member.user.id;
    const rival = option(interaction, 'doithu');
    if (rival === host || interaction.data.resolved?.users?.[rival]?.bot) {
      await api.whisper(interaction, 'Hãy chọn một thành viên khác, không phải bot.');
      return;
    }
    await open(
      interaction,
      'duel',
      option(interaction, 'cuoc'),
      { host, rival, moves: {} },
      duelView,
      config.duel.timeoutMs,
    );
  }

  async function duelPress(interaction, action, game) {
    const { state } = game;
    const userId = interaction.member.user.id;
    if (userId !== state.host && userId !== state.rival) {
      await api.whisper(interaction, 'Bạn không ở trong ván này.');
      return;
    }
    if (state.moves[userId]) {
      await api.whisper(interaction, 'Bạn đã chọn rồi, hãy chờ đối thủ.');
      return;
    }
    if (action === 'quit') {
      store.finishGame(game.id);
      await api.update(interaction, duelView(game, `🚫 ${mention(userId)} không chơi nữa, cược đã được hoàn.`));
      return;
    }
    if (!MOVES[action]) return;
    if (userId === state.rival) {
      const status = store.joinGame(game.id, game.guild_id, userId, state.bet);
      if (status !== 'ok') {
        await refuse(interaction, status);
        return;
      }
    }
    state.moves[userId] = action;
    const [mine, theirs] = [state.moves[state.host], state.moves[state.rival]];
    if (!mine || !theirs) {
      save(game, interaction, config.duel.timeoutMs);
      await api.update(interaction, duelView(game));
      return;
    }
    if (mine === theirs) {
      const refund = tieRefund(state.bet);
      store.finishGame(game.id, { [state.host]: refund, [state.rival]: refund });
      await api.update(
        interaction,
        duelView(game, `🤝 Hòa, mỗi người nhận lại **${number(refund)}** trong **${number(state.bet)} linh thạch** cược.`),
      );
      return;
    }
    const winner = BEATS[mine] === theirs ? state.host : state.rival;
    store.finishGame(game.id, { [winner]: state.bet * 2 });
    await api.update(
      interaction,
      duelView(game, `🎉 ${mention(winner)} thắng, lãi **${number(state.bet)} linh thạch**!`),
    );
  }

  // ----- Bàn xì dách -----

  function lobbyView({ id, state }, note) {
    const { players, invited, host, bet } = state;
    const waiting = invited.filter((userId) => !players.includes(userId));
    const calling = !note && waiting.length;
    return {
      content: calling ? `${waiting.map(mention).join(' ')} được mời vào bàn xì dách!` : '',
      embeds: [
        {
          color: COLOR,
          title: '🃏 Bàn xì dách',
          description: [
            `${mention(host)} mở bàn, mỗi người cược **${number(bet)} linh thạch** và đấu với nhà cái.`,
            `**Người chơi (${players.length}/${config.table.maxPlayers}):** ${players.map(mention).join(', ')}`,
            note ?? 'Ai cũng vào được. Chủ bàn bấm Bắt đầu, hoặc bàn tự bắt đầu sau 2 phút nếu có từ 2 người.',
          ].join('\n'),
        },
      ],
      components: note
        ? []
        : [
            row(
              button(`table:join:${id}`, 'Tham gia', 'success', players.length >= config.table.maxPlayers),
              button(`table:leave:${id}`, 'Rời bàn', 'secondary'),
              button(`table:start:${id}`, 'Bắt đầu', 'primary', players.length < 2),
            ),
          ],
      allowed_mentions: { users: calling ? waiting : [] },
    };
  }

  const RESULTS = { win: '🎉 thắng', tie: '🤝 hòa', lose: '😢 thua' };

  /** Lưu bàn đang chơi, hoặc trả thưởng nếu đã xong, rồi dựng nội dung tin nhắn. */
  function playView(game, interaction) {
    const { id, state } = game;
    const { table, bet } = state;
    let settled = true;
    if (table.over) {
      const payouts = Object.fromEntries(
        table.hands.map((hand) => [hand.id, payout(hand.cards, table.dealer, bet)]),
      );
      settled = store.finishGame(id, payouts);
    } else {
      save(game, interaction, config.table.timeoutMs);
    }
    const lines = table.hands.map((hand) => {
      const cards = `${mention(hand.id)}: ${show(hand.cards)} (${summary(hand.cards)})`;
      if (!table.over) return `${hand.done ? '✅' : '⏳'} ${cards}`;
      const change = payout(hand.cards, table.dealer, bet) - bet;
      const amount = change ? ` **${change > 0 ? '+' : ''}${number(change)}**` : '';
      return `${cards} ${RESULTS[compare(hand.cards, table.dealer)]}${amount}`;
    });
    const dealer = table.over
      ? `${show(table.dealer)} (${summary(table.dealer)})`
      : `${show(table.dealer.slice(0, 1))} \`??\``;
    return {
      content: '',
      embeds: [
        {
          color: COLOR,
          title: '🃏 Bàn xì dách',
          description: [
            `Cược **${number(bet)} linh thạch** mỗi người`,
            `**Nhà cái:** ${dealer}`,
            '',
            ...lines,
            ...(settled ? [] : [ENDED]),
          ].join('\n'),
        },
      ],
      components: table.over
        ? []
        : [row(button(`table:hit:${id}`, 'Rút'), button(`table:stand:${id}`, 'Dằn (từ 16)', 'success'))],
      allowed_mentions: { parse: [] },
    };
  }

  function start(game, interaction) {
    game.state.table = startTable(game.state.players, newDeck());
    return playView(game, interaction);
  }

  async function openTable(interaction) {
    const host = interaction.member.user.id;
    const invited = ['moi1', 'moi2', 'moi3']
      .map((name) => option(interaction, name))
      .filter((id) => id && id !== host && !interaction.data.resolved?.users?.[id]?.bot);
    await open(
      interaction,
      'table',
      option(interaction, 'cuoc'),
      { host, players: [host], invited: [...new Set(invited)], table: null },
      lobbyView,
      config.table.timeoutMs,
    );
  }

  async function lobbyPress(interaction, action, game) {
    const { state } = game;
    const userId = interaction.member.user.id;
    const inside = state.players.includes(userId);
    if (action === 'join') {
      if (inside || state.players.length >= config.table.maxPlayers) {
        await api.whisper(interaction, inside ? 'Bạn đã ở trong bàn rồi.' : 'Bàn đã đủ người.');
        return;
      }
      const status = store.joinGame(game.id, game.guild_id, userId, state.bet);
      if (status !== 'ok') {
        await refuse(interaction, status);
        return;
      }
      state.players.push(userId);
    } else if (!inside) {
      await api.whisper(interaction, 'Bạn chưa vào bàn này.');
      return;
    } else if (action === 'leave') {
      if (userId === state.host) {
        store.finishGame(game.id);
        await api.update(interaction, lobbyView(game, '🚫 Chủ bàn đã rời, mọi người được hoàn cược.'));
        return;
      }
      store.leaveGame(game.id, userId);
      state.players = state.players.filter((id) => id !== userId);
    } else {
      if (action !== 'start' || userId !== state.host || state.players.length < 2) {
        await api.whisper(interaction, 'Chỉ chủ bàn được bắt đầu, khi có từ 2 người.');
        return;
      }
      await api.update(interaction, start(game, interaction));
      return;
    }
    // Giữ nguyên hạn chờ, để người vào ra liên tục không kéo dài bàn mãi.
    state.token = interaction.token;
    store.saveGame(game.id, state, game.deadline);
    await api.update(interaction, lobbyView(game));
  }

  async function tablePress(interaction, action, game) {
    const { table } = game.state;
    if (!table) {
      await lobbyPress(interaction, action, game);
      return;
    }
    const hand = table.hands.find((item) => item.id === interaction.member.user.id);
    if (!hand || hand.done || !['hit', 'stand'].includes(action)) {
      await api.whisper(interaction, hand ? 'Bạn đã xong lượt, hãy chờ người khác.' : 'Bạn không ở trong bàn này.');
      return;
    }
    if (action === 'hit') tableHit(table, hand);
    else if (!tableStand(table, hand)) {
      await api.whisper(interaction, `Bạn mới có ${score(hand.cards)} điểm, cần đủ 16 mới được dằn.`);
      return;
    }
    await api.update(interaction, playView(game, interaction));
  }

  /** Kết thúc một ván hết giờ, trả về nội dung mới của tin nhắn. */
  function expire(game) {
    if (game.kind === 'table' && game.state.table) {
      autoFinishTable(game.state.table);
      return playView(game);
    }
    if (game.kind === 'table' && game.state.players.length >= 2) return start(game);
    store.finishGame(game.id);
    const note = '⌛ Hết giờ chờ, cược đã được hoàn.';
    return game.kind === 'table' ? lobbyView(game, note) : duelView(game, note);
  }

  return {
    taixiu,
    baucua,
    duel,
    openTable,

    async press(interaction, [gameKind, action, id]) {
      const game = store.getGame(id);
      if (!game || game.kind !== gameKind) {
        await api.whisper(interaction, ENDED);
        return;
      }
      await (gameKind === 'duel' ? duelPress : tablePress)(interaction, action, game);
    },

    async tick(now) {
      for (const { id } of store.dueGames(now)) {
        // Đọc lại vì có thể ai đó vừa bấm nút trong lúc chờ ván trước.
        const game = store.getGame(id);
        if (!game || game.deadline > now) continue;
        const { app, token } = game.state;
        try {
          await api.editReply({ application_id: app, token }, expire(game));
        } catch (error) {
          console.error('Không cập nhật được ván nhóm hết giờ:', error);
        }
      }
    },
  };
}
