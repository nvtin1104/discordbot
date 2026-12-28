import { EmbedBuilder, SlashCommandBuilder } from 'discord.js';
import { config } from '../config.js';
import { checkInLines } from '../features/index.js';
import { COLOR, number } from '../format.js';
import { levelFromXp } from '../leveling.js';
import { handleLevelUp, syncLevelRoles } from '../levelup.js';

export const data = new SlashCommandBuilder().setName('diemdanh').setDescription('Điểm danh hằng ngày để nhận điểm và XP');

export async function execute(interaction, { store, features }) {
  const { guildId, member, user } = interaction;
  const result = store.checkIn(guildId, user.id, Date.now());
  const { points, streak, xp } = store.getMember(guildId, user.id);

  if (!result) {
    await interaction.reply(
      `Hôm nay bạn đã điểm danh rồi. Chuỗi hiện tại: **${streak} ngày**. Quay lại sau 0h (giờ Việt Nam) nhé!`,
    );
    return;
  }

  const lines = [
    `Nhận **${number(result.points)} điểm** và **${config.attendance.xp} XP**.`,
    `🔥 Chuỗi: **${number(streak)} ngày**`,
  ];
  if (result.levelUp.after > result.levelUp.before) {
    lines.push(`⬆️ Lên **level ${result.levelUp.after}**, thưởng thêm **${number(result.levelUp.reward)} điểm**`);
  }
  lines.push(...checkInLines(result));
  lines.push(`💰 Tổng điểm: **${number(points)}**`);
  await interaction.reply({
    embeds: [new EmbedBuilder().setColor(COLOR).setTitle('✅ Điểm danh thành công').setDescription(lines.join('\n'))],
  });

  await features?.checkedIn(guildId, result, interaction.channelId);
  await handleLevelUp(store, member, result.levelUp);
  // Bù role cho người đã đạt mốc trước khi admin cài role mốc.
  await syncLevelRoles(store, member, levelFromXp(xp).level);
}
