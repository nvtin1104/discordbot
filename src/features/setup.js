import { config } from '../config.js';
import { COLOR, number } from '../format.js';
import { REALMS } from '../rules/realms.js';
import { button, fields, option, row, textInput } from './api.js';

const ADMINISTRATOR = 1n << 3n;
const MANAGE_GUILD = 1n << 5n;
const VIEW_SEND_EMBED = String((1n << 10n) | (1n << 11n) | (1n << 14n));

export const isAdmin = (interaction) =>
  Boolean(BigInt(interaction.member.permissions ?? 0) & (ADMINISTRATOR | MANAGE_GUILD));

/** Kênh chọn được trên bảng cài đặt. */
const CHANNELS = {
  bot: 'Kênh bot (dùng lệnh, chơi game)',
  notice: 'Kênh thông báo (dùng khi chưa có Thiên Đạo)',
  welcome: 'Kênh chào mừng',
  predict: 'Kênh dự đoán (chưa đặt thì ở kênh bot)',
  heaven: 'Kênh Thiên Đạo (sự kiện, đột phá, mọi chuyện tu luyện)',
};
/** Bảng chỉ đủ chỗ cho 4 ô chọn kênh, kênh Thiên Đạo đặt bằng `/caidat thiendao`. */
const ON_PANEL = Object.keys(CHANNELS).filter((name) => name !== 'heaven');

const OFF = /^(tắt|bỏ|không|mặc định|)$/i;

