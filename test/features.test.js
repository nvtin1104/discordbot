import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client, InteractionType } from 'discord.js';
import { guildInfo, toRaw } from '../src/node/bridge.js';
import { config } from '../src/config.js';
import { openStore } from '../src/node/db.js';
import { createApi, createFeatures, hasMembersIntent } from '../src/features/index.js';
import { baucuaPayout, taixiuPayout } from '../src/features/games.js';
import { parseDuration, parseForm } from '../src/features/predictions.js';

const G = 'g';
const deck = (text) => text.split(' ').map((face) => ({ face, suit: '♠' })).reverse();
const guild = { name: 'Test', hasChannel: () => true, canSend: (id) => id !== 'cam' };

function setup(testing = {}) {
  const store = openStore(':memory:');
  const sent = [];
  const api = createApi(async (method, path, body) => {
    sent.push({ method, path, body: JSON.stringify(body) });
    return { id: `m${sent.length}` };
  });
  const features = createFeatures({ store, api, autoCheckIn: false, ...testing });
  let counter = 0;
  /** Gửi một tương tác, trả về mọi thứ bot đã gửi để đáp lại. */
  const act = async (user, type, data, permissions = '0') => {
    counter += 1;
    const before = sent.length;
    const interaction = {
      id: `i${counter}`, application_id: 'app', token: `t${counter}`, type, guild_id: G, channel_id: 'c',
      member: { user: { id: user }, permissions }, data,
    };
    assert.equal(await features.handle(interaction, guild), true);
    return sent.slice(before).map(({ path, body }) => `${path} ${body}`).join('\n');
  };
  const rich = (id, points = 1000) => store.adjust(G, id, points);
  return {
    store, sent, features, rich,
    points: (id) => store.getMember(G, id).points,
    run: (user, name, options = {}, sub) => {
      const list = Object.entries(options).map(([key, value]) => ({ name: key, value }));
      return act(user, 2, { name, options: sub ? [{ name: sub, options: list }] : list }, '32');
    },
    press: (user, customId, values, permissions = '0') => act(user, 3, { custom_id: customId, values }, permissions),
    submit: (user, customId, form, permissions = '32') =>
      act(user, 5, {
        custom_id: customId,
        components: Object.entries(form).map(([key, value]) => ({ components: [{ custom_id: key, value }] })),
      }, permissions),
  };
}
const id = (text, prefix) => new RegExp(`${prefix}:([\\w-]+)`).exec(text)[1];

test('tài xỉu và bầu cua trả thưởng đúng', () => {
  assert.equal(taixiuPayout([4, 4, 0], 'tai', 10), 20); // 5+5+1 = 11
  assert.equal(taixiuPayout([4, 3, 0], 'tai', 10), 0); // 10
  assert.equal(taixiuPayout([4, 3, 0], 'xiu', 10), 20);
  assert.equal(taixiuPayout([5, 5, 5], 'tai', 10), 0); // bộ ba
  assert.equal(baucuaPayout([0, 0, 1], 'bau', 10), 30);
  assert.equal(baucuaPayout([0, 0, 1], 'nai', 10), 0);
});

test('/taixiu: thiếu linh thạch thì từ chối, thắng thua ghi vào lịch sử', async () => {
  const { run, press, rich, points } = setup({ roll: () => [4, 4, 0] });
  assert.match(await run('a', 'taixiu', { cua: 'tai', cuoc: 50 }), /không đủ linh thạch/);
  rich('a', 100);
  assert.match(await run('a', 'taixiu', { cua: 'tai', cuoc: 50 }), /lãi \*\*50/);
  assert.equal(points('a'), 150);
  assert.match(await run('a', 'baucua', { con: 'nai', cuoc: 50 }), /thua \*\*50/);
  assert.equal(points('a'), 100);
  assert.match(await press('a', 'hoso:lichsu'), /-50\*\* Cược bầu cua.*Trả thưởng tài xỉu/);
});

test('lịch sử chỉ giữ số dòng giới hạn, theo từng người', () => {
  const { store, rich } = setup();
  rich('b');
  for (let i = 0; i < config.historySize + 5; i += 1) rich('a', 1);
  assert.equal(store.history(G, 'a').length, config.historySize);
  assert.equal(store.history(G, 'b').length, 1);
});

