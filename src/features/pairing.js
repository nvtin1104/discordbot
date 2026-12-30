import { COLOR, number } from '../format.js';
import { BOND } from '../rules/npc.js';
import { button, option, row } from './api.js';

const time = (at) => `<t:${Math.ceil(at / 1000)}:R>`;
const mention = (id) => `<@${id}>`;
const TITLE = '☯️ Song tu';

/** Hai người chơi cùng vận công tu luyện. Người được mời phải bấm đồng ý. */
export function createPairing({ store, api, heaven, report }) {
  const problem = ({ status, userId }) =>
    status === 'off' ? 'Người này không nhận lời mời song tu.' : `${mention(userId)} hôm nay đã song tu rồi, mai hãy tiếp tục.`;

  return {
    async invite(interaction) {
      const { guild_id: guildId, member } = interaction;
      const from = member.user.id;
      const to = option(interaction, 'daohuu');
      if (to === from || interaction.data.resolved?.users?.[to]?.bot) {
        await api.whisper(interaction, 'Hãy chọn một thành viên khác, không phải bot. Muốn tu luyện cùng NPC thì dùng `/npc`.');
        return;
      }
      const check = store.canPair(guildId, from, to, Date.now());
      if (check.status !== 'ok') {
        await api.whisper(interaction, problem(check));
        return;
      }
      const expires = Date.now() + BOND.dual.answerMs;
      const id = `${from}:${to}:${expires}`;
      await api.reply(interaction, {
        content: mention(to),
        embeds: [
          {
            color: COLOR,
            title: TITLE,
            description: `${mention(from)} mời ${mention(to)} cùng ngồi thiền vận công, cả hai đều nhận linh khí. Mỗi người mỗi ngày ${BOND.dual.perDay} lần.\nĐiểm tương tác hiện tại: **${store.closeness(guildId, from, to)}**, càng cao càng được nhiều linh khí.\nLời mời hết hạn ${time(expires)}. Không muốn nhận lời mời thì tắt ở \`/hoso\`, mục Tính cách & quan hệ.`,
          },
        ],
        components: [row(button(`songtu:yes:${id}`, 'Đồng ý', 'success'), button(`songtu:no:${id}`, 'Từ chối', 'secondary'))],
        allowed_mentions: { users: [to] },
      });
    },

    async answer(interaction, action, from, to, expires) {
      const { guild_id: guildId, member, channel_id: channelId } = interaction;
      const userId = member.user.id;
      const now = Date.now();
      const close = (text) => api.update(interaction, { content: '', embeds: [{ color: COLOR, title: TITLE, description: text }], components: [] });
      if (!(Number(expires) >= now)) {
        await close('Lời mời này đã hết hạn.');
        return;
      }
      if (action === 'no' && (userId === to || userId === from)) {
        await close(userId === to ? `${mention(to)} đã từ chối.` : `${mention(from)} đã rút lời mời.`);
        return;
      }
      if (userId !== to || action !== 'yes') {
        await api.whisper(interaction, 'Lời mời này không dành cho bạn.');
        return;
      }
      const result = store.pair(guildId, from, to, now);
      if (result.status !== 'ok') {
        await api.whisper(interaction, problem(result));
        return;
      }
      const [mine, theirs] = result.grants;
      await close(
        `Linh khí hai người tuần hoàn không dứt, khí tức hòa làm một.\n${mention(from)} nhận **${number(mine.amount)} linh khí**.\n${mention(to)} nhận **${number(theirs.amount)} linh khí**.\nĐiểm tương tác +${result.change}, hiện là **${result.points}**.`,
      );
      heaven.record(guildId, from, `☯️ cùng ${mention(to)} song tu`);
      await report(guildId, from, mine, channelId);
      await report(guildId, to, theirs, channelId);
    },
  };
}