export function createSetup({ store, api, memberWelcome }) {
  const getChannel = (guildId, name) =>
    name === 'bot' ? store.getChannel(guildId) : store.getOption(guildId, `${name}_channel`);
  const setChannel = (guildId, name, value) =>
    name === 'bot' ? store.setChannel(guildId, value) : store.setOption(guildId, `${name}_channel`, value);

  /** Nơi đăng dự đoán: kênh dự đoán, chưa đặt thì kênh bot. */
  const predictChannel = (guildId) => getChannel(guildId, 'predict') ?? getChannel(guildId, 'bot');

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
        ...ON_PANEL.map(select),
        row(
          button('setup:text', 'Sửa lời chào', 'secondary'),
          button('setup:test', 'Xem thử lời chào', 'secondary'),
          button('setup:goal', 'Mục tiêu chuỗi', 'secondary'),
          button('predict:new', 'Tạo dự đoán', 'success'),
          button('predict:list', 'Chốt kết quả'),
        ), // Discord cho tối đa 5 hàng, 4 hàng trên là ô chọn kênh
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

  /** Mở kênh Thiên Đạo: dùng kênh có sẵn, hoặc tạo kênh mới chỉ bot được nhắn. */
  async function openHeaven(interaction, guild) {
    const guildId = interaction.guild_id;
    const chosen = option(interaction, 'kenh');
    await api.defer(interaction);
    const say = (content) => api.editReply(interaction, { content, allowed_mentions: { parse: [] } });
    const done = async (value, text) => {
      setChannel(guildId, 'heaven', value);
      await say(text);
      await changed(guildId, interaction.member.user.id, `đã đổi kênh Thiên Đạo: ${value ? `<#${value}>` : 'tắt'}`);
    };
    if (option(interaction, 'tat')) {
      await done(null, 'Đã tắt kênh Thiên Đạo, sự kiện và tin chung về kênh thông báo, chuyện tu luyện báo ở kênh đang chat. Nhật ký vẫn xem được ở `/thiendao`.');
      return;
    }
    if (chosen && !guild.canSend(chosen)) {
      await say(`Bot chưa có quyền xem và gửi tin nhắn ở <#${chosen}>.`);
      return;
    }
    const current = getChannel(guildId, 'heaven');
    if (!chosen && current && guild.hasChannel(current)) {
      await say(`Kênh Thiên Đạo đang là <#${current}>. Muốn đổi thì chọn kênh khác ở mục \`kenh\`.`);
      return;
    }
    let channelId = chosen;
    if (!channelId) {
      try {
        const channel = await api.createChannel(guildId, {
          name: 'thien-dao',
          type: 0,
          topic: 'Thiên Đạo báo sự kiện và ghi lại chuyện tu luyện của mọi người',
          permission_overwrites: [
            { id: guildId, type: 0, allow: '0', deny: String(1n << 11n) },
            { id: interaction.application_id, type: 1, allow: VIEW_SEND_EMBED, deny: '0' },
          ],
        });
        channelId = channel.id;
      } catch (error) {
        console.error('Không tạo được kênh Thiên Đạo:', error);
        await say('Không tạo được kênh. Hãy cấp cho bot quyền Manage Channels, hoặc chọn kênh có sẵn bằng `/caidat thiendao kenh:`.');
        return;
      }
    }
    await done(channelId, `Từ giờ sự kiện, tin chung và mọi chuyện tu luyện được đăng vào <#${channelId}>.`);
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

  /** Đọc mục tiêu chuỗi, null nếu sai. */
  function parseGoal(text) {
    const goal = Number(String(text).replace(/\s*người.*$/i, ''));
    return Number.isInteger(goal) && goal >= 1 && goal <= 99_999 ? goal : null;
  }

  /**
   * Kiểm tra một thay đổi cài đặt do AI soạn, chưa lưu gì. Trả về { error }, hoặc
   * { value, before, after, save } với `value` là giá trị đã chuẩn hóa, dùng gọi lại được.
   */
  function planSetting(guildId, guild, { name, value: raw, realm }) {
    const text = String(raw ?? '').trim();
    const off = OFF.test(text);
    if (Object.hasOwn(CHANNELS, name)) {
      const value = off ? null : guild.findChannel(text);
      if (!off && !value) return { error: `Không tìm thấy kênh chữ "${text.slice(0, 100)}". Hãy tag kênh bằng dấu #.` };
      if (value && !guild.canSend(value)) return { error: `Bot chưa có quyền xem và gửi tin nhắn ở <#${value}>.` };
      const show = (id) => (id ? `<#${id}>` : 'tắt');
      return {
        value: value ?? 'tắt',
        label: CHANNELS[name],
        before: show(getChannel(guildId, name)),
        after: show(value),
        save: () => setChannel(guildId, name, value),
      };
    }
    if (name === 'text') {
      if (text.length > 1000) return { error: 'Lời chào tối đa 1000 ký tự.' };
      return {
        value: text,
        label: 'Lời chào',
        before: store.getOption(guildId, 'welcome_text') ?? config.welcome.text,
        after: off ? config.welcome.text : text,
        save: () => store.setOption(guildId, 'welcome_text', off ? null : text),
      };
    }
    if (name === 'goal') {
      const value = parseGoal(text);
      if (!value) return { error: 'Mục tiêu phải là số nguyên từ 1 trở lên.' };
      return {
        value,
        label: 'Mục tiêu chuỗi máy chủ',
        before: `${number(store.serverStatus(guildId, Date.now()).goal)} người mỗi ngày`,
        after: `${number(value)} người mỗi ngày`,
        save: () => store.setOption(guildId, 'server_goal', value),
      };
    }
    if (name === 'role') {
      if (!REALMS[realm]) return { error: 'Hãy nói rõ role mốc dành cho cảnh giới nào.' };
      const value = off ? null : guild.findRole(text);
      if (!off && !value) return { error: `Không tìm thấy role "${text.slice(0, 100)}". Hãy tag role đó.` };
      const problem = value && guild.roleProblem(value);
      if (problem) return { error: problem };
      const show = (id) => (id ? `<@&${id}>` : 'không có');
      return {
        value: value ?? 'tắt',
        label: `Role mốc ${REALMS[realm].name}`,
        before: show(store.getRealmRoles(guildId).find((item) => item.realm === realm)?.role_id),
        after: show(value),
        save: () => (value ? store.setRealmRole(guildId, realm, value) : store.removeRealmRole(guildId, realm)),
      };
    }
    return { error: 'AI không đổi được cài đặt này.' };
  }

  return {
    predictChannel,
    notify,
    changed,
    planSetting,

    async command(interaction, guild) {
      const sub = interaction.data.options[0].name;
      if (sub === 'setup') await openSetup(interaction, guild);
      else if (sub === 'linhthach') await adjust(interaction);
      else if (sub === 'thiendao') await openHeaven(interaction, guild);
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
        const goal = parseGoal(values.goal);
        if (!goal) {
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