test('oẳn tù tì: giấu lựa chọn, người thắng ăn cả, người ngoài không bấm được', async () => {
  const { run, press, rich, points } = setup();
  rich('a'); rich('b');
  assert.match(await run('a', 'oantuti', { doithu: 'a', cuoc: 100 }), /thành viên khác/);
  const duel = id(await run('a', 'oantuti', { doithu: 'b', cuoc: 100 }), 'duel:bua');
  assert.equal(points('a'), 900);
  assert.equal(points('b'), 1000); // chưa nhận lời thì chưa mất linh thạch
  assert.match(await press('c', `duel:bua:${duel}`), /không ở trong ván/);
  assert.doesNotMatch((await press('a', `duel:bua:${duel}`)).split('components')[0], /Búa/);
  assert.match(await press('a', `duel:bao:${duel}`), /đã chọn rồi/);
  assert.match(await press('b', `duel:keo:${duel}`), /<@a> thắng/);
  assert.deepEqual([points('a'), points('b')], [1100, 900]);
  assert.match(await press('b', `duel:keo:${duel}`), /đã kết thúc/);
});

test('oẳn tù tì: hòa trả lại một nửa, từ chối và hết giờ hoàn đủ', async () => {
  const { run, press, rich, points, features } = setup();
  rich('a'); rich('b');
  const open = async () => id(await run('a', 'oantuti', { doithu: 'b', cuoc: 100 }), 'duel:bua');
  await press('b', `duel:quit:${await open()}`);
  const tie = await open();
  await press('a', `duel:bua:${tie}`);
  assert.match(await press('b', `duel:bua:${tie}`), /Hòa.*\*\*50\*\* trong/);
  assert.deepEqual([points('a'), points('b')], [950, 950]);
  const slow = await open();
  await press('b', `duel:bua:${slow}`);
  assert.equal(points('b'), 850);
  await features.tick(features.nextDeadline());
  assert.deepEqual([points('a'), points('b')], [950, 950]);
  assert.equal(features.nextDeadline(), Infinity);
});

test('bàn xì dách: mời, vào bàn, mỗi người một kết quả', async () => {
  // a: 10+9, b: 10+6 rút 10 (quắc), nhà cái: 10+8
  const { run, press, rich, points } = setup({ newDeck: () => deck('K 9 K 6 K 8 K') });
  rich('a'); rich('b');
  const opened = await run('a', 'banxidach', { cuoc: 100, moi1: 'b' });
  assert.match(opened, /<@b> được mời/);
  const table = id(opened, 'table:join');
  assert.match(await run('a', 'banxidach', { cuoc: 100 }), /ván nhóm chưa xong/);
  assert.match(await press('a', `table:start:${table}`), /từ 2 người/);
  assert.match(await press('ngheo', `table:join:${table}`), /không đủ linh thạch/);
  await press('b', `table:join:${table}`);
  assert.match(await press('b', `table:start:${table}`), /Chỉ chủ bàn/);
  const started = await press('a', `table:start:${table}`);
  assert.doesNotMatch(started, /8♠/); // lá úp không bị lộ
  assert.match(await press('c', `table:hit:${table}`), /không ở trong bàn/);
  await press('a', `table:stand:${table}`);
  assert.match(await press('a', `table:hit:${table}`), /đã xong lượt/);
  assert.match(await press('b', `table:hit:${table}`), /Quắc/);
  assert.deepEqual([points('a'), points('b')], [1100, 900]);
});

test('bàn xì dách: rời bàn, chủ bàn hủy, hết giờ tự chơi', async () => {
  const { run, press, rich, points, features, sent } = setup({ newDeck: () => deck('K 9 K 9 K 8') });
  rich('a'); rich('b');
  const open = async () => {
    const table = id(await run('a', 'banxidach', { cuoc: 100 }), 'table:join');
    await press('b', `table:join:${table}`);
    return table;
  };
  const first = await open();
  await press('b', `table:leave:${first}`);
  assert.equal(points('b'), 1000);
  await press('b', `table:join:${first}`);
  await press('a', `table:leave:${first}`);
  assert.deepEqual([points('a'), points('b')], [1000, 1000]);
  await open();
  await features.tick(features.nextDeadline()); // tự bắt đầu
  await features.tick(features.nextDeadline()); // tự dằn
  assert.deepEqual([points('a'), points('b')], [1100, 1100]);
  assert.match(sent.at(-1).path, /@original$/);
});

test('chuỗi máy chủ: đủ người thì thưởng cả người điểm danh trước và sau, đứt khi bỏ ngày', () => {
  const { store, points } = setup();
  const day = (n) => Date.parse('2026-01-01T05:00:00Z') + n * 86_400_000;
  store.setOption(G, 'server_goal', 2);
  assert.equal(store.checkIn(G, 'a', day(0)).server.done, false);
  assert.deepEqual(store.checkIn(G, 'b', day(0)).server, { streak: 1, count: 2, goal: 2, bonus: 20, done: true, reached: true });
  assert.equal(points('a'), 120);
  assert.equal(store.checkIn(G, 'c', day(0)).server.reached, false);
  assert.equal(points('c'), 120);
  store.checkIn(G, 'a', day(1));
  assert.equal(store.checkIn(G, 'b', day(1)).server.streak, 2);
  assert.equal(store.serverStatus(G, day(2)).streak, 2);
  assert.equal(store.serverStatus(G, day(3)).streak, 0);
});

