import { ChannelType, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { roleProblem } from '../levelup.js';

const levelOption = (option) =>
  option.setName('level').setDescription('Level của mốc').setRequired(true).setMinValue(1).setMaxValue(500);

export const data = new SlashCommandBuilder()
  .setName('caidat')
  .setDescription('Cài đặt bot (dành cho quản trị)')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addSubcommand((sub) =>
    sub
      .setName('kenh')
      .setDescription('Chọn kênh bot: nơi dùng lệnh và nhận thông báo lên level')
      .addChannelOption((option) =>
        option
          .setName('kenh')
          .setDescription('Kênh chữ')
          .addChannelTypes(ChannelType.GuildText)
          .setRequired(true),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName('role-moc')
      .setDescription('Tặng role khi đạt level')
      .addIntegerOption(levelOption)
      .addRoleOption((option) => option.setName('role').setDescription('Role sẽ tặng').setRequired(true)),
  )
  .addSubcommand((sub) =>
    sub.setName('xoa-moc').setDescription('Bỏ role của một mốc level').addIntegerOption(levelOption),
  )
  .addSubcommand((sub) => sub.setName('xem').setDescription('Xem cài đặt hiện tại'));

function apply(interaction, store) {
  const { guild, options } = interaction;
  switch (options.getSubcommand()) {
    case 'kenh': {
      const channel = options.getChannel('kenh', true);
      const needed = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages];
      if (!channel.permissionsFor(guild.members.me)?.has(needed)) {
        return `Bot chưa có quyền xem và gửi tin nhắn ở ${channel}.`;
      }
      store.setChannel(guild.id, channel.id);
      return `Đã đặt ${channel} làm kênh bot. Lệnh chỉ dùng được ở đó, thông báo lên level cũng gửi vào đó.`;
    }
    case 'role-moc': {
      const level = options.getInteger('level', true);
      const role = options.getRole('role', true);
      const problem = roleProblem(guild, role);
      if (problem) return `Không dùng được ${role}: ${problem}`;
      store.setLevelRole(guild.id, level, role.id);
      return `Thành viên đạt level ${level} sẽ nhận ${role}. Người đã đạt mốc này sẽ nhận role ở lần điểm danh hoặc lên level tiếp theo.`;
    }
    case 'xoa-moc': {
      const level = options.getInteger('level', true);
      return store.removeLevelRole(guild.id, level)
        ? `Đã bỏ mốc level ${level}. Người đã có role vẫn giữ role.`
        : `Chưa có mốc nào ở level ${level}.`;
    }
    default: {
      const channelId = store.getChannel(guild.id);
      const roles = store.getLevelRoles(guild.id).map((row) => `- Level ${row.level}: <@&${row.role_id}>`);
      return [
        `**Kênh bot:** ${channelId ? `<#${channelId}>` : 'chưa đặt (dùng lệnh ở mọi kênh, thông báo ngay tại kênh đang chat)'}`,
        '**Role mốc:**',
        ...(roles.length ? roles : ['chưa có']),
      ]
        .join('\n')
        .slice(0, 2000);
    }
  }
}

export async function execute(interaction, { store }) {
  await interaction.reply({
    content: apply(interaction, store),
    flags: MessageFlags.Ephemeral,
    allowedMentions: { parse: [] },
  });
}
