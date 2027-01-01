import { fileURLToPath } from 'node:url';
import { Client, Events, GatewayIntentBits, MessageFlags, MessageType, REST } from 'discord.js';
import { idlePeople, onMessage, tickVoice } from './node/activity.js';
import { guildInfo, toRaw } from './node/bridge.js';
import { requiredChannel } from './node/channelGate.js';
import * as caidat from './node/commands/caidat.js';
import * as xidach from './node/commands/xidach.js';
import { openStore } from './node/db.js';
import { commandData as sharedCommands, createApi, createFeatures, gatewayIntents, settingsSubcommands } from './features/index.js';
import { syncRealmRoles } from './node/roles.js';

if (!process.env.DISCORD_TOKEN) {
  console.error('Thiếu DISCORD_TOKEN trong file .env');
  process.exit(1);
}

const commands = new Map([xidach, caidat].map((command) => [command.data.name, command]));
const settingsData = caidat.data.toJSON();
settingsData.options.push(...settingsSubcommands);
const commandData = [
  ...[...commands.values()].filter((command) => command !== caidat).map((command) => command.data.toJSON()),
  settingsData,
  ...sharedCommands,
];

const dbFile = process.env.DB_FILE || 'data/bot.db';
const store = openStore(fileURLToPath(new URL(`../${dbFile}`, import.meta.url)));

const rest = new REST().setToken(process.env.DISCORD_TOKEN);
const request = (method, path, body) => rest.request({ method, fullRoute: path, body });
const features = createFeatures({
  store,
  api: createApi(request),
  isOnline(guildId, now) {
    const guild = client.guilds.cache.get(guildId);
    if (!client.isReady() || !guild?.available) return false;
    if (idlePeople(guild).length) return true;
    if (!presenceIntent) return store.hasRecentActivity(guildId, now);
    return guild.presences.cache.some((presence) =>
      ['online', 'idle', 'dnd'].includes(presence.status) && presence.user && !presence.user.bot);
  },
  async syncRoles({ guildId, userId, realm }) {
    const guild = client.guilds.cache.get(guildId);
    if (guild) await syncRealmRoles(store, guild, userId, realm);
  },
});
const context = { store, features };

const { members: membersIntent, presence: presenceIntent } = await gatewayIntents(request);
if (!membersIntent) {
  console.log('Server Members Intent chưa bật: chỉ chào mừng được khi máy chủ bật tin nhắn hệ thống báo có người vào.');
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildVoiceStates,
    ...(membersIntent ? [GatewayIntentBits.GuildMembers] : []),
    ...(presenceIntent ? [GatewayIntentBits.GuildPresences] : []),
  ],
});

const register = (guild) =>
  guild.commands
    .set(commandData)
    .catch((error) => console.error(`Không đăng ký được lệnh ở ${guild.name}:`, error));

/** Chạy lại sau mỗi 5 giây, kể cả khi có lỗi. Lượt sau chờ lượt trước xong. */
async function tickFeatures() {
  await features.tick(Date.now()).catch(console.error);
  setTimeout(tickFeatures, 5000);
}

client.once(Events.ClientReady, async (ready) => {
  const refunded = store.refundOpenHands();
  if (refunded) console.log(`Đã hoàn cược ${refunded} ván dở.`);
  setInterval(() => tickVoice(features, ready.guilds.cache.values()).catch(console.error), 60_000);
  void tickFeatures();
  // Bot đăng ký lệnh riêng cho từng máy chủ, nên lệnh chung còn sót từ trước sẽ bị hiện trùng.
  await ready.application.commands.set([]).catch((error) => console.error('Không xóa được lệnh chung cũ:', error));
  await Promise.all(ready.guilds.cache.map(register));
  console.log(`Đã đăng nhập: ${ready.user.tag}`);
});
client.on(Events.GuildCreate, register);
client.on(Events.MessageCreate, (message) => {
  if (!membersIntent && message.inGuild() && message.type === MessageType.UserJoin) {
    void features.joined(message.guildId, message.guild.name, message.author);
    return;
  }
  onMessage(features, message).catch(console.error);
});
client.on(Events.GuildMemberAdd, (member) => void features.joined(member.guild.id, member.guild.name, member.user));
client.on(Events.Error, console.error);

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.inCachedGuild()) return;
  try {
    if (interaction.isChatInputCommand()) {
      const channelId = requiredChannel(store, interaction);
      if (channelId) {
        await interaction.reply({ content: `Hãy dùng lệnh ở <#${channelId}> nhé.`, flags: MessageFlags.Ephemeral });
        return;
      }
      if (await features.handle(toRaw(interaction), guildInfo(interaction.guild))) return;
      await commands.get(interaction.commandName)?.execute(interaction, context);
    } else if (interaction.isButton() && interaction.customId.startsWith(`${xidach.buttonPrefix}:`)) {
      await xidach.button(interaction, context);
    } else if (interaction.isMessageComponent() || interaction.isModalSubmit()) {
      await features.handle(toRaw(interaction), guildInfo(interaction.guild));
    }
  } catch (error) {
    console.error(error);
    const reply = { content: 'Có lỗi xảy ra, hãy thử lại sau.', flags: MessageFlags.Ephemeral };
    const send = interaction.deferred || interaction.replied ? interaction.followUp(reply) : interaction.reply(reply);
    await send.catch(console.error);
  }
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    await client.destroy();
    store.close();
    process.exit(0);
  });
}

try {
  await client.login(process.env.DISCORD_TOKEN);
} catch (error) {
  console.error('Không đăng nhập được, hãy kiểm tra DISCORD_TOKEN:', error.message);
  process.exit(1);
}
