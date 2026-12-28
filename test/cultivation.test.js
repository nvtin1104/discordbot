import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../src/config.js';
import { openStore } from '../src/db.js';
import { commandData, createApi, createFeatures, settingsSubcommands } from '../src/features/index.js';
import { ITEMS } from '../src/items.js';
import { REALMS, ROOTS, breakthroughChance, realmCost, tierCost, tierFromQi } from '../src/realms.js';

const G = 'g';
const U = 'u';
const NOW = Date.parse('2026-01-01T05:00:00Z');
const MINUTE = 60_000;

/** Store với bộ sinh ngẫu nhiên điều khiển được. Mặc định 0,5: không nhặt được gì, đột phá đầu thành công. */
function make() {
  const dice = { value: 0.5, next: [] };
  const store = openStore(':memory:', () => dice.next.shift() ?? dice.value);
  const sent = [];
  const roles = [];
  const blocked = new Set();
  const api = createApi(async (method, path, body) => {
    if (blocked.has(path)) throw new Error('thiếu quyền');
    sent.push({ method, path, body: JSON.stringify(body) });
    return { id: `m${sent.length}` };
  });
  const features = createFeatures({ store, api, syncRoles: async (target) => void roles.push(target) });
  let counter = 0;
  const act = async (user, type, data) => {
    counter += 1;
    const before = sent.length;
    const interaction = {
      id: `i${counter}`, application_id: 'app', token: 't', type, guild_id: G, channel_id: 'c',
      member: { user: { id: user, username: user }, permissions: '0' }, data,
    };
    assert.equal(await features.handle(interaction, {}), true);
    return sent.slice(before).map(({ path, body }) => `${path} ${body}`).join('\n');
  };
  return {
    store, features, sent, roles, dice, blocked,
    run: (user, name, options = {}) =>
      act(user, 2, { name, options: Object.entries(options).map(([key, value]) => ({ name: key, value })) }),
    press: (user, customId, values) => act(user, 3, { custom_id: customId, values }),
    /** Nhắn tin đến khi đủ linh khí. */
    fill(user = U, extra = 0) {
      const person = store.getCultivator(G, user);
      store.adjust(G, user, 0);
      let guard = 0;
      while (store.getCultivator(G, user).qi < realmCost(person.realm) + extra && guard < 100_000) {
        store.idle(G, user, 2 ** person.realm, NOW); // cảnh giới cao cần nhiều hơn, tăng để test chạy nhanh
        guard += 1;
      }
    },
    quest(user = U, count = config.breakthrough.messages) {
      for (let i = 0; i < count; i += 1) store.chat(G, user, NOW + i * MINUTE);
    },
  };
}

test('tầng và viên mãn', () => {
  assert.deepEqual(tierFromQi(0, 0), { tier: 1, current: 0, needed: config.realm.baseQi, full: false, extra: 0 });
  assert.equal(tierFromQi(0, config.realm.baseQi).tier, 2);
  assert.equal(tierFromQi(0, realmCost(0) - 1).full, false);
  const over = tierFromQi(0, realmCost(0) + 7);
  assert.deepEqual([over.tier, over.full, over.extra], [12, true, 7]);
});

test('vượt nhiều tầng được thưởng đủ, máy chủ khác không ảnh hưởng', () => {
  const { store } = make();
  store.adjust(G, U, 300);
  store.buy(G, U, 'tu_khi', 1);
  const { grant } = store.useItem(G, U, 'tu_khi', NOW); // 20.000: qua tầng 1 (10.000), chưa qua tầng 2 (11.500)
  assert.deepEqual([grant.before.tier, grant.after.tier, grant.reward], [1, 2, config.realm.tierPoints]);
  assert.equal(store.getMember(G, U).points, config.realm.tierPoints);
  assert.equal(store.getCultivator('khac', U).qi, 0);
});

test('linh khí tin nhắn chờ đủ 60 giây', () => {
  const { store } = make();
  assert.ok(store.chat(G, U, NOW));
  assert.equal(store.chat(G, U, NOW + 59_999), null);
  assert.ok(store.chat(G, U, NOW + 60_000));
});

