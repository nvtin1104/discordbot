import { COLOR } from '../format.js';
import { button, row } from './api.js';

const EPHEMERAL = 64;
const MAX_TEXT = 300;

/**
 * Thiên Đạo ghi lại mọi chuyện: mỗi chuyện một dòng trong nhật ký, và đăng ra kênh Thiên Đạo nếu quản trị đã chọn.
 */
export function createChronicle({ store, api, channels }) {
  const { heavenChannel, sendHeaven } = channels;
  const record = (guildId, userId, text) =>
    store.record(guildId, userId, text.replaceAll(/\s+/g, ' ').trim().slice(0, MAX_TEXT), Date.now());

  function view(guildId, userId, scope, page) {
    const mine = scope === 'me';
    const { rows, more } = store.chronicle(guildId, mine ? userId : null, page);
    const lines = rows.map(({ user_id: who, text, at }) => `<t:${Math.floor(at / 1000)}:R> ${who && !mine ? `<@${who}> ` : ''}${text}`);
    while (lines.join('\n').length > 3900) lines.pop();
    const channel = heavenChannel(guildId);
    return {
      embeds: [
        {
          color: COLOR,
          title: `📜 Thiên Đạo${mine ? ': chuyện của bạn' : ''}`,
          description: lines.join('\n') || 'Thiên Đạo chưa ghi lại chuyện gì.',
          footer: { text: `Trang ${page + 1}${channel ? '' : '. Quản trị dùng /caidat thiendao để mở kênh Thiên Đạo'}` },
        },
      ],
      components: [
        row(
          button(`thiendao:all:0`, 'Cả máy chủ', mine ? 'secondary' : 'primary'),
          button(`thiendao:me:0:x`, 'Của tôi', mine ? 'primary' : 'secondary'),
          button(`thiendao:${scope}:${Math.max(0, page - 1)}:new`, 'Mới hơn', 'secondary', page === 0),
          button(`thiendao:${scope}:${page + 1}:old`, 'Cũ hơn', 'secondary', !more),
        ),
      ],
      allowed_mentions: { parse: [] },
    };
  }

  return {
    record,
    /** Ghi lại và đăng `data` ra kênh Thiên Đạo, chưa có kênh đó thì kênh đang chat hoặc kênh bot. Trả về như channels.js. */
    tell(guildId, userId, text, data, chatChannel) {
      record(guildId, userId, text);
      return sendHeaven(guildId, chatChannel, data);
    },
    /** Ghi lại chuyện đã được báo ở chỗ khác, và chép một dòng ra kênh Thiên Đạo nếu có. Không bao giờ ném lỗi. */
    async note(guildId, userId, text, from = null) {
      record(guildId, userId, text);
      const channelId = heavenChannel(guildId);
      if (!channelId || channelId === from) return;
      await api
        .send(channelId, { content: `${userId ? `<@${userId}> ` : ''}${text}`.slice(0, 1900), allowed_mentions: { parse: [] } })
        .catch((error) => console.error('Không gửi được vào kênh Thiên Đạo:', error));
    },

    async open(interaction) {
      await api.reply(interaction, { ...view(interaction.guild_id, interaction.member.user.id, 'all', 0), flags: EPHEMERAL });
    },
    async act(interaction, scope, page) {
      const at = Number(page);
      await api.update(
        interaction,
        view(interaction.guild_id, interaction.member.user.id, scope === 'me' ? 'me' : 'all', Number.isInteger(at) && at > 0 ? at : 0),
      );
    },
  };
}
