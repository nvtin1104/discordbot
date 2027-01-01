import { PermissionFlagsBits } from 'discord.js';
import { config } from '../config.js';

export async function onMessage(features, message, now = Date.now()) {
  if (!message.inGuild() || message.author.bot || message.webhookId || message.system) return;
  const everyone = message.channel.permissionOverwrites?.cache.get(message.guildId);
  const locked = everyone?.deny.has(PermissionFlagsBits.SendMessages) ?? false;
  if (await features.keepClean(message.guildId, message.channelId, message.id, locked)) return;
  await features.chatted(message.guildId, message.author.id, message.channelId, now);
}

/** Những người đang treo voice: [{ id, rate, talk, live }]. Ở một mình hoặc tắt tiếng thì `rate` thấp hơn. */
export function idlePeople(guild) {
  const { minPeople, idleRate } = config.voice;
  const states = [...guild.voiceStates.cache.values()].filter(
    ({ channelId, member }) => channelId && channelId !== guild.afkChannelId && member && !member.user.bot,
  );
  const active = (channelId) => states.filter((state) => state.channelId === channelId && !state.deaf).length;
  return states.map(({ channelId, deaf, mute, streaming, selfVideo, member }) => {
    const roomPeers = active(channelId);
    const together = !deaf && roomPeers >= minPeople;
    return {
      id: member.id,
      rate: together ? 1 : idleRate,
      talk: together && !mute,
      live: Boolean(streaming || selfVideo),
      room: deaf ? undefined : channelId,
      roomPeers: deaf ? 1 : roomPeers,
    };
  });
}

export async function tickVoice(features, guilds) {
  for (const guild of guilds) await features.idled(guild.id, idlePeople(guild));
}
