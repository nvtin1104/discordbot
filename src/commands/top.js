import { EmbedBuilder, SlashCommandBuilder } from 'discord.js';
import { COLOR, number } from '../format.js';
import { levelFromXp } from '../leveling.js';

export const data = new SlashCommandBuilder()
  .setName('top')
  .setDescription('Bảng xếp hạng máy chủ')
  .addStringOption((option) =>
    option
      .setName('loai')
      .setDescription('Xếp theo level hay điểm')
      .setRequired(true)
      .addChoices({ name: 'Level', value: 'level' }, { name: 'Điểm', value: 'diem' }),
  );

const MEDALS = ['🥇', '🥈', '🥉'];

export async function execute(interaction, { store }) {
  const byPoints = interaction.options.getString('loai', true) === 'diem';
  const rows = store.top(interaction.guildId, byPoints ? 'points' : 'xp');
  const lines = rows.map((row, i) => {
    const value = byPoints
      ? `${number(row.points)} điểm`
      : `level ${levelFromXp(row.xp).level} (${number(row.xp)} XP)`;
    return `${MEDALS[i] ?? `**${i + 1}.**`} <@${row.user_id}>: ${value}`;
  });
  const embed = new EmbedBuilder()
    .setColor(COLOR)
    .setTitle(byPoints ? '🏆 Top điểm' : '🏆 Top level')
    .setDescription(lines.join('\n') || 'Chưa có ai trên bảng xếp hạng.');
  await interaction.reply({ embeds: [embed] });
}
