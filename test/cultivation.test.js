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
import { fight, fighter } from '../src/combat.js';
import { PATHS, REALMS, ROOTS, breakthroughChance, quest as questOf, realmCost, tierCost, tierFromQi } from '../src/realms.js';

const G = 'g';
const U = 'u';
const NOW = Date.parse('2026-01-01T05:00:00Z');
const MINUTE = 60_000;
const DAY = 86_400_000;
const JOINED = NOW - 1000 * DAY;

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
      member: { user: { id: user, username: user }, permissions: '0', joined_at: new Date(JOINED).toISOString() }, data,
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
        store.idle(G, user, 5 * 2 ** person.realm, NOW); // cảnh giới cao cần nhiều hơn, tăng để test chạy nhanh
        guard += 1;
      }
    },
    quest(user = U, count = config.breakthrough.messages, start = NOW) {
      for (let i = 0; i < count; i += 1) store.chat(G, user, start + i * MINUTE);
    },
    /** Đủ đan, Yêu Đan, điểm săn yêu và điểm tỉ thí cho cảnh giới hiện tại. */
    supply(user = U) {
      const { realm } = store.getCultivator(G, user);
      store.adjust(G, user, ITEMS[REALMS[realm + 1].pill].price);
      store.buy(G, user, REALMS[realm + 1].pill, 1);
      dice.value = 0.2; // đánh trước, thắng yêu thú thường và luôn rơi Yêu Đan
      const need = questOf(realm);
      for (let i = 0; i < Math.max(need.kills, need.cores); i += 1) {
        assert.equal(store.hunt(G, user, 'thuong', NOW + (realm * 100 + i) * DAY).win, true);
      }
      for (let i = 0; i < need.pk; i += 1) store.spar(G, user, `ban${i}`, NOW + (realm * 100 + i) * DAY);
      dice.value = 0.5;
    },
    needs: (at = NOW, joined = JOINED) => store.requirements(G, U, at, joined),
    go: (path = 'nhan', at = NOW) => store.breakthrough(G, U, path, at, JOINED),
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
  store.adjust(G, U, 1200);
  store.buy(G, U, 'boi_nguyen', 1);
  const { grant } = store.useItem(G, U, 'boi_nguyen', NOW); // 100.000: qua tầng 1 (50.000), chưa qua tầng 2 (57.500)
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
  const { store, fill, quest, supply, go } = make();
  supply();
  fill(U, tierCost(1, 1) + tierCost(1, 2));
  quest();
  const { qi } = store.getCultivator(G, U);
  const { points } = store.getMember(G, U);
  const result = go();
  assert.equal(result.status, 'success');
  const after = store.getCultivator(G, U);
  assert.deepEqual([after.realm, after.qi, after.potential], [1, qi - realmCost(0), PATHS.nhan.potential]);
  assert.ok(result.progress.tier >= 3);
  assert.equal(result.reward, 500 + (result.progress.tier - 1) * 2 * config.realm.tierPoints);
  assert.equal(store.getMember(G, U).points, points + result.reward);
  assert.equal(store.bag(G, U).some(({ item }) => item === 'truc_co'), false);
  for (const key of ['messages', 'minutes', 'talk', 'live', 'kills', 'pk']) assert.equal(after[`quest_${key}`], 0);
});

test('thiếu từng yêu cầu thì không đột phá được', () => {
  const { store, fill, quest, supply, needs, go } = make();
  quest(U, 120, NOW - DAY); // nhắn trước khi viên mãn thì không tính
  assert.equal(store.getCultivator(G, U).quest_messages, 0);
  fill();
  assert.equal(needs().progress.full, true);
  quest();
  assert.deepEqual([needs().activities, needs().paths.nhan.ready, go().status], [1, false, 'blocked']);
  supply();
  assert.equal(needs().paths.nhan.ready, true);
  assert.equal(needs(NOW, NOW - 0.5 * DAY).paths.nhan.ready, false); // mới vào máy chủ
  assert.equal(needs(NOW, null).paths.nhan.ready, false);
  assert.equal(go('constructor').status, 'blocked');
  assert.equal(go('').status, 'blocked');
  assert.equal(go().status, 'success');
});

