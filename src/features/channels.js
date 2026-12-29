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
  const heavenChannel = (guildId) => store.getOption(guildId, 'heaven_channel');
  /** Nơi báo sự kiện và tin chung: kênh Thiên Đạo, chưa đặt thì kênh thông báo. */
  const newsChannel = (guildId) => heavenChannel(guildId) ?? noticeChannel(guildId);
  return {
    newsChannel,
    heavenChannel,
    /**
     * Xóa tin của người nhắn ở kênh thông báo, vì quyền kênh không chặn được Administrator.
     * Chỉ làm khi kênh đã khóa chat với @everyone, để chọn nhầm kênh chat thì không mất tin.
     * Trả về true nếu kênh chỉ để thông báo, khi đó tin không được tính linh khí. Không bao giờ ném lỗi.
     */
    async keepClean(guildId, channelId, messageId, locked) {
      const used = [store.getChannel(guildId), store.getOption(guildId, 'setup_channel')];
      if (!locked || channelId !== noticeChannel(guildId) || used.includes(channelId)) return false;
      try {
        await api.remove(channelId, messageId);
      } catch (error) {
        console.error('Không xóa được tin ở kênh thông báo, bot cần quyền Manage Messages:', error);
      }
      return true;
    },
    /** Tin riêng của một người: kênh đang chat, rồi kênh bot. */
    sendNear: (guildId, chatChannel, data) => sendFirst([chatChannel, store.getChannel(guildId)], data),
    /** Chuyện tự diễn ra khi tu luyện: kênh Thiên Đạo, rồi kênh đang chat, rồi kênh bot. */
    sendHeaven: (guildId, chatChannel, data) =>
      sendFirst([heavenChannel(guildId), chatChannel, store.getChannel(guildId)], data),
    /** Tin chung: kênh Thiên Đạo, kênh thông báo, rồi kênh bot, rồi kênh đang chat. */
    broadcast: (guildId, chatChannel, data) =>
      sendFirst([heavenChannel(guildId), noticeChannel(guildId), store.getChannel(guildId), chatChannel], data),
    /** Sự kiện nhóm: kênh Thiên Đạo, kênh thông báo. Chưa đặt thì kênh đang chat, rồi kênh bot. */
    sendEvent: (guildId, chatChannel, data) =>
      sendFirst([heavenChannel(guildId), noticeChannel(guildId), chatChannel, store.getChannel(guildId)], data),
  };
}
