import { randomInt } from 'node:crypto';
import { config } from './config.js';
import { handleLevelUp } from './levelup.js';

export async function onMessage(store, message, now = Date.now()) {
  if (!message.inGuild() || message.author.bot || message.webhookId || message.system) return;
  const xp = randomInt(config.message.minXp, config.message.maxXp + 1);
  const result = store.addMessageXp(message.guildId, message.author.id, xp, now);
  if (!result || result.after <= result.before) return;
  const member = message.member ?? (await message.guild.members.fetch(message.author.id));
  await handleLevelUp(store, member, result, message.channel);
}

/** Những người đang đủ điều kiện nhận XP voice. */
export function eligibleVoiceMembers(guild) {
  const channels = new Map();
  for (const state of guild.voiceStates.cache.values()) {
    if (!state.channelId || state.channelId === guild.afkChannelId) continue;
    if (!state.member || state.member.user.bot || state.deaf) continue;
    channels.set(state.channelId, [...(channels.get(state.channelId) ?? []), state.member]);
  }
  return [...channels.values()].filter((people) => people.length >= config.voice.minPeople).flat();
}

export async function tickVoice(store, guilds) {
  for (const guild of guilds) {
    for (const member of eligibleVoiceMembers(guild)) {
      const result = store.addXp(guild.id, member.id, config.voice.xpPerMinute);
      await handleLevelUp(store, member, result);
    }
  }
}
