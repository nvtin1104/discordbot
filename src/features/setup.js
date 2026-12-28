import { config } from '../config.js';
import { COLOR, number } from '../format.js';
import { REALMS } from '../realms.js';
import { button, fields, option, row, textInput } from './api.js';

const ADMINISTRATOR = 1n << 3n;
const MANAGE_GUILD = 1n << 5n;
const VIEW_SEND_EMBED = String((1n << 10n) | (1n << 11n) | (1n << 14n));

export const isAdmin = (interaction) =>
  Boolean(BigInt(interaction.member.permissions ?? 0) & (ADMINISTRATOR | MANAGE_GUILD));

/** Kênh chọn được trên bảng cài đặt. */
const CHANNELS = {
  bot: 'Kênh bot (dùng lệnh, báo tu luyện)',
  welcome: 'Kênh chào mừng',
  predict: 'Kênh dự đoán',
};

export function createSetup({ store, api, memberWelcome }) {
  const getChannel = (guildId, name) =>
    name === 'bot' ? store.getChannel(guildId) : store.getOption(guildId, `${name}_channel`);
  const setChannel = (guildId, name, value) =>
    name === 'bot' ? store.setChannel(guildId, value) : store.setOption(guildId, `${name}_channel`, value);

  function settingsEmbed(guildId) {
    const roles = store.getRealmRoles(guildId).map((item) => `${REALMS[item.realm].name}: <@&${item.role_id}>`);
    const { goal } = store.serverStatus(guildId, Date.now());
    const setup = getChannel(guildId, 'setup');
    const channels = Object.entries(CHANNELS).map(([name, label]) => {
      const id = getChannel(guildId, name);
      return `**${label}:** ${id ? `<#${id}>` : 'chưa đặt'}`;
    });
    return {
      color: COLOR,
      title: '⚙️ Cài đặt bot',
      description: [
        `**Kênh setup:** ${setup ? `<#${setup}>` : 'chưa có, dùng `/caidat setup`'}`,
        ...channels,
        `**Lời chào:** ${store.getOption(guildId, 'welcome_text') ?? config.welcome.text}`,
        `**Mục tiêu chuỗi máy chủ:** ${number(goal)} người điểm danh mỗi ngày`,
        `**Role mốc:** ${roles.join(', ') || 'chưa có'}`,
      ]
        .join('\n')
        .slice(0, 4000),
    };
  }

  function panel(guildId) {
    const select = (name) => {
      const id = getChannel(guildId, name);
      return row({
        type: 8,
        custom_id: `setup:${name}`,
        placeholder: CHANNELS[name],
        channel_types: [0],
        min_values: 0,
        max_values: 1,
        ...(id && { default_values: [{ id, type: 'channel' }] }),
      });
    };
    return {
      embeds: [settingsEmbed(guildId)],
      components: [
        ...Object.keys(CHANNELS).map(select),
        row(
          button('setup:text', 'Sửa lời chào', 'secondary'),
          button('setup:test', 'Xem thử lời chào', 'secondary'),
          button('setup:goal', 'Mục tiêu chuỗi', 'secondary'),
        ),
        row(button('predict:new', 'Tạo dự đoán', 'success'), button('predict:list', 'Chốt kết quả')),
      ],
      allowed_mentions: { parse: [] },
    };
  }

  /** Gửi thông báo cho quản trị ở kênh setup. Không bao giờ ném lỗi. */
  async function notify(guildId, content, components = []) {
    const channelId = getChannel(guildId, 'setup');
    if (!channelId) return;
    try {
      await api.send(channelId, { content, components, allowed_mentions: { parse: [] } });
    } catch (error) {
      console.error('Không gửi được thông báo vào kênh setup:', error);
    }
  }

  /** Vẽ lại bảng cài đặt và ghi lại ai vừa đổi gì. */
  async function changed(guildId, userId, what) {
    const channelId = getChannel(guildId, 'setup');
    const messageId = store.getOption(guildId, 'panel_message');
    if (channelId && messageId) {
      await api
        .edit(channelId, messageId, panel(guildId))
        .catch((error) => console.error('Không cập nhật được bảng cài đặt:', error));
    }
    await notify(guildId, `📝 <@${userId}> ${what}`);
  }

  async function openSetup(interaction, guild) {
    const guildId = interaction.guild_id;
    const chosen = option(interaction, 'kenh');
    await api.defer(interaction);
    const say = (content) => api.editReply(interaction, { content });
    if (chosen && !guild.canSend(chosen)) {
      await say(`Bot chưa có quyền xem và gửi tin nhắn ở <#${chosen}>.`);
      return;
    }
    const current = getChannel(guildId, 'setup');
    let channelId = chosen ?? (current && guild.hasChannel(current) ? current : null);
    try {
      if (!channelId) {
        const allow = (id) => ({ id, type: 1, allow: VIEW_SEND_EMBED, deny: '0' });
        const channel = await api.createChannel(guildId, {
          name: 'setup-bot',
          type: 0,
          topic: 'Cài đặt và thông báo của bot, chỉ dành cho quản trị',
          permission_overwrites: [
            { id: guildId, type: 0, allow: '0', deny: String(1n << 10n) },
            allow(interaction.application_id),
            allow(interaction.member.user.id),
          ],
        });
        channelId = channel.id;
      }
      store.setOption(guildId, 'setup_channel', channelId); // lưu trước để bảng hiện đúng kênh
      const message = await api.send(channelId, panel(guildId));
      store.setOption(guildId, 'panel_message', message.id);
    } catch (error) {
      store.setOption(guildId, 'setup_channel', current);
      console.error('Không tạo được kênh setup:', error);
      await say(
        'Không tạo được bảng cài đặt. Hãy cấp cho bot quyền Manage Channels, View Channels, Send Messages và Embed Links, hoặc chọn kênh có sẵn bằng `/caidat setup kenh:`.',
      );
      return;
    }
    await say(`Bảng cài đặt đã sẵn sàng ở <#${channelId}>.`);
  }

  async function adjust(interaction) {
    const guildId = interaction.guild_id;
    const target = option(interaction, 'thanhvien');
    if (interaction.data.resolved?.users?.[target]?.bot) {
      await api.whisper(interaction, 'Bot không có linh thạch.');
      return;
    }
    const change = store.adjust(guildId, target, option(interaction, 'soluong'));
    const { points } = store.getMember(guildId, target);
    const text = `${change < 0 ? 'trừ' : 'cộng'} **${number(Math.abs(change))} linh thạch** của <@${target}>, hiện có **${number(points)}**.`;
    await api.whisper(interaction, `Đã ${text}`);
    await notify(guildId, `📝 <@${interaction.member.user.id}> đã ${text}`);
  }

  return {
    getChannel,
    notify,
    changed,

    async command(interaction, guild) {
      const sub = interaction.data.options[0].name;
      if (sub === 'setup') await openSetup(interaction, guild);
      else if (sub === 'linhthach') await adjust(interaction);
      else {
        await api.reply(interaction, { embeds: [settingsEmbed(interaction.guild_id)], flags: 64 });
      }
    },

    async component(interaction, guild, action) {
      const guildId = interaction.guild_id;
      const userId = interaction.member.user.id;
      if (CHANNELS[action]) {
        const channelId = interaction.data.values[0] ?? null;
        if (channelId && !guild.canSend(channelId)) {
          await api.whisper(interaction, `Bot chưa có quyền xem và gửi tin nhắn ở <#${channelId}>.`);
          return;
        }
        setChannel(guildId, action, channelId);
        await api.update(interaction, panel(guildId));
        await notify(
          guildId,
          `📝 <@${userId}> đã đổi ${CHANNELS[action].toLowerCase()}: ${channelId ? `<#${channelId}>` : 'tắt'}`,
        );
      } else if (action === 'text') {
        await api.modal(interaction, {
          custom_id: 'setup:text',
          title: 'Lời chào thành viên mới',
          components: [
            textInput('text', 'Dùng {user} và {server} để chèn tên', {
              style: 2,
              max_length: 1000,
              value: store.getOption(guildId, 'welcome_text') ?? config.welcome.text,
            }),
          ],
        });
      } else if (action === 'goal') {
        await api.modal(interaction, {
          custom_id: 'setup:goal',
          title: 'Mục tiêu chuỗi máy chủ',
          components: [
            textInput('goal', 'Số người cần điểm danh mỗi ngày', {
              max_length: 5,
              value: String(store.serverStatus(guildId, Date.now()).goal),
            }),
          ],
        });
      } else if (action === 'test') {
        await api.reply(interaction, {
          ...memberWelcome(guildId, guild.name, userId, config.welcome.points),
          flags: 64,
        });
      }
    },

    async submit(interaction, action) {
      const guildId = interaction.guild_id;
      const values = fields(interaction);
      let what;
      if (action === 'text') {
        store.setOption(guildId, 'welcome_text', values.text.trim() || null);
        what = 'đã đổi lời chào.';
      } else {
        const goal = Number(values.goal);
        if (!Number.isInteger(goal) || goal < 1) {
          await api.whisper(interaction, 'Mục tiêu phải là số nguyên từ 1 trở lên.');
          return;
        }
        store.setOption(guildId, 'server_goal', goal);
        what = `đã đặt mục tiêu chuỗi máy chủ là ${number(goal)} người mỗi ngày.`;
      }
      await api.whisper(interaction, 'Đã lưu.');
      await changed(guildId, interaction.member.user.id, what);
    },
  };
}