test('tích trữ khi viên mãn, đột phá xong phần dư đẩy lên nhiều tầng', () => {
  const { store, fill, quest } = make();
  fill(U, tierCost(1, 1) + tierCost(1, 2));
  quest();
  const { qi } = store.getCultivator(G, U);
  assert.equal(store.getCultivator(G, U).realm, 0);
  store.adjust(G, U, 500);
  store.buy(G, U, 'truc_co', 1);
  const points = store.getMember(G, U).points;
  const result = store.breakthrough(G, U, NOW);
  assert.equal(result.status, 'success');
  const after = store.getCultivator(G, U);
  assert.deepEqual([after.realm, after.qi, after.potential], [1, qi - realmCost(0), 3]);
  assert.ok(result.progress.tier >= 3);
  assert.equal(result.reward, 500 + (result.progress.tier - 1) * 2 * config.realm.tierPoints);
  assert.equal(store.getMember(G, U).points, points + result.reward);
  assert.deepEqual(store.bag(G, U), []); // đan đã dùng
  assert.deepEqual([after.quest_messages, after.quest_minutes], [0, 0]);
});

test('thiếu từng điều kiện thì không đột phá được', () => {
  const { store, fill, quest } = make();
  const status = () => store.breakthrough(G, U, NOW).status;
  store.adjust(G, U, 10_000);
  store.buy(G, U, 'truc_co', 1);
  quest(U, 60); // nhắn trước khi viên mãn thì không tính
  assert.equal(store.getCultivator(G, U).quest_messages, 0);
  assert.equal(status(), 'blocked');
  fill();
  const before = store.requirements(G, U, NOW);
  assert.deepEqual([before.progress.full, before.questDone, before.hasPill], [true, false, true]);
  assert.equal(status(), 'blocked');
  for (let i = 0; i < config.breakthrough.minutes; i += 1) store.idle(G, U, 0.5, NOW); // chỉ treo máy cũng đủ nhiệm vụ
  assert.equal(store.requirements(G, U, NOW).ready, true);
  assert.equal(status(), 'success');
  // Không có đan
  const other = make();
  other.fill();
  other.quest();
  const needs = other.store.requirements(G, U, NOW);
  assert.deepEqual([needs.questDone, needs.hasPill, needs.ready], [true, false, false]);
});

test('thất bại: mất đan và linh khí, chờ một giờ, tăng tỉ lệ, không thưởng tầng lần hai', () => {
  const { store, fill, quest, dice } = make();
  fill();
  quest();
  store.adjust(G, U, 5000);
  store.buy(G, U, 'truc_co', 2);
  store.buy(G, U, 'ho_mach', 1);
  store.buy(G, U, 'pha_chuong', 1);
  assert.equal(store.useItem(G, U, 'pha_chuong', NOW).status, 'ok');
  assert.ok(Math.abs(store.requirements(G, U, NOW).chance - 0.95) < 1e-9);
  const { qi } = store.getCultivator(G, U);
  // Có Phá Chướng Đan thì 0,9 vẫn thành công, không có thì thất bại.
  const plain = make();
  plain.fill();
  plain.quest();
  plain.store.adjust(G, U, 5000);
  plain.store.buy(G, U, 'truc_co', 2);
  plain.store.buy(G, U, 'ho_mach', 2);
  assert.equal(plain.store.useItem(G, U, 'ho_mach', NOW).status, 'ok');
  assert.equal(plain.store.useItem(G, U, 'ho_mach', NOW).status, 'active');
  const start = plain.store.getCultivator(G, U).qi;
  plain.dice.next = [0.9];
  const failed = plain.store.breakthrough(G, U, NOW);
  assert.equal(failed.status, 'fail');
  assert.equal(failed.lost, Math.round(realmCost(0) * config.breakthrough.loss * 0.5));
  const row = plain.store.getCultivator(G, U);
  assert.deepEqual([row.realm, row.qi, row.fails, row.guard], [0, start - failed.lost, 1, 0]);
  assert.ok(Math.abs(breakthroughChance(row) - 0.85) < 1e-9);
  assert.equal(plain.store.bag(G, U).find(({ item }) => item === 'truc_co').count, 1);
  const points = plain.store.getMember(G, U).points;
  plain.fill();
  assert.equal(plain.store.getMember(G, U).points, points);
  assert.equal(plain.store.breakthrough(G, U, NOW + 1000).status, 'blocked');
  assert.equal(plain.store.breakthrough(G, U, NOW + config.breakthrough.waitMs).status, 'success');
  dice.next = [0.9];
  assert.equal(store.breakthrough(G, U, NOW).status, 'success');
  assert.equal(store.getCultivator(G, U).qi, qi - realmCost(0));
});

