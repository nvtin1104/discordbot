import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Collection, PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { eligibleVoiceMembers, onMessage, tickVoice } from '../src/activity.js';
import { requiredChannel } from '../src/channelGate.js';
import * as caidat from '../src/commands/caidat.js';
import * as diemdanh from '../src/commands/diemdanh.js';
import * as level from '../src/commands/level.js';
import * as top from '../src/commands/top.js';
import * as xidach from '../src/commands/xidach.js';
import { config } from '../src/config.js';
import { openStore } from '../src/db.js';
import { handleLevelUp } from '../src/levelup.js';

const deck = (text) => text.split(' ').map((face) => ({ face, suit: '♠' })).reverse();

function makeGuild() {
  const guild = {
    id: 'g',
    name: 'Test',
    afkChannelId: 'afk',
    channels: { cache: new Collection() },
    roles: { cache: new Collection(), everyone: { permissions: new PermissionsBitField() } },
    voiceStates: { cache: new Collection() },
    addRole(id, extra = {}) {
      const role = { id, managed: false, editable: true, permissions: new PermissionsBitField(extra.permissions ?? []) };
      guild.roles.cache.set(id, role);
      return role;
    },
  };
  return guild;
}
function makeMember(guild, id, bot = false) {
  const cache = new Collection();
  return { id, guild, user: { id, bot }, roles: { cache, add: async (roleId) => cache.set(roleId, true) } };
}
function makeInteraction(guild, userId, options = {}, extra = {}) {
  const sent = [];
  const record = async (payload) => { sent.push(payload); };
  return {
    id: `i-${Math.random()}`,
    guild,
    guildId: guild.id,
    user: { id: userId, bot: false, displayName: userId, displayAvatarURL: () => 'https://example.com/a.png' },
    member: makeMember(guild, userId),
    options: {
      getInteger: (n) => options[n], getString: (n) => options[n], getUser: () => null,
      getRole: (n) => options[n], getChannel: (n) => options[n], getSubcommand: () => options.sub,
    },
    reply: record, update: record, editReply: record, sent, ...extra,
  };
}
const last = (interaction) => interaction.sent.at(-1);
const embedText = (payload) => JSON.stringify(payload.embeds.map((e) => e.toJSON()));

test('dữ liệu lệnh hợp lệ', () => {
  for (const command of [diemdanh, level, top, xidach, caidat]) assert.ok(command.data.toJSON().name);
});

test('voice: bỏ bot, kênh AFK, người tắt tiếng và người ở một mình', async () => {
  const guild = makeGuild();
  const join = (id, channelId, { bot = false, deaf = false } = {}) =>
    guild.voiceStates.cache.set(id, { channelId, deaf, member: makeMember(guild, id, bot) });
  join('a', '1'); join('b', '1'); join('c', '1', { deaf: true });
  join('d', '2'); join('bot', '2', { bot: true });
  join('e', 'afk'); join('f', 'afk');
  assert.deepEqual(eligibleVoiceMembers(guild).map((m) => m.id), ['a', 'b']);
  const store = openStore(':memory:');
  await tickVoice(store, [guild]);
  assert.equal(store.getMember('g', 'a').xp, config.voice.xpPerMinute);
  assert.equal(store.getMember('g', 'c').xp, 0);
});

test('tin nhắn: người được XP, bot thì không', async () => {
  const store = openStore(':memory:');
  const guild = makeGuild();
  const message = (id, bot) => ({ inGuild: () => true, guild, guildId: 'g', author: { id, bot }, member: makeMember(guild, id) });
  await onMessage(store, message('a', false));
  await onMessage(store, message('b', true));
  const { xp } = store.getMember('g', 'a');
  assert.ok(xp >= 15 && xp <= 25);
  assert.equal(store.getMember('g', 'b').xp, 0);
});

test('lên level: gán role mốc đã đạt, bỏ role có quyền, lỗi kênh không làm hỏng', async () => {
  const store = openStore(':memory:');
  const guild = makeGuild();
  guild.addRole('r1'); guild.addRole('r2'); guild.addRole('r9');
  guild.addRole('mod', { permissions: PermissionFlagsBits.BanMembers });
  store.setLevelRole('g', 1, 'r1'); store.setLevelRole('g', 2, 'r2');
  store.setLevelRole('g', 3, 'mod'); store.setLevelRole('g', 9, 'r9');
  const member = makeMember(guild, 'u');
  const channel = { send: async () => { throw new Error('mất quyền'); } };
  const original = [console.error, console.warn];
  console.error = console.warn = () => {};
  try {
    await handleLevelUp(store, member, { before: 0, after: 3, reward: 1 }, channel);
  } finally {
    [console.error, console.warn] = original;
  }
  assert.deepEqual([...member.roles.cache.keys()], ['r1', 'r2']);
});

