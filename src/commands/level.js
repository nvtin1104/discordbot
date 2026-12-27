import { EmbedBuilder, SlashCommandBuilder } from 'discord.js';
import { attendanceDays } from '../attendance.js';
import { COLOR, number } from '../format.js';
import { levelFromXp } from '../leveling.js';

export const data = new SlashCommandBuilder()
  .setName('level')
  .setDescription('Xem level, XP và điểm')
  .addUserOption((option) => option.setName('thanhvien').setDescription('Thành viên muốn xem (mặc định là bạn)'));

function progressBar(ratio, size = 12) {
  const filled = Math.floor(ratio * size);
  return '▰'.repeat(filled) + '▱'.repeat(size - filled);
}

export async function execute(interaction, { store }) {
  const user = interaction.options.getUser('thanhvien') ?? interaction.user;
  if (user.bot) {
    await interaction.reply('Bot không có level.');
    return;
  }
  const row = store.getMember(interaction.guildId, user.id);
  const { level, current, needed } = levelFromXp(row.xp);
  const { yesterday } = attendanceDays(Date.now());
  const streak = row.last_day >= yesterday ? row.streak : 0; // chuỗi đã đứt thì hiện 0

  const embed = new EmbedBuilder()
    .setColor(COLOR)
    .setAuthor({ name: user.displayName, iconURL: user.displayAvatarURL() })
    .setDescription(
      `${progressBar(current / needed)}\n${number(current)}/${number(needed)} XP, còn **${number(needed - current)} XP** để lên level ${level + 1}`,
    )
    .addFields(
      { name: 'Level', value: number(level), inline: true },
      { name: 'Điểm', value: number(row.points), inline: true },
      { name: 'Chuỗi điểm danh', value: `${number(streak)} ngày`, inline: true },
    );
  await interaction.reply({ embeds: [embed] });
}