test('cảnh giới cuối không đột phá được nữa', () => {
  const { store, fill } = make();
  store.adjust(G, U, 100_000_000);
  for (const [key, item] of Object.entries(ITEMS)) if (item.price) store.buy(G, U, key, 1);
  let clock = NOW;
  for (let realm = 0; realm < REALMS.length - 1; realm += 1) {
    fill();
    for (let i = 0; i < 1000; i += 1) store.idle(G, U, 1, NOW);
    let tries = 0;
    let result = store.breakthrough(G, U, clock);
    while (result.status === 'fail' && tries < 40) {
      tries += 1;
      if (REALMS[realm + 1].pill) store.buy(G, U, REALMS[realm + 1].pill, 1);
      fill();
      clock += config.breakthrough.waitMs;
      result = store.breakthrough(G, U, clock);
    }
    assert.equal(result.status, 'success', REALMS[realm].name);
  }
  assert.equal(store.getCultivator(G, U).realm, REALMS.length - 1);
  assert.equal(store.requirements(G, U, NOW).max, true);
  assert.equal(store.breakthrough(G, U, NOW).status, 'blocked');
});

test('đan tăng linh khí có giới hạn mỗi ngày, mua cần đủ linh thạch', () => {
  const { store } = make();
  assert.equal(store.buy(G, U, 'tu_khi', 1), false);
  store.adjust(G, U, 3000);
  assert.equal(store.buy(G, U, 'tu_khi', 11), false);
  assert.equal(store.buy(G, U, 'tu_khi', 10), true);
  for (let i = 0; i < config.pillsPerDay; i += 1) assert.equal(store.useItem(G, U, 'tu_khi', NOW).status, 'ok');
  assert.equal(store.useItem(G, U, 'tu_khi', NOW).status, 'limit');
  assert.equal(store.bag(G, U)[0].count, 10 - config.pillsPerDay);
  assert.equal(store.useItem(G, U, 'tu_khi', NOW + 86_400_000).status, 'ok');
  assert.equal(store.useItem(G, U, 'truc_co', NOW).status, 'none');
});

test('Tẩy Tủy Đan luôn đổi sang linh căn khác', () => {
  const { store } = make();
  store.adjust(G, U, 50_000);
  store.buy(G, U, 'tay_tuy', 10);
  for (let i = 0; i < 10; i += 1) {
    const { root } = store.getCultivator(G, U);
    const changed = store.useItem(G, U, 'tay_tuy', NOW).row.root;
    assert.notEqual(changed, root);
    assert.ok(ROOTS[changed]);
  }
});

test('chỉ số: cộng đến khi hết điểm và làm tăng linh khí', async () => {
  const { store, fill, quest, press } = make();
  assert.equal(store.raiseStat(G, U, 'can_cot'), false);
  fill();
  quest();
  store.adjust(G, U, 500);
  store.buy(G, U, 'truc_co', 1);
  store.breakthrough(G, U, NOW);
  const before = store.idle(G, U, 1, NOW).amount;
  await press(U, 'stat:can_cot');
  assert.ok(store.idle(G, U, 1, NOW).amount > before);
  assert.equal(store.raiseStat(G, U, 'potential'), false); // chỉ nhận tên chỉ số
  await press(U, 'stat:can_cot');
  await press(U, 'stat:khi_van');
  assert.match(await press(U, 'stat:khi_van'), /đã hết điểm tiềm năng/);
});

