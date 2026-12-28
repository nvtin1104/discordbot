import { config } from '../config.js';
import { COLOR, number } from '../format.js';
import { ITEMS, itemLabel } from '../items.js';
import { button, option, row } from './api.js';
import { lootText } from './cultivation.js';

const EPHEMERAL = 64;
const time = (at) => `<t:${Math.ceil(at / 1000)}:R>`;
const mention = (id) => `<@${id}>`;

function healthBar(left, total, size = 10) {
  const filled = Math.ceil((left / total) * size);
  return `${'🟥'.repeat(filled)}${'⬛'.repeat(size - filled)} ${number(left)}/${number(total)} HP`;
}
const power = ({ attack, defense, haste }) =>
  `⚔️ ${number(attack)} công, 🛡️ ${number(defense)} thủ${haste ? `, 💨 ${number(Math.round(haste))} tốc đánh` : ''}`;

const CRIT = ' 💥 chí mạng';
const pause = (ms) => new Promise((resolve) => void setTimeout(resolve, ms));

/** Cắt nhật ký trận đấu thành tối đa `size` đoạn, mỗi đoạn là một lần sửa tin. */
export function battleFrames(log, size) {
  const step = Math.ceil(log.length / size);
  const frames = [];
  for (let i = 0; i < log.length; i += step) frames.push(log.slice(i, i + step).map((turn, index) => ({ ...turn, number: i + index + 1 })));
  return frames;
}

/**
 * Săn yêu thú và tỉ thí. `report` báo khi linh khí nhận được giúp lên tầng.
 * `sleep(ms)` chờ giữa các lượt khi chiếu lại trận tỉ thí.
 */
export function createCombat({ store, api, report, sleep = pause }) {
  /** Chiếu trận đấu từng lượt rồi hiện kết quả. Thưởng đã được lưu từ trước. */
  async function replay(interaction, frames, view, final) {
    try {
      for (const frame of frames) {
        await sleep(config.pk.frameMs);
        await api.editReply(interaction, view(frame));
      }
      await sleep(config.pk.frameMs);
    } catch (error) {
      console.error('Không chiếu hết được trận tỉ thí:', error);
    }
    await api.editReply(interaction, final).catch((error) => console.error('Không hiện được kết quả tỉ thí:', error));
  }

  return {
    async hunt(interaction) {
      const { guild_id: guildId, channel_id: channelId, member } = interaction;
      const userId = member.user.id;
      const result = store.hunt(guildId, userId, option(interaction, 'loai'), Date.now());
      if (result.status === 'charm') {
        const { charm } = result;
        await api.reply(interaction, {
          content: `Muốn tìm yêu thú này phải có **1 ${itemLabel(charm)}** (${number(ITEMS[charm].price)} linh thạch), mỗi lần săn tốn 1 lá.`,
          components: [row(...[1, 5, 10].map((n) => button(`shop:more:${charm}:${n}`, `Mua ${n} lá`, 'secondary')))],
          flags: EPHEMERAL,
        });
        return;
      }
      if (result.status === 'miss') {
        await api.reply(interaction, {
          embeds: [
            {
              color: COLOR,
              title: '🌫️ Không tìm thấy yêu thú',
              description: `${mention(userId)} theo ${itemLabel(result.charm)} đi khắp núi rừng mà không thấy dấu vết nào. Lá bùa đã cháy hết.\nHôm nay còn ${result.huntsLeft} lần săn.`,
            },
          ],
        });
        return;
      }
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
          ...(result.loot ? [`🎁 Yêu Vương rơi ra ${lootText(result.loot)}.`] : []),
          ...(result.exotic ? [`🎁 Yêu Vương rơi ra ${lootText(result.exotic)}.`] : []),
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
      const view = (text) => ({
        content: '',
        embeds: [{ color: COLOR, title: '⚔️ Tỉ thí', description: text }],
        components: [],
      });
      const close = (text) => api.update(interaction, view(text));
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
      const { first, second, left, rounds, win, counted, reward, log } = result;
      const { winScore, loseScore } = config.pk;
      const status = (hp) => [
        `${mention(from)}: ${healthBar(hp[0], first.hp)}\n${power(first)}`,
        `${mention(to)}: ${healthBar(hp[1], second.hp)}\n${power(second)}`,
      ];
      const turnLine = ({ number: turn, side, damage, crit, skill, burned, healed, shield, slow, burn }) => {
        const who = `**${turn}.** ${mention(side ? to : from)}`;
        if (!damage) return `${who} bị thiêu đốt **${number(burned)}** HP và gục ngã`;
        return [
          `${who} ${skill ? `thi triển ✨ **${skill}**` : 'ra đòn'}, gây **${number(damage)}** sát thương${crit ? CRIT : ''}`,
          burned && `🔥 bị đốt ${number(burned)}`,
          healed && `💚 hồi ${number(healed)}`,
          shield && `🛡️ khiên ${number(shield)}`,
          slow && '🐌 làm chậm',
          burn && '🔥 thiêu đốt',
        ].filter(Boolean).join(', ');
      };
      const final = view(
        [
          ...status(left),
          `Sau ${rounds} hiệp, 🏆 **${mention(win ? from : to)} chiến thắng**!`,
          counted
            ? `Người thắng nhận **${number(reward)} linh thạch** và ${winScore} điểm tỉ thí, người thua được ${loseScore} điểm.`
            : 'Hai bạn đã đấu hôm nay rồi nên trận này không tính điểm tỉ thí.',
        ].join('\n\n'),
      );
      await close([...status([first.hp, second.hp]), 'Trận đấu bắt đầu!'].join('\n\n'));
      const frames = battleFrames(log, config.pk.frames);
      const show = (frame) => view([...status(frame.at(-1).left), frame.map(turnLine).join('\n')].join('\n\n'));
      // Chạy nền để không giữ các tương tác khác trong lúc chiếu.
      void replay(interaction, frames, show, final);
    },
  };
}
