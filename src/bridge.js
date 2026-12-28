import { PermissionFlagsBits } from 'discord.js';

/** Đổi interaction của discord.js về dạng JSON thô mà src/features dùng. */
export function toRaw(interaction) {
  const { user, options } = interaction;
  const nested = options?.data?.[0]?.options ?? options?.data ?? [];
  const rawUser = ({ id, username, globalName, avatar, bot }) => ({ id, username, global_name: globalName, avatar, bot });
  const users = Object.fromEntries(
    nested.filter((item) => item.user).map((item) => [item.user.id, rawUser(item.user)]),
  );
  return {
    id: interaction.id,
    application_id: interaction.applicationId,
    token: interaction.token,
    type: interaction.type,
    guild_id: interaction.guildId,
    channel_id: interaction.channelId,
    member: {
      user: rawUser(user),
      joined_at: interaction.member?.joinedAt?.toISOString(),
      permissions: String(interaction.memberPermissions?.bitfield ?? 0),
    },
    data: {
      name: interaction.commandName,
      custom_id: interaction.customId,
      options: options?.data,
      values: interaction.values,
      components: interaction.fields && [
        { components: [...interaction.fields.fields.values()].map((item) => ({ custom_id: item.customId, value: item.value })) },
      ],
      resolved: { users },
    },
  };
}

export const guildInfo = (guild) => ({
  name: guild.name,
  hasChannel: (id) => guild.channels.cache.has(id),
  canSend: (id) =>
    guild.channels.cache
      .get(id)
      ?.permissionsFor(guild.members.me)
      ?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]) ?? false,
});