test('nhặt cơ duyên khi chat, tối đa mỗi ngày', () => {
  const { store, dice } = make();
  dice.value = 0;
  let found = 0;
  for (let i = 0; i < 20; i += 1) if (store.chat(G, U, NOW + i * MINUTE).find) found += 1;
  assert.equal(found, config.find.perDay);
  assert.equal(store.bag(G, U).reduce((sum, { count }) => sum + count, 0), found);
  assert.ok(store.chat(G, U, NOW + 86_400_000).find);
});

test('cơ duyên chung: thả ở kênh đang chat, chỉ một người nhận, hết hạn thì tan', async () => {
  const { store, features, sent, press } = make();
  store.setChannel(G, 'bot');
  await features.chatted(G, U, 'chat', NOW); // chỉ hẹn giờ
  assert.equal(sent.length, 0);
  const later = Date.now() + config.drop.maxWaitMs;
  await features.chatted(G, U, 'chat', later);
  const [message] = sent;
  assert.equal(message.path, '/channels/chat/messages');
  const customId = /drop:claim:[\w-]+/.exec(message.body)[0];
  assert.match(await press('a', customId), /nhanh tay nhận được/);
  assert.match(await press('b', customId), /đã có chủ/);
  assert.ok(store.getMember(G, 'a').points >= config.drop.minPoints);
  assert.equal(store.getMember(G, 'b').points, 0);

  await features.idled(G, [{ id: U, rate: 1 }], later + config.drop.maxWaitMs); // treo voice thì thả ở kênh bot
  await features.tick(features.nextDeadline());
  assert.deepEqual([sent.at(-1).method, sent.at(-1).path], ['PATCH', `/channels/bot/messages/m${sent.length - 1}`]);
  assert.match(sent.at(-1).body, /tan biến/);
  assert.equal(features.nextDeadline(), Infinity);
});

test('nhặt đồ báo ở kênh đang chat, lên tầng báo ở kênh bot, chat cấm gửi thì chuyển về kênh bot', async () => {
  const { store, features, sent, dice, blocked } = make();
  store.setChannel(G, 'bot');
  store.getCultivator(G, U);
  const lucky = () => { dice.next = [0.5, 0, 0.5]; };
  lucky();
  await features.chatted(G, U, 'chat', NOW);
  assert.deepEqual(sent.map(({ path }) => path), ['/channels/chat/messages']);
  assert.match(sent[0].body, /gặp cơ duyên/);
  blocked.add('/channels/chat/messages');
  lucky();
  await features.chatted(G, U, 'chat', NOW + MINUTE);
  assert.equal(sent.at(-1).path, '/channels/bot/messages');
  sent.length = 0;
  for (let i = 2; sent.length === 0 && i < 100; i += 1) await features.chatted(G, U, 'chat', NOW + i * MINUTE);
  assert.equal(sent[0].path, '/channels/bot/messages');
  assert.match(sent[0].body, /Luyện Khí tầng 4/);
});

