/**
 * ID kênh bot nếu lệnh đang được gọi sai chỗ, hoặc null nếu được phép.
 * Kiểm tra trong bot vì quyền kênh của Discord không chặn được Administrator.
 */
export function requiredChannel(store, interaction) {
  if (interaction.commandName === 'caidat') return null; // để quản trị viên luôn đổi được kênh
  const channelId = store.getChannel(interaction.guildId);
  if (!channelId || !interaction.guild.channels.cache.has(channelId)) return null; // chưa đặt hoặc kênh đã bị xóa
  const inChannel = interaction.channelId === channelId || interaction.channel?.parentId === channelId;
  return inChannel ? null : channelId;
}