test('/caidat từ chối role có quyền riêng', async () => {
  const store = openStore(':memory:');
  const guild = makeGuild();
  const run = async (role) => {
    const i = makeInteraction(guild, 'admin', { sub: 'role-moc', level: 5, role });
    await caidat.execute(i, { store });
  };
  await run(guild.addRole('mod', { permissions: PermissionFlagsBits.Administrator }));
  assert.equal(store.getLevelRoles('g').length, 0);
  await run(guild.addRole('ok'));
  assert.equal(store.getLevelRoles('g').length, 1);
});

test('/diemdanh, /level, /top trả lời được', async () => {
  const store = openStore(':memory:');
  const guild = makeGuild();
  const first = makeInteraction(guild, 'u');
  await diemdanh.execute(first, { store });
  assert.match(embedText(last(first)), /100 điểm/);
  const again = makeInteraction(guild, 'u');
  await diemdanh.execute(again, { store });
  assert.match(last(again), /đã điểm danh/);
  const info = makeInteraction(guild, 'u');
  await level.execute(info, { store });
  assert.match(embedText(last(info)), /50\/100 XP/);
  const board = makeInteraction(guild, 'u', { loai: 'diem' });
  await top.execute(board, { store });
  assert.match(embedText(last(board)), /<@u>: 100 điểm/);
});

test('/xidach: chơi hết ván, người khác không bấm được, bấm lại không trả thêm', async () => {
  const store = openStore(':memory:');
  const guild = makeGuild();
  store.addXp('g', 'u', 100); // 50 điểm
  const start = makeInteraction(guild, 'u', { cuoc: 50 });
  await xidach.execute(start, { store }, deck('5 6 K 8 9'));
  assert.equal(last(start).components[0].toJSON().components[1].disabled, true);
  assert.doesNotMatch(embedText(last(start)), /8♠/); // lá úp không bị lộ

  const press = async (user, action) => {
    const i = makeInteraction(guild, user, {}, { customId: `xidach:${action}:${start.id}` });
    await xidach.button(i, { store });
    return last(i);
  };
  assert.match((await press('khac', 'hit')).content, /không phải ván của bạn/);
  await press('u', 'hit'); // 20
  assert.match(embedText(await press('u', 'stand')), /Bạn thắng/);
  assert.equal(store.getMember('g', 'u').points, 100);
  assert.match((await press('u', 'stand')).content, /đã kết thúc/);
  assert.equal(store.getMember('g', 'u').points, 100);
});

test('/xidach: hết giờ tự kết thúc, lỗi gửi tin thì hoàn cược', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const store = openStore(':memory:');
  const guild = makeGuild();
  store.addXp('g', 'u', 100);
  const slow = makeInteraction(guild, 'u', { cuoc: 10 });
  await xidach.execute(slow, { store }, deck('K 9 K 8'));
  t.mock.timers.tick(config.blackjack.timeoutMs);
  assert.match(embedText(last(slow)), /Bạn thắng/);
  assert.equal(store.getMember('g', 'u').points, 60);

  const broken = makeInteraction(guild, 'u', { cuoc: 10 }, { reply: async () => { throw new Error('mạng'); } });
  await assert.rejects(xidach.execute(broken, { store }, deck('K 9 K 8')));
  assert.equal(store.getMember('g', 'u').points, 60);
  assert.equal(store.refundOpenHands(), 0);
});

test('chỉ nhận lệnh ở kênh bot, trừ /caidat', () => {
  const store = openStore(':memory:');
  const guild = makeGuild();
  const check = (channelId, commandName = 'diemdanh', parentId = null) =>
    requiredChannel(store, { guild, guildId: 'g', channelId, commandName, channel: { parentId } });
  assert.equal(check('chat'), null); // chưa đặt kênh
  store.setChannel('g', 'bot');
  assert.equal(check('chat'), null); // kênh đã bị xóa
  guild.channels.cache.set('bot', {});
  assert.equal(check('chat'), 'bot');
  assert.equal(check('bot'), null);
  assert.equal(check('chu-de', 'diemdanh', 'bot'), null);
  assert.equal(check('chat', 'caidat'), null);
});