test('lệnh: cửa hàng, túi đồ, đột phá, báo tin và gán role', async () => {
  const { store, fill, quest, run, press, roles } = make();
  assert.match(await run(U, 'cuahang'), /Trúc Cơ Đan/);
  assert.match(await press(U, 'shop:buy', ['truc_co']), /Không đủ linh thạch/);
  assert.match(await press(U, 'shop:buy', ['linh_thao']), /không bán/);
  assert.match(await press(U, 'shop:buy', ['constructor']), /không bán/);
  store.adjust(G, U, 5000);
  assert.match(await press(U, 'shop:more:tu_khi:5'), /Đã mua \*\*5 /);
  assert.match(await press(U, 'shop:more:tu_khi:-5'), /không bán/);
  assert.match(await press(U, 'shop:buy', ['truc_co']), /Đã mua/);
  assert.match(await press(U, 'bag:use', ['tu_khi']), /20\.000 linh khí/);
  assert.match(await run(U, 'dotpha'), /"disabled":true/);
  assert.match(await press(U, 'dotpha:go'), /chưa đủ điều kiện/);
  fill();
  quest();
  assert.match(await run(U, 'dotpha'), /"disabled":false/);
  const done = await press(U, 'dotpha:go');
  assert.match(done, /Thành công/);
  assert.match(done, /channels\/c\/messages.*Thiên địa dị tượng/);
  assert.equal(roles.at(-1).realm, 1);
  assert.match(await run(U, 'hoso'), /Trúc Cơ tầng/);
  assert.match(await run(U, 'top', { loai: 'canhgioi' }), /<@u>: Trúc Cơ/);
  assert.match(await run(U, 'top', { loai: 'linhthach' }), /linh thạch/);
  assert.match(await press(U, 'hoso:canhgioi'), /👉 \*\*Trúc Cơ/);
  assert.match(await press(U, 'hoso:chiso'), /còn lại: \*\*3\*\*/);
});

test('bán vật phẩm nhặt được, không bán được đan', async () => {
  const { store, press, dice } = make();
  // 0: nhặt được; 0: ra vật phẩm; 0,8 rơi vào nhóm linh thảo
  dice.next = [0.5, 0.5, 0, 0, 0.7];
  const { find } = store.chat(G, U, NOW);
  assert.equal(find.item, 'linh_thao');
  assert.match(await press(U, 'bag:sell', ['linh_thao']), /được \*\*80 linh thạch/);
  assert.match(await press(U, 'bag:sell', ['linh_thao']), /không còn món này/);
  store.adjust(G, U, 500);
  store.buy(G, U, 'truc_co', 1);
  assert.match(await press(U, 'bag:sell', ['truc_co']), /không còn món này/);
  assert.equal(store.bag(G, U).length, 1);
});

test('/diemdanh: nhận linh thạch và linh khí một lần mỗi ngày', async () => {
  const { run, roles } = make();
  const first = await run(U, 'diemdanh');
  assert.match(first, /100 linh thạch\*\* và \*\*[\d.]+ linh khí/);
  assert.equal(roles.length, 1);
  assert.match(await run(U, 'diemdanh'), /đã điểm danh/);
});

test('mở dữ liệu của bản cũ: giữ linh thạch và chuỗi, tu luyện từ đầu', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bot-'));
  try {
    const path = join(dir, 'bot.db');
    const old = new DatabaseSync(path);
    old.exec(`
      CREATE TABLE members (guild_id TEXT NOT NULL, user_id TEXT NOT NULL, xp INTEGER NOT NULL DEFAULT 0,
        points INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0), streak INTEGER NOT NULL DEFAULT 0,
        last_day TEXT NOT NULL DEFAULT '', last_message_at INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (guild_id, user_id));
      INSERT INTO members VALUES ('g', 'u', 99999, 1234, 9, '2026-01-01', 0);
    `);
    old.close();
    const store = openStore(path);
    assert.deepEqual({ ...store.getMember(G, U) }, { points: 1234, streak: 9, last_day: '2026-01-01' });
    const person = store.getCultivator(G, U);
    assert.deepEqual([person.realm, person.qi, person.best_tier], [0, 0, 1]);
    store.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('dữ liệu lệnh nằm trong giới hạn của Discord', () => {
  const names = commandData.map(({ name }) => name);
  assert.equal(new Set(names).size, names.length);
  const check = ({ name, description, options = [], choices = [] }) => {
    assert.match(name, /^[a-z0-9-]{1,32}$/);
    assert.ok(description.length <= 100, description);
    assert.ok(choices.length <= 25 && options.length <= 25);
    for (const choice of choices) assert.ok(choice.name.length <= 100);
    const optional = options.findIndex((item) => !item.required);
    if (optional >= 0) assert.ok(options.slice(optional).every((item) => !item.required));
    options.forEach(check);
  };
  [...commandData, ...settingsSubcommands].forEach(check);
});
