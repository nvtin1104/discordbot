/**
 * Gọi Discord bằng dữ liệu thô, dùng chung cho bản Node và Cloudflare.
 * `request(method, path, body)` trả về JSON của Discord, hoặc null nếu không có nội dung.
 */
export function createApi(request) {
  const callback = ({ id, token }, type, data) =>
    request('POST', `/interactions/${id}/${token}/callback`, { type, data });
  const original = ({ application_id: app, token }) => `/webhooks/${app}/${token}/messages/@original`;
  return {
    send: (channelId, data) => request('POST', `/channels/${channelId}/messages`, data),
    listMessages: (channelId, limit = 25) => request('GET', `/channels/${channelId}/messages?limit=${limit}`),
    edit: (channelId, messageId, data) => request('PATCH', `/channels/${channelId}/messages/${messageId}`, data),
    remove: (channelId, messageId) => request('DELETE', `/channels/${channelId}/messages/${messageId}`),
    typing: (channelId) => request('POST', `/channels/${channelId}/typing`),
    createChannel: (guildId, data) => request('POST', `/guilds/${guildId}/channels`, data),

    reply: (interaction, data) => callback(interaction, 4, data),
    whisper: (interaction, content) => callback(interaction, 4, whisper(content)),
    /** Báo "đang xử lý", sau đó gọi editReply. */
    defer: (interaction) => callback(interaction, 5, { flags: EPHEMERAL }),
    /** Sửa tin nhắn chứa nút vừa bấm. */
    update: (interaction, data) => callback(interaction, 7, data),
    modal: (interaction, data) => callback(interaction, 9, data),
    editReply: (interaction, data) => request('PATCH', original(interaction), data),
    followUp: (interaction, content) =>
      request('POST', `/webhooks/${interaction.application_id}/${interaction.token}`, whisper(content)),
  };
}

/** Cờ của Discord: chỉ người bấm thấy tin. */
export const EPHEMERAL = 64;
export const whisper = (content) => ({ content, flags: EPHEMERAL, allowed_mentions: { parse: [] } });

const STYLE = { primary: 1, secondary: 2, success: 3, danger: 4 };
export const button = (customId, label, style = 'primary', disabled = false) => ({
  type: 2,
  custom_id: customId,
  label,
  style: STYLE[style],
  disabled,
});
export const row = (...components) => ({ type: 1, components });
export const textInput = (customId, label, extra = {}) =>
  row({ type: 4, custom_id: customId, label, style: 1, required: true, ...extra });

/** Ảnh đại diện từ dữ liệu người dùng thô của Discord. */
export function avatarUrl({ id, avatar }) {
  const base = 'https://cdn.discordapp.com';
  return avatar
    ? `${base}/avatars/${id}/${avatar}.webp`
    : `${base}/embed/avatars/${/^\d+$/.test(id) ? (BigInt(id) >> 22n) % 6n : 0}.png`;
}

export const option = (interaction, name) =>
  (interaction.data.options?.[0]?.options ?? interaction.data.options)?.find((item) => item.name === name)?.value;

/** Giá trị các ô trong modal: { custom_id: value }. */
export const fields = (interaction) =>
  Object.fromEntries(
    interaction.data.components.flatMap((line) => line.components).map((item) => [item.custom_id, item.value]),
  );