test('mỗi loại hoạt động đều dùng được, tính riêng nói chuyện và live', () => {
  const b = config.breakthrough;
  for (const [flags, count, key] of [[{}, b.minutes, 'minutes'], [{ talk: true }, b.talk, 'talk'], [{ live: true }, b.live, 'live']]) {
    const { store, fill, needs } = make();
    fill();
    const before = needs().has[key];
    for (let i = before; i < count - 1; i += 1) store.idle(G, U, 0.5, NOW, flags);
    assert.equal(needs().activities, 0, key);
    store.idle(G, U, 0.5, NOW, flags);
    assert.equal(needs().activities, 1, key);
  }
});

test('Địa đạo và Thiên đạo cần nhiều hơn, cộng chỉ số vĩnh viễn nhiều hơn', () => {
  const { store, fill, quest, supply, needs, go } = make();
  supply();
  fill();
  quest();
  assert.deepEqual(Object.values(needs().paths).map(({ ready }) => ready), [true, false, false]);
  fill(U, Math.round(realmCost(0) * 0.5) + 1);
  assert.deepEqual(Object.values(needs().paths).map(({ ready }) => ready), [true, true, false]);
  assert.equal(needs().activities, 1);
  fill(U, Math.round(realmCost(0) * 1.2) + 1); // treo voice để đủ linh khí nên xong thêm một hoạt động
  assert.equal(needs().activities, 2);
  const { paths } = needs();
  assert.equal(paths.thien.ready, true);
  assert.ok(paths.nhan.chance > paths.dia.chance && paths.dia.chance > paths.thien.chance);
  const before = store.getCultivator(G, U);
  assert.equal(go('thien').status, 'success');
  const after = store.getCultivator(G, U);
  assert.equal(after.qi, before.qi - paths.thien.qi);
  assert.deepEqual([after.dao_thien, after.dao_speed, after.dao_hp, after.potential], [1, 12, 25, 8]);
  assert.ok(fighter(after).hp > fighter({ ...after, dao_hp: PATHS.nhan.hp }).hp);
});

test('thất bại: mất đan và linh khí, giữ Yêu Đan, chờ rồi thử lại với tỉ lệ cao hơn', () => {
  const { store, fill, quest, supply, needs, go, dice } = make();
  supply();
  fill();
  quest();
  store.adjust(G, U, 5000);
  store.buy(G, U, 'truc_co', 1);
  store.buy(G, U, 'ho_mach', 2);
  store.buy(G, U, 'pha_chuong', 1);
  assert.equal(store.useItem(G, U, 'ho_mach', NOW).status, 'ok');
  assert.equal(store.useItem(G, U, 'ho_mach', NOW).status, 'active');
  const start = store.getCultivator(G, U);
  const { cores } = needs().has;
  dice.next = [0.9];
  const failed = go();
  assert.equal(failed.status, 'fail');
  assert.equal(failed.lost, Math.round(realmCost(0) * config.breakthrough.loss * 0.5));
  const row = store.getCultivator(G, U);
  assert.deepEqual([row.realm, row.qi, row.fails, row.guard], [0, start.qi - failed.lost, 1, 0]);
  assert.ok(Math.abs(breakthroughChance(row, 'nhan') - 0.85) < 1e-9);
  assert.deepEqual([needs().has.pill, needs().has.cores], [1, cores]);
  const { points } = store.getMember(G, U);
  fill();
  assert.equal(store.getMember(G, U).points, points); // lên lại tầng cũ không được thưởng nữa
  assert.equal(go('nhan', NOW + 1000).status, 'blocked');
  store.useItem(G, U, 'pha_chuong', NOW);
  dice.next = [0.99]; // 80% + 5% + 15% = 100%
  assert.equal(go('nhan', NOW + config.breakthrough.waitMs).status, 'success');
});

