import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  SlashCommandBuilder,
} from 'discord.js';
import { config } from '../../config.js';
import { COLOR, number } from '../../format.js';
import { autoFinish, canStand, compare, hit, kind, payout, score, stand, startGame } from '../../rules/blackjack.js';

export const data = new SlashCommandBuilder()
  .setName('xidach')
  .setDescription('Chơi xì dách với bot bằng linh thạch')
  .addIntegerOption((option) =>
    option
      .setName('cuoc')
      .setDescription('Số linh thạch cược')
      .setRequired(true)
      .setMinValue(config.blackjack.minBet)
      .setMaxValue(config.blackjack.maxBet),
  );

export const buttonPrefix = 'xidach';

// Ván đang chơi: id -> { id, userId, bet, game, interaction, timer }
const active = new Map();

const KIND_NAMES = { 'xi-bang': 'Xì bàng', 'xi-dach': 'Xì dách', 'ngu-linh': 'Ngũ linh', bust: 'Quắc' };
const show = (cards) => cards.map((card) => `\`${card.face}${card.suit}\``).join(' ');
const summary = (cards) => KIND_NAMES[kind(cards)] ?? `${score(cards)} điểm`;

function view(hand, points, note) {
  const { game, bet, userId, id } = hand;
  const embed = new EmbedBuilder()
    .setColor(COLOR)
    .setTitle('🃏 Xì dách')
    .setDescription(`<@${userId}> cược **${number(bet)} linh thạch**`)
    .addFields(
      { name: `Bài của bạn (${summary(game.player)})`, value: show(game.player) },
      game.over
        ? { name: `Nhà cái (${summary(game.dealer)})`, value: show(game.dealer) }
        : { name: 'Nhà cái', value: `${show(game.dealer.slice(0, 1))} \`??\`` },
    );
  if (!game.over) {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`${buttonPrefix}:hit:${id}`).setLabel('Rút').setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`${buttonPrefix}:stand:${id}`)
        .setLabel(canStand(game) ? 'Dằn' : 'Dằn (cần đủ 16)')
        .setStyle(ButtonStyle.Success)
        .setDisabled(!canStand(game)),
    );
    return { embeds: [embed], components: [row] };
  }
  embed.addFields({ name: 'Kết quả', value: `${note}\n💎 Linh thạch hiện có: **${number(points)}**` });
  return { embeds: [embed], components: [] };
}

/** Trả thưởng nếu ván đã xong, rồi dựng nội dung tin nhắn. */
function render(store, hand) {
  clearTimeout(hand.timer);
  const { game, bet, guildId, userId } = hand;
  if (!game.over) {
    hand.timer = setTimeout(() => onTimeout(store, hand), config.blackjack.timeoutMs);
    return view(hand);
  }
  active.delete(hand.id);
  const total = payout(game.player, game.dealer, bet);
  const settled = store.settleHand(hand.id, total);
  const notes = {
    win: `🎉 Bạn thắng, lãi **${number(total - bet)} linh thạch**!`,
    tie: `🤝 Hòa, bạn nhận lại **${number(total)}** trong **${number(bet)} linh thạch** cược.`,
    lose: `😢 Bạn thua **${number(bet)} linh thạch**.`,
  };
  const note = settled ? notes[compare(game.player, game.dealer)] : 'Ván này đã được hoàn cược trước đó.';
  return view(hand, store.getMember(guildId, userId).points, note);
}

async function onTimeout(store, hand) {
  try {
    autoFinish(hand.game);
    await hand.interaction.editReply(render(store, hand));
  } catch (error) {
    console.error('Lỗi khi kết thúc ván xì dách hết giờ:', error);
  }
}

export async function execute(interaction, { store }, deck) {
  const { id, guildId, user } = interaction;
  const bet = interaction.options.getInteger('cuoc', true);
  const status = store.openHand(id, guildId, user.id, bet);
  if (status !== 'ok') {
    const content =
      status === 'busy'
        ? 'Bạn đang có một ván chưa xong.'
        : `Bạn không đủ linh thạch, hiện có **${number(store.getMember(guildId, user.id).points)}**. Mỗi ngày hoạt động lần đầu được tự điểm danh nhận thêm.`;
    await interaction.reply({ content, flags: MessageFlags.Ephemeral });
    return;
  }

  const hand = { id, guildId, userId: user.id, bet, game: startGame(deck), interaction, timer: null };
  active.set(id, hand);
  try {
    await interaction.reply(render(store, hand));
  } catch (error) {
    // Người chơi không thấy bài thì hoàn cược. Ván đã trả thưởng thì lệnh này không làm gì.
    clearTimeout(hand.timer);
    active.delete(id);
    store.settleHand(id, bet);
    throw error;
  }
}

export async function button(interaction, { store }) {
  const [, action, id] = interaction.customId.split(':');
  const hand = active.get(id);
  if (!hand) {
    // Ván cũ từ trước khi bot khởi động lại.
    await interaction.reply({ content: 'Ván này đã kết thúc hoặc đã được hoàn cược.', flags: MessageFlags.Ephemeral });
    return;
  }
  if (hand.userId !== interaction.user.id) {
    await interaction.reply({ content: 'Đây không phải ván của bạn.', flags: MessageFlags.Ephemeral });
    return;
  }
  if (action === 'hit') hit(hand.game);
  else stand(hand.game);
  hand.interaction = interaction;
  await interaction.update(render(store, hand));
}
