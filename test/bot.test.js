import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Collection, PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { idlePeople, onMessage, tickVoice } from '../src/node/activity.js';
import { requiredChannel } from '../src/node/channelGate.js';
import * as caidat from '../src/node/commands/caidat.js';
import * as xidach from '../src/node/commands/xidach.js';
import { config } from '../src/config.js';
import { openStore } from '../src/node/db.js';
import { syncRealmRoles } from '../src/node/roles.js';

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
  for (const command of [xidach, caidat]) assert.ok(command.data.toJSON().name);
});

test('voice: bỏ bot và kênh AFK, một mình hoặc tắt tiếng được một nửa', async () => {
  const guild = makeGuild();
  const join = (id, channelId, { bot = false, deaf = false, ...state } = {}) =>
    guild.voiceStates.cache.set(id, { channelId, deaf, ...state, member: makeMember(guild, id, bot) });
  join('a', '1'); join('b', '1', { mute: true, streaming: true }); join('c', '1', { deaf: true });
  join('d', '2'); join('bot', '2', { bot: true });
  join('e', 'afk'); join('f', 'afk');
  const expected = [['a', 1, true, false], ['b', 1, false, true], ['c', 0.5, false, false], ['d', 0.5, false, false]];
  assert.deepEqual(idlePeople(guild).map(({ id, rate, talk, live }) => [id, rate, talk, live]), expected);
  assert.deepEqual(idlePeople(guild).map(({ id, room, roomPeers }) => [id, room, roomPeers]), [
    ['a', '1', 2], ['b', '1', 2], ['c', undefined, 1], ['d', '2', 1],
  ]);
  const calls = [];
  await tickVoice({ idled: async (...args) => calls.push(args) }, [guild]);
  assert.deepEqual(calls, [['g', idlePeople(guild)]]);
});

test('tin nhắn: tính cho người, không tính cho bot', async () => {
  const calls = [];
  const features = { chatted: async (...args) => calls.push(args), keepClean: async (_guild, _channel, _id, locked) => locked };
  const message = (id, bot, deny = 0n) => ({
    inGuild: () => true, guildId: 'g', channelId: 'c', author: { id, bot },
    channel: { permissionOverwrites: { cache: new Collection([['g', { deny: new PermissionsBitField(deny) }]]) } },
  });
  await onMessage(features, message('a', false), 5);
  await onMessage(features, message('b', true), 5);
  await onMessage(features, message('d', false, PermissionFlagsBits.SendMessages), 5); // kênh chỉ để thông báo
  assert.deepEqual(calls, [['g', 'a', 'c', 5]]);
});

test('role mốc: gán role đã đạt, bỏ role có quyền', async () => {
  const store = openStore(':memory:');
  const guild = makeGuild();
  guild.addRole('r1'); guild.addRole('r2'); guild.addRole('r9');
  guild.addRole('mod', { permissions: PermissionFlagsBits.BanMembers });
  store.setRealmRole('g', 0, 'r1'); store.setRealmRole('g', 2, 'r2');
  store.setRealmRole('g', 3, 'mod'); store.setRealmRole('g', 9, 'r9');
  const member = makeMember(guild, 'u');
  guild.members = { fetch: async () => member };
  const { warn } = console;
  console.warn = () => {};
  try {
    await syncRealmRoles(store, guild, 'u', 3);
  } finally {
    console.warn = warn;
  }
  assert.deepEqual([...member.roles.cache.keys()], ['r1', 'r2']);
});

test('/caidat từ chối role có quyền riêng', async () => {
  const store = openStore(':memory:');
  const guild = makeGuild();
  const run = async (role) => {
    const i = makeInteraction(guild, 'admin', { sub: 'role-moc', canhgioi: 5, role });
    await caidat.execute(i, { store });
  };
  await run(guild.addRole('mod', { permissions: PermissionFlagsBits.Administrator }));
  assert.equal(store.getRealmRoles('g').length, 0);
  await run(guild.addRole('ok'));
  assert.equal(store.getRealmRoles('g').length, 1);
});

test('/xidach: chơi hết ván, người khác không bấm được, bấm lại không trả thêm', async () => {
  const store = openStore(':memory:');
  const guild = makeGuild();
  store.adjust('g', 'u', 50);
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
  store.adjust('g', 'u', 50);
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
  const check = (channelId, commandName = 'hoso', parentId = null) =>
    requiredChannel(store, { guild, guildId: 'g', channelId, commandName, channel: { parentId } });
  assert.equal(check('chat'), null); // chưa đặt kênh
  store.setChannel('g', 'bot');
  assert.equal(check('chat'), null); // kênh đã bị xóa
  guild.channels.cache.set('bot', {});
  assert.equal(check('chat'), 'bot');
  assert.equal(check('bot'), null);
  assert.equal(check('chu-de', 'hoso', 'bot'), null);
  assert.equal(check('chat', 'caidat'), null);
});