test('đi hết 13 cảnh giới', () => {
  const { store, fill, supply, needs, go, dice } = make();
  for (let realm = 0; realm < REALMS.length - 1; realm += 1) {
    supply();
    fill();
    const need = questOf(realm);
    const flags = { talk: true, live: true };
    for (let i = 0; i < need.minutes; i += 1) store.idle(G, U, 0.5, NOW, flags);
    dice.next = [0];
    assert.equal(go().status, 'success', REALMS[realm].name);
  }
  assert.equal(store.getCultivator(G, U).realm, REALMS.length - 1);
  assert.equal(needs().max, true);
  assert.equal(go().status, 'blocked');
});

test('đan tăng tốc: đúng nguồn, cộng dồn thời gian, có giới hạn, hết hạn thì thôi', () => {
  const { store } = make();
  store.adjust(G, U, 100_000);
  const voice = (at) => store.idle(G, U, 1, at).amount;
  const chat = (at) => store.chat(G, U, at).amount;
  const [plainVoice, plainChat] = [voice(NOW), chat(NOW)];
  store.buy(G, U, 'an_than', 10);
  store.buy(G, U, 'tu_linh', 1);
  const first = store.useItem(G, U, 'an_than', NOW);
  assert.equal(voice(NOW + MINUTE), plainVoice * 2);
  assert.equal(chat(NOW + MINUTE), plainChat);
  assert.equal(store.useItem(G, U, 'an_than', NOW).until, first.until + 2 * 60 * MINUTE);
  let used = 2;
  while (store.useItem(G, U, 'an_than', NOW).status === 'ok') used += 1;
  assert.equal(used, 6);
  assert.equal(store.bag(G, U).find(({ item }) => item === 'an_than').count, 4); // bị từ chối thì không mất đan
  store.useItem(G, U, 'tu_linh', NOW);
  assert.equal(voice(NOW + 2 * MINUTE), plainVoice * 2.5);
  assert.equal(chat(NOW + 2 * MINUTE), Math.round(plainChat * 1.5));
  assert.equal(voice(NOW + DAY), plainVoice);
});

test('săn yêu: thưởng khi thắng, chờ giữa hai lần và giới hạn mỗi ngày', async () => {
  const { store, run, dice } = make();
  dice.value = 0.2;
  const won = store.hunt(G, U, 'thuong', NOW);
  assert.deepEqual([won.win, won.kills, won.cores], [true, 1, 1]);
  assert.equal(store.getMember(G, U).points, won.points);
  assert.equal(store.hunt(G, U, 'thuong', NOW + 1000).status, 'wait');
  for (let i = 1; i < config.hunt.perDay; i += 1) assert.equal(store.hunt(G, U, 'thuong', NOW + i * config.hunt.waitMs).status, 'ok');
  assert.equal(store.hunt(G, U, 'thuong', NOW + 60 * config.hunt.waitMs).status, 'limit');
  const { quest_kills: kills } = store.getCultivator(G, U);
  const lost = store.hunt(G, U, 'boss', NOW + DAY);
  assert.deepEqual([lost.win, lost.points], [false, undefined]);
  assert.equal(store.getCultivator(G, U).quest_kills, kills);
  assert.match(await run('khac', 'sanyeu', { loai: 'thuong' }), /Thắng!/);
  assert.match(await run('khac', 'sanyeu', { loai: 'thuong' }), /hồi sức/);
});

test('độ khó yêu thú: thường dễ, tinh anh ngang sức, boss khó', () => {
  const store = openStore(':memory:');
  const rate = (kind) => {
    let wins = 0;
    for (let i = 0; i < 400; i += 1) wins += store.hunt(G, `u${i}`, kind, NOW).win ? 1 : 0;
    return wins / 400;
  };
  assert.ok(rate('thuong') > 0.8);
  const elite = openStore(':memory:');
  let wins = 0;
  for (let i = 0; i < 400; i += 1) wins += elite.hunt(G, `u${i}`, 'tinhanh', NOW).win ? 1 : 0;
  assert.ok(wins > 120 && wins < 280, `${wins}`);
  const strong = { hp: 5000, attack: 500, defense: 400, crit: 0 };
  assert.equal(fight(strong, { hp: 500, attack: 60, defense: 40, crit: 0 }, () => 0.9).win, true);
});

