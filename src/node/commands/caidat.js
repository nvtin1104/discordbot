import { ChannelType, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { realmChoices } from '../../features/index.js';
import { REALMS } from '../../rules/realms.js';
import { roleProblem } from '../roles.js';

const realmOption = (option) =>
  option.setName('canhgioi').setDescription('Cảnh giới của mốc').setRequired(true).addChoices(...realmChoices);

export const data = new SlashCommandBuilder()
  .setName('caidat')
  .setDescription('Cài đặt bot (dành cho quản trị)')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addSubcommand((sub) =>
    sub
      .setName('kenh')
      .setDescription('Chọn kênh bot: nơi dùng lệnh và nhận thông báo tu luyện')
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
      .setDescription('Tặng role khi đạt cảnh giới')
      .addIntegerOption(realmOption)
      .addRoleOption((option) => option.setName('role').setDescription('Role sẽ tặng').setRequired(true)),
  )
  .addSubcommand((sub) =>
    sub.setName('xoa-moc').setDescription('Bỏ role của một mốc cảnh giới').addIntegerOption(realmOption),
  )
  .addSubcommand((sub) => sub.setName('xem').setDescription('Xem cài đặt hiện tại'));

/** Các mục khác của /caidat nằm trong src/features/setup.js. */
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
      return `Đã đặt ${channel} làm kênh bot. Lệnh chỉ dùng được ở đó, thông báo tu luyện cũng gửi vào đó.`;
    }
    case 'role-moc': {
      const realm = options.getInteger('canhgioi', true);
      const role = options.getRole('role', true);
      const problem = roleProblem(guild, role);
      if (problem) return `Không dùng được ${role}: ${problem}`;
      store.setRealmRole(guild.id, realm, role.id);
      return `Thành viên đạt ${REALMS[realm].name} sẽ nhận ${role}. Người đã đạt mốc này sẽ nhận role ở lần điểm danh hoặc đột phá tiếp theo.`;
    }
    default: {
      const realm = options.getInteger('canhgioi', true);
      return store.removeRealmRole(guild.id, realm)
        ? `Đã bỏ mốc ${REALMS[realm].name}. Người đã có role vẫn giữ role.`
        : `Chưa có mốc nào ở ${REALMS[realm].name}.`;
    }
  }
}

export async function execute(interaction, { store, features }) {
  await interaction.reply({
    content: apply(interaction, store),
    flags: MessageFlags.Ephemeral,
    allowedMentions: { parse: [] },
  });
  await features?.settingsChanged(interaction.guildId, interaction.user.id);
}
