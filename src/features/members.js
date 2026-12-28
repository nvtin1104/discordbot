import { serverBonus } from '../attendance.js';
import { config } from '../config.js';
import { COLOR, number } from '../format.js';
import { option } from './api.js';

/** Các dòng thêm vào tin nhắn điểm danh: mốc chuỗi và chuỗi máy chủ. */
export function checkInLines({ milestone, server }) {
  const lines = [];
  if (milestone) lines.push(`🏅 Đạt mốc chuỗi, thưởng thêm **${number(milestone)} điểm**`);
  lines.push(
    server.done
      ? `🏠 Chuỗi máy chủ: **${number(server.streak)} ngày**, thưởng thêm **${number(server.bonus)} điểm**`
      : `🏠 Hôm nay đã có **${server.count}/${server.goal}** người điểm danh để giữ chuỗi máy chủ`,
  );
  return lines;
}

export function createMembers({ store, api }) {
  function memberWelcome(guildId, guildName, userId, gift) {
    const text = (store.getOption(guildId, 'welcome_text') ?? config.welcome.text)
      .replaceAll('{user}', () => `<@${userId}>`)
      .replaceAll('{server}', () => guildName);
    const note = gift ? `\n🎁 Tặng bạn **${number(gift)} điểm**. Dùng \`/diemdanh\` mỗi ngày để nhận thêm nhé!` : '';
    return { content: (text + note).slice(0, 2000), allowed_mentions: { users: [userId] } };
  }

  return {
    memberWelcome,

    /** Chào thành viên mới nếu quản trị đã chọn kênh chào mừng. */
    async joined(guildId, guildName, user) {
      const channelId = store.getOption(guildId, 'welcome_channel');
      if (!channelId || user.bot) return;
      const gift = store.welcome(guildId, user.id);
      await api.send(channelId, memberWelcome(guildId, guildName, user.id, gift));
    },

    /** Báo ở kênh bot khi máy chủ vừa đạt mục tiêu điểm danh. */
    async checkedIn(guildId, { server }, currentChannel) {
      if (!server.reached) return;
      await api.send(store.getChannel(guildId) ?? currentChannel, {
        content: `🏠🔥 Đủ **${number(server.goal)} người** điểm danh hôm nay! Chuỗi máy chủ: **${number(server.streak)} ngày**. Ai đã điểm danh được thưởng **${number(server.bonus)} điểm**, ai điểm danh sau vẫn được nhận.`,
      });
    },

    async serverStreak(interaction) {
      const status = store.serverStatus(interaction.guild_id, Date.now());
      const bonus = serverBonus(status.done ? status.streak : status.streak + 1);
      await api.reply(interaction, {
        embeds: [
          {
            color: COLOR,
            title: '🏠 Chuỗi điểm danh máy chủ',
            description: [
              `🔥 Chuỗi hiện tại: **${number(status.streak)} ngày**`,
              `👥 Hôm nay: **${number(status.count)}/${number(status.goal)}** người`,
              status.done
                ? `✅ Đã đạt mục tiêu, mỗi người điểm danh được thưởng **${number(bonus)} điểm**.`
                : `Đạt mục tiêu trước 0h thì mỗi người điểm danh được thưởng **${number(bonus)} điểm**.`,
            ].join('\n'),
          },
        ],
      });
    },

    async transfer(interaction) {
      const from = interaction.member.user.id;
      const to = option(interaction, 'thanhvien');
      const amount = option(interaction, 'sodiem');
      if (to === from || interaction.data.resolved?.users?.[to]?.bot) {
        await api.whisper(interaction, 'Hãy chọn một thành viên khác, không phải bot.');
        return;
      }
      if (!store.transfer(interaction.guild_id, from, to, amount)) {
        const { points } = store.getMember(interaction.guild_id, from);
        await api.whisper(interaction, `Bạn không đủ điểm, hiện có **${number(points)}**.`);
        return;
      }
      await api.reply(interaction, {
        content: `💸 <@${from}> đã chuyển **${number(amount)} điểm** cho <@${to}>.`,
        allowed_mentions: { users: [to] },
      });
    },

    async history(interaction) {
      const { guild_id: guildId, member } = interaction;
      const rows = store.history(guildId, member.user.id);
      const { points } = store.getMember(guildId, member.user.id);
      const lines = rows.map(
        ({ amount, reason, at }) =>
          `<t:${Math.floor(at / 1000)}:R> **${amount > 0 ? '+' : ''}${number(amount)}** ${reason}`,
      );
      await api.reply(interaction, {
        embeds: [
          {
            color: COLOR,
            title: '📒 Lịch sử điểm',
            description: `💰 Hiện có: **${number(points)} điểm**\n\n${lines.join('\n') || 'Chưa có gì.'}`,
          },
        ],
        flags: 64,
      });
    },
  };
}