test('mốc chuỗi 7 ngày được thưởng thêm', () => {
  const { store } = setup();
  let result;
  for (let i = 0; i < 7; i += 1) result = store.checkIn(G, 'a', Date.parse('2026-01-01T05:00:00Z') + i * 86_400_000);
  assert.equal(result.milestone, 200);
});

test('chuyển linh thạch và quản trị điều chỉnh', async () => {
  const { run, rich, points } = setup();
  rich('a', 100);
  assert.match(await run('a', 'chuyenlinhthach', { thanhvien: 'b', soluong: 101 }), /không đủ/);
  await run('a', 'chuyenlinhthach', { thanhvien: 'b', soluong: 60 });
  assert.deepEqual([points('a'), points('b')], [40, 60]);
  assert.match(await run('admin', 'caidat', { thanhvien: 'a', soluong: -500 }, 'linhthach'), /trừ \*\*40/);
  assert.equal(points('a'), 0);
});

test('/caidat setup: bảng hiện đúng kênh vừa tạo', async () => {
  const { run, store, sent } = setup();
  const reply = await run('admin', 'caidat', {}, 'setup');
  const channelId = store.getOption(G, 'setup_channel');
  assert.match(reply, new RegExp(`Kênh setup:\\*\\* <#${channelId}>`));
  const panel = JSON.parse(sent.find(({ body }) => body?.includes('setup:notice')).body);
  assert.ok(panel.components.length <= 5 && panel.components.every((line) => line.components.length <= 5)); // giới hạn của Discord
});