test('tỉ thí: chỉ người được mời nhận, mỗi cặp tính một trận mỗi ngày', async () => {
  const { store, run, press } = make();
  const invite = async (from, to) => /pk:yes:([\w:]+)/.exec(await run(from, 'pk', { doithu: to }))[1];
  assert.match(await run('a', 'pk', { doithu: 'a' }), /thành viên khác/);
  const id = await invite('a', 'b');
  assert.match(await press('c', `pk:yes:${id}`), /không dành cho bạn/);
  assert.match(await press('a', `pk:yes:${id}`), /không dành cho bạn/);
  assert.match(await press('b', `pk:yes:${id}`), /chiến thắng.*2 điểm tỉ thí/);
  assert.match(await press('b', `pk:yes:${id}`), /vừa tỉ thí xong/);
  const scores = () => ['a', 'b'].map((user) => store.getCultivator(G, user).quest_pk).sort();
  assert.deepEqual(scores(), [1, 2]);
  assert.equal(store.spar(G, 'b', 'a', Date.now() + config.pk.waitMs).counted, false); // đổi chiều vẫn là một cặp
  assert.deepEqual(scores(), [1, 2]);
  assert.equal(store.spar(G, 'a', 'b', Date.now() + 2 * DAY).counted, true);
  assert.match(await press('b', `pk:no:${await invite('a', 'b')}`), /đã từ chối/);
  assert.match(await press('b', 'pk:yes:a:b:1'), /hết hạn/);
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
  const { store, fill, quest, supply, go, press } = make();
  assert.equal(store.raiseStat(G, U, 'can_cot'), false);
  supply();
  fill();
  quest();
  go();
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
  for (let i = 2; sent.length === 0 && i < 1000; i += 1) await features.chatted(G, U, 'chat', NOW + i * MINUTE);
  assert.equal(sent[0].path, '/channels/bot/messages');
  assert.match(sent[0].body, /Luyện Khí tầng 4/);
});

test('lệnh: cửa hàng, túi đồ, đột phá, báo tin và gán role', async () => {
  const { store, fill, quest, supply, run, press, roles } = make();
  assert.match(await run(U, 'cuahang'), /Trúc Cơ Đan/);
  assert.match(await press(U, 'shop:buy', ['truc_co']), /Không đủ linh thạch/);
  assert.match(await press(U, 'shop:buy', ['linh_thao']), /không bán/);
  assert.match(await press(U, 'shop:buy', ['constructor']), /không bán/);
  store.adjust(G, U, 5000);
  assert.match(await press(U, 'shop:more:tu_khi:5'), /Đã mua \*\*5 /);
  assert.match(await press(U, 'shop:more:tu_khi:-5'), /không bán/);
  assert.match(await press(U, 'shop:buy', ['truc_co']), /Đã mua/);
  assert.match(await press(U, 'bag:use', ['tu_khi']), /20\.000 linh khí/);
  assert.doesNotMatch(await run(U, 'dotpha'), /"disabled":false/);
  assert.match(await press(U, 'dotpha:go:nhan'), /chưa đủ điều kiện/);
  supply();
  fill();
  quest();
  assert.match(await run(U, 'dotpha'), /"disabled":false/);
  const done = await press(U, 'dotpha:go:nhan');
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

test('bảng tu luyện của bản trước được thêm cột mới, giữ tu vi', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bot-'));
  try {
    const path = join(dir, 'bot.db');
    openStore(path).close();
    const old = new DatabaseSync(path);
    const columns = old.prepare("SELECT name FROM pragma_table_info('cultivators')").all().map(({ name }) => name);
    for (const name of columns.slice(columns.indexOf('finds_today') + 1)) old.exec(`ALTER TABLE cultivators DROP COLUMN ${name}`);
    old.exec("INSERT INTO cultivators (guild_id, user_id, realm, qi, root) VALUES ('g', 'u', 2, 777, 1)");
    old.close();
    const store = openStore(path);
    const person = store.getCultivator(G, U);
    assert.deepEqual([person.realm, person.qi, person.dao_hp, person.quest_pk], [2, 777, 0, 0]);
    assert.equal(store.hunt(G, U, 'thuong', NOW).status, 'ok');
    store.close();
    openStore(path).close(); // mở lần nữa không thêm cột trùng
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
