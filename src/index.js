import { fileURLToPath } from 'node:url';
import { Client, Events, GatewayIntentBits, MessageFlags } from 'discord.js';
import { onMessage, tickVoice } from './activity.js';
import { requiredChannel } from './channelGate.js';
import * as caidat from './commands/caidat.js';
import * as diemdanh from './commands/diemdanh.js';
import * as level from './commands/level.js';
import * as top from './commands/top.js';
import * as xidach from './commands/xidach.js';
import { openStore } from './db.js';

if (!process.env.DISCORD_TOKEN) {
  console.error('Thiếu DISCORD_TOKEN trong file .env');
  process.exit(1);
}

const commands = new Map([diemdanh, level, top, xidach, caidat].map((command) => [command.data.name, command]));
const commandData = [...commands.values()].map((command) => command.data.toJSON());

const store = openStore(fileURLToPath(new URL('../data/bot.db', import.meta.url)));
const context = { store };

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.GuildVoiceStates],
});

const register = (guild) =>
  guild.commands
    .set(commandData)
    .catch((error) => console.error(`Không đăng ký được lệnh ở ${guild.name}:`, error));

client.once(Events.ClientReady, async (ready) => {
  const refunded = store.refundOpenHands();
  if (refunded) console.log(`Đã hoàn cược ${refunded} ván dở.`);
  setInterval(() => tickVoice(store, ready.guilds.cache.values()).catch(console.error), 60_000);
  await Promise.all(ready.guilds.cache.map(register));
  console.log(`Đã đăng nhập: ${ready.user.tag}`);
});
client.on(Events.GuildCreate, register);
client.on(Events.MessageCreate, (message) => onMessage(store, message).catch(console.error));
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
      await commands.get(interaction.commandName)?.execute(interaction, context);
    } else if (interaction.isButton() && interaction.customId.startsWith(`${xidach.buttonPrefix}:`)) {
      await xidach.button(interaction, context);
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
