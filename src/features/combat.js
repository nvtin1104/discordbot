import { config } from '../config.js';
import { COLOR, number } from '../format.js';
import { itemLabel } from '../items.js';
import { button, option, row } from './api.js';

const time = (at) => `<t:${Math.ceil(at / 1000)}:R>`;
const mention = (id) => `<@${id}>`;

function healthBar(left, total, size = 10) {
  const filled = Math.ceil((left / total) * size);
  return `${'🟥'.repeat(filled)}${'⬛'.repeat(size - filled)} ${number(left)}/${number(total)} HP`;
}
const power = ({ attack, defense }) => `⚔️ ${number(attack)} công, 🛡️ ${number(defense)} thủ`;

/** Săn yêu thú và tỉ thí. `report` báo khi linh khí nhận được giúp lên tầng. */
export function createCombat({ store, api, report }) {
  return {
    async hunt(interaction) {
      const { guild_id: guildId, channel_id: channelId, member } = interaction;
      const userId = member.user.id;
      const result = store.hunt(guildId, userId, option(interaction, 'loai'), Date.now());
      if (result.status !== 'ok') {
        await api.whisper(
          interaction,
          result.status === 'limit'
            ? `Hôm nay bạn đã săn đủ ${config.hunt.perDay} lần, mai hãy quay lại.`
            : `Bạn đang hồi sức, săn tiếp được ${time(result.at)}.`,
        );
        return;
      }
      const { me, enemy, left, rounds, win } = result;
      const lines = [
        `${mention(userId)} gặp **${enemy.name}** (${power(enemy)})`,
        `\nBạn: ${healthBar(left[0], me.hp)}`,
        `Yêu thú: ${healthBar(left[1], enemy.hp)}`,
        `Đánh ${rounds} hiệp.\n`,
      ];
      if (win) {
        const cores = result.cores ? `, **${result.cores} ${itemLabel('yeu_dan')}**` : '';
        lines.push(
          `🎉 Thắng! Nhận **${number(result.points)} linh thạch**, **${number(result.grant.amount)} linh khí**${cores} và **${result.kills} điểm săn yêu**.`,
        );
      } else {
        lines.push('😵 Bạn thua và phải rút lui. Hãy tăng chỉ số ở `/hoso` hoặc chọn yêu thú yếu hơn.');
      }
      lines.push(`Hôm nay còn ${result.huntsLeft} lần săn.`);
      await api.reply(interaction, {
        embeds: [{ color: COLOR, title: win ? '🐺 Săn yêu thành công' : '🐺 Săn yêu thất bại', description: lines.join('\n') }],
      });
      if (result.grant) await report(guildId, userId, result.grant, channelId);
    },

    async challenge(interaction) {
      const from = interaction.member.user.id;
      const to = option(interaction, 'doithu');
      if (to === from || interaction.data.resolved?.users?.[to]?.bot) {
        await api.whisper(interaction, 'Hãy chọn một thành viên khác, không phải bot.');
        return;
      }
      const expires = Date.now() + config.pk.answerMs;
      const id = `${from}:${to}:${expires}`;
      await api.reply(interaction, {
        content: mention(to),
        embeds: [
          {
            color: COLOR,
            title: '⚔️ Lời mời tỉ thí',
            description: `${mention(from)} muốn tỉ thí với ${mention(to)}. Không ai mất linh thạch.\nLời mời hết hạn ${time(expires)}.`,
          },
        ],
        components: [row(button(`pk:yes:${id}`, 'Nhận lời', 'success'), button(`pk:no:${id}`, 'Từ chối', 'secondary'))],
        allowed_mentions: { users: [to] },
      });
    },

    async answer(interaction, action, from, to, expires) {
      const { guild_id: guildId, member } = interaction;
      const userId = member.user.id;
      const now = Date.now();
      const close = (text) =>
        api.update(interaction, {
          content: '',
          embeds: [{ color: COLOR, title: '⚔️ Tỉ thí', description: text }],
          components: [],
        });
      if (Number(expires) < now) {
        await close('Lời mời này đã hết hạn.');
        return;
      }
      if (action === 'no' && (userId === to || userId === from)) {
        await close(userId === to ? `${mention(to)} đã từ chối.` : `${mention(from)} đã rút lời mời.`);
        return;
      }
      if (userId !== to) {
        await api.whisper(interaction, 'Lời mời này không dành cho bạn.');
        return;
      }
      const result = store.spar(guildId, from, to, now);
      if (result.status === 'wait') {
        await api.whisper(interaction, `${mention(result.userId)} vừa tỉ thí xong, đấu tiếp được ${time(result.at)}.`);
        return;
      }
      const { first, second, left, rounds, win, counted, reward } = result;
      const { winScore, loseScore } = config.pk;
      await close(
        [
          `${mention(from)}: ${healthBar(left[0], first.hp)}\n${power(first)}`,
          `${mention(to)}: ${healthBar(left[1], second.hp)}\n${power(second)}`,
          `Sau ${rounds} hiệp, 🏆 **${mention(win ? from : to)} chiến thắng**!`,
          counted
            ? `Người thắng nhận **${number(reward)} linh thạch** và ${winScore} điểm tỉ thí, người thua được ${loseScore} điểm.`
            : 'Hai bạn đã đấu hôm nay rồi nên trận này không tính điểm tỉ thí.',
        ].join('\n\n'),
      );
    },
  };
}
