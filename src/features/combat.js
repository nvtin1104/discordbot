import { config } from '../config.js';
import { COLOR, number } from '../format.js';
import { itemLabel } from '../items.js';
import { button, option, row } from './api.js';

const time = (at) => `<t:${Math.ceil(at / 1000)}:R>`;
const mention = (id) => `<@${id}>`;

export function healthBar(left, total, size = 10) {
  const filled = Math.ceil((left / total) * size);
  return `${'🟥'.repeat(filled)}${'⬛'.repeat(size - filled)} ${number(left)}/${number(total)} HP`;
}
const percent = (value) => `${Math.round(value * 100)}%`;
/** Các viên đan đã dùng trong trận, gộp theo loại. */
export const pillsText = (used) => [...new Set(used)].map((item) => `${used.filter((other) => other === item).length} ${itemLabel(item)}`).join(', ');
export const power = ({ attack, defense, haste, dodge, guard }) =>
  `⚔️ ${number(attack)} công, 🛡️ ${number(defense)} thủ${haste ? `, 💨 ${number(Math.round(haste))} tốc đánh` : ''}${dodge ? `, 🍃 ${percent(dodge)} né` : ''}${guard ? `, 🧱 ${percent(guard)} giảm thương` : ''}`;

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
 * Tỉ thí giữa hai người.
 * `sleep(ms)` chờ giữa các lượt khi chiếu lại trận tỉ thí.
 */
export function createCombat({ store, api, sleep = pause, heaven }) {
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
      const { first, second, left, rounds, win, counted, reward, log, used } = result;
      const { renown, mind } = config;
      const people = [[from, first], [to, second]];
      const status = (hp, energy) =>
        people.map(([id, person], index) =>
          `${mention(id)}: ${healthBar(hp[index], person.hp)}\n🔹 Linh lực ${number(energy[index])}/${number(person.energy)}\n${power(person)}`,
        );
      const turnLine = ({ number: turn, side, damage, crit, dodged, pill, cure, cured, tired, skill, burned, healed, reflected, revived, reborn, shield, slow, burn }) => {
        const who = `**${turn}.** ${mention(side ? to : from)}`;
        const pillText = [cure && `dùng ${itemLabel(cure)} hồi ${number(cured)} HP`, pill && `dùng ${itemLabel(pill)}`].filter(Boolean).join(', ');
        const move = skill ? `thi triển ✨ **${skill}**` : `${tired ? 'cạn linh lực, ' : ''}ra đòn`;
        if (!damage && !dodged) return `${who} bị thiêu đốt **${number(burned)}** HP và gục ngã`;
        return [
          [`${who} ${pillText ? `${pillText}, ` : ''}${move}`, dodged ? '🍃 bị né' : `gây **${number(damage)}** sát thương${crit ? CRIT : ''}`].join(', '),
          burned && `🔥 bị đốt ${number(burned)}`,
          healed && `💚 hồi ${number(healed)}`,
          revived && `🔥 đối thủ niết bàn, hồi ${number(revived)} HP`,
          reborn && `🔥 tự niết bàn, hồi ${number(reborn)} HP`,
          reflected && `💢 bị phản ${number(reflected)}`,
          shield && `🛡️ khiên ${number(shield)}`,
          slow && '🐌 làm chậm',
          burn && '🔥 thiêu đốt',
        ].filter(Boolean).join(', ');
      };
      const final = view(
        [
          ...status(left, log.at(-1).energy),
          `Sau ${rounds} hiệp, 🏆 **${mention(win ? from : to)} chiến thắng**!`,
          ...people.flatMap(([id], index) => (used[index].length ? [`💊 ${mention(id)} đã dùng ${pillsText(used[index])}`] : [])),
          counted
            ? `Người thắng nhận **${number(reward)} linh thạch**, ${renown.sparWin} danh vọng và ${mind.sparWin} tâm tính. Người thua nhận ${renown.sparLose} danh vọng và ${mind.sparLose} tâm tính.`
            : 'Hai bạn đã đấu hôm nay rồi nên trận này không tính danh vọng và tâm tính.',
        ].join('\n\n'),
      );
      await close([...status([first.hp, second.hp], [first.energy, second.energy]), 'Trận đấu bắt đầu!'].join('\n\n'));
      const frames = battleFrames(log, config.pk.frames);
      const show = (frame) => view([...status(frame.at(-1).left, frame.at(-1).energy), frame.map(turnLine).join('\n')].join('\n\n'));
      heaven.record(guildId, win ? from : to, `⚔️ thắng ${mention(win ? to : from)} trong một trận tỉ thí`);
      // Chạy nền để không giữ các tương tác khác trong lúc chiếu.
      void replay(interaction, frames, show, final);
    },
  };
}
