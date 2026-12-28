/** Chọn kênh để gửi thông báo. Kênh nào không gửi được thì thử kênh kế tiếp. */
export function createChannels({ store, api }) {
  /** Trả về { channelId, messageId }, hoặc null nếu không có kênh nào. Mọi kênh đều lỗi thì ném lỗi cuối. */
  async function sendFirst(candidates, data) {
    const channels = [...new Set(candidates)].filter(Boolean);
    for (const [index, channelId] of channels.entries()) {
      try {
        const message = await api.send(channelId, data);
        return { channelId, messageId: message?.id ?? null };
      } catch (error) {
        if (index === channels.length - 1) throw error;
      }
    }
    return null;
  }

  const noticeChannel = (guildId) => store.getOption(guildId, 'notice_channel');
  return {
    noticeChannel,
    /** Tin riêng của một người: kênh đang chat, rồi kênh bot. */
    sendNear: (guildId, chatChannel, data) => sendFirst([chatChannel, store.getChannel(guildId)], data),
    /** Tin chung: kênh thông báo, rồi kênh bot, rồi kênh đang chat. */
    broadcast: (guildId, chatChannel, data) =>
      sendFirst([noticeChannel(guildId), store.getChannel(guildId), chatChannel], data),
    /** Sự kiện nhóm: kênh thông báo. Chưa đặt thì kênh đang chat, rồi kênh bot. */
    sendEvent: (guildId, chatChannel, data) =>
      sendFirst([noticeChannel(guildId), chatChannel, store.getChannel(guildId)], data),
  };
}