test('/caidat thiendao: tạo kênh chỉ bot được nhắn, đổi kênh, tắt', async () => {
  const { run, store, sent } = setup();
  const heaven = () => store.getOption(G, 'heaven_channel');
  assert.match(await run('admin', 'caidat', {}, 'thiendao'), /thien-dao.*deny":"2048"/);
  const created = heaven();
  assert.ok(created);
  assert.match(await run('admin', 'caidat', {}, 'xem'), new RegExp(`Kênh Thiên Đạo.*<#${created}>`));
  await run('admin', 'caidat', { kenh: 'khac' }, 'thiendao');
  assert.equal(heaven(), 'khac');
  await run('admin', 'caidat', { tat: true }, 'thiendao');
  assert.equal(heaven(), null);
  assert.ok(sent.length);
});

test('đổi mục tiêu và lời chào trên bảng cài đặt', async () => {
  const { submit, press, store } = setup();
  assert.match(await submit('u', 'setup:goal', { goal: '5' }, '0'), /Manage Server/);
  assert.match(await submit('admin', 'setup:goal', { goal: '0' }), /số nguyên/);
  await submit('admin', 'setup:goal', { goal: '5' });
  assert.equal(store.serverStatus(G, Date.now()).goal, 5);
  await submit('admin', 'setup:text', { text: 'Hi {user} $& {server}' });
  assert.match(await press('admin', 'setup:test', undefined, '32'), /Hi <@admin> \$& Test/);
});

test('đọc form dự đoán', () => {
  assert.equal(parseDuration('30'), 1_800_000);
  assert.equal(parseDuration('1h 30p'), 5_400_000);
  for (const bad of ['', '0', 'abc', '2x', '-5']) assert.equal(parseDuration(bad), null);
  const form = { question: 'Ai?', options: 'A\nB\nA\n', reward: '50', duration: '1h' };
  assert.deepEqual(parseForm(form).options, ['A', 'B']);
  for (const bad of [{ options: 'A' }, { reward: '1.5' }, { reward: '0' }, { duration: '31d' }, { question: ' ' }]) {
    assert.ok(parseForm({ ...form, ...bad }).error);
  }
});

test('dự đoán: tạo, chọn, đổi, đóng, chốt một lần và cộng linh thạch', async () => {
  const { store, features, submit, press, points } = setup();
  const form = { question: 'Ai thắng?', options: 'A\nB', reward: '50', duration: '1h' };
  assert.match(await submit('admin', 'predict:new', form), /Hãy chọn kênh dự đoán/);
  store.setOption(G, 'predict_channel', 'du-doan');
  store.setOption(G, 'setup_channel', 'setup');
  assert.match(await submit('u', 'predict:new', form, '0'), /Manage Server/);
  const created = await submit('admin', 'predict:new', form);
  assert.match(created, /channels\/du-doan\/messages/);
  assert.match(created, /channels\/setup\/messages.*predict:result/);
  const pid = id(created, 'predict:pick');

  await press('a', `predict:pick:${pid}:1`);
  await press('a', `predict:pick:${pid}:0`);
  assert.match(await press('b', `predict:pick:${pid}:1`), /A\*\*: 1 người.*B\*\*: 1 người/);
  await features.tick(features.nextDeadline());
  assert.equal(features.nextDeadline(), Infinity);
  assert.match(await press('c', `predict:pick:${pid}:0`), /đã đóng/);

  assert.match(await press('u', `predict:confirm:${pid}:0`), /Manage Server/);
  assert.match(await press('admin', `predict:result:${pid}`, ['0'], '32'), /Xác nhận/);
  assert.equal(points('a'), 0);
  assert.match(await press('admin', `predict:confirm:${pid}:0`, undefined, '32'), /<@a> đoán đúng/);
  assert.match(await press('admin', `predict:confirm:${pid}:0`, undefined, '32'), /đã được chốt/);
  assert.deepEqual([points('a'), points('b')], [50, 0]);
});

test('hủy dự đoán thì không ai được cộng linh thạch', async () => {
  const { store, submit, press, points } = setup();
  store.setOption(G, 'predict_channel', 'p');
  const pid = id(await submit('admin', 'predict:new', { question: 'Q', options: 'A\nB', reward: '5', duration: '1h' }), 'predict:pick');
  await press('a', `predict:pick:${pid}:0`);
  await press('admin', `predict:confirm:${pid}:cancel`, undefined, '32');
  assert.equal(points('a'), 0);
  assert.match(await press('admin', 'predict:list', undefined, '32'), /Không có dự đoán/);
});

test('chỉ xin Server Members Intent khi đã được cấp', async () => {
  assert.equal(await hasMembersIntent(async () => ({ flags: 1 << 15 })), true);
  assert.equal(await hasMembersIntent(async () => ({ flags: 1 << 19 })), false);
  const { warn } = console;
  console.warn = () => {};
  assert.equal(await hasMembersIntent(async () => { throw new Error('mạng'); }), false);
  console.warn = warn;
});

test('đổi interaction thật của discord.js về dạng thô', async () => {
  const client = new Client({ intents: [] });
  const user = (n) => ({ id: `10${n}`, username: `u${n}`, discriminator: '0', avatar: null });
  const cached = client.guilds._add({ id: '1', name: 'Test', channels: [{ id: '5', type: 0, name: 'c' }], roles: [], members: [] });
  assert.equal(guildInfo(cached).hasChannel('5'), true);
  const receive = (type, data) =>
    new Promise((resolve) => {
      client.once('interactionCreate', (interaction) => resolve(toRaw(interaction)));
      client.actions.InteractionCreate.handle({
        id: '9', application_id: '7', token: 't', type, version: 1, guild_id: '1', channel_id: '5',
        channel: { id: '5', type: 0 }, message: { id: '8', channel_id: '5', author: user(9), content: '', attachments: [], embeds: [] },
        member: { user: user(1), roles: [], permissions: '32', joined_at: new Date().toISOString() },
        locale: 'vi', entitlements: [], authorizing_integration_owners: {}, attachment_size_limit: 1, data,
      });
    });
  const command = await receive(InteractionType.ApplicationCommand, {
    id: '3', name: 'chuyenlinhthach', type: 1,
    options: [{ name: 'thanhvien', type: 6, value: '102' }, { name: 'soluong', type: 4, value: 5 }],
    resolved: { users: { 102: { ...user(2), bot: true } } },
  });
  assert.equal(command.member.permissions, '32');
  assert.equal(command.data.options[1].value, 5);
  assert.equal(command.data.resolved.users['102'].bot, true);
  const select = await receive(InteractionType.MessageComponent, {
    custom_id: 'setup:bot', component_type: 8, values: ['5'], resolved: { channels: { 5: { id: '5', type: 0 } } },
  });
  assert.deepEqual([select.data.custom_id, select.data.values], ['setup:bot', ['5']]);
  const modal = await receive(InteractionType.ModalSubmit, {
    custom_id: 'setup:goal', components: [{ type: 1, components: [{ type: 4, custom_id: 'goal', value: '4' }] }],
  });
  assert.deepEqual(modal.data.components[0].components, [{ custom_id: 'goal', value: '4' }]);
  await client.destroy();
});

test('dự đoán: chưa chọn kênh dự đoán thì đăng ở kênh bot', async () => {
  const { store, submit } = setup();
  store.setChannel(G, 'dong-phu');
  const form = { question: 'Ai thắng?', options: 'A\nB', reward: '50', duration: '1h' };
  assert.match(await submit('admin', 'predict:new', form), /channels\/dong-phu\/messages.*predict:pick/);
});
