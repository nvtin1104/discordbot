import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { commandData } from '../src/features/commands.js';
import { openStore } from '../src/node/db.js';
import { fight, fighter, monster } from '../src/rules/combat.js';
import { LURES } from '../src/rules/gear.js';
import { willOf } from '../src/rules/journey.js';
import { DAY, G, MINUTE, NOW, U, make } from './helpers.js';

test('lịch luyện: tốn tinh lực, hết thì phải nghỉ hoặc dùng Hồi Lực Đan', () => {
  const { store, dice } = make();
  const { will, cost, regenMs, pillsPerDay } = config.journey;
  dice.value = 0.2; // luôn nhặt được linh thạch
  for (let i = 0; i < will / cost; i += 1) assert.equal(store.roam(G, U, NOW).event, 'stones');
  assert.equal(store.roam(G, U, NOW), null);
  assert.equal(store.roam(G, U, NOW + cost * regenMs - 1), null);
  assert.equal(store.roam(G, U, NOW + cost * regenMs).will.now, 0);
  store.adjust(G, U, 5000);
  store.buy(G, U, 'hoi_luc', 5);
  const at = NOW + cost * regenMs;
  assert.equal(store.useItem(G, U, 'hoi_luc', at).status, 'ok');
  assert.equal(willOf(store.getCultivator(G, U), at).now, 50);
  assert.equal(store.useItem(G, U, 'hoi_luc', at).status, 'ok');
  assert.equal(store.useItem(G, U, 'hoi_luc', at).status, 'useless'); // đang đầy
  store.roam(G, U, at);
  assert.equal(store.useItem(G, U, 'hoi_luc', at).status, 'ok');
  store.roam(G, U, at);
  assert.equal(pillsPerDay, 3);
  assert.equal(store.useItem(G, U, 'hoi_luc', at).status, 'limit');
  assert.equal(willOf(store.getCultivator(G, U), at + 90 * DAY).now, will);
});

test('lịch luyện tự diễn ra khi chat hoặc treo voice, vẫn tốn tinh lực, không còn lệnh', async () => {
  const { store, features, sent, dice, press } = make();
  const { chance, cost, will } = config.journey;
  const now = () => willOf(store.getCultivator(G, U), NOW).now;
  assert.ok(!commandData.some(({ name }) => name === 'lichluyen'));
  store.getCultivator(G, U);
  assert.equal(store.wander(G, U, 'chat', NOW), null); // xúc xắc 0,5: không đi
  assert.equal(now(), will);
  dice.next = [chance.chat - 0.01, 0.2];
  assert.equal(store.wander(G, U, 'chat', NOW).event, 'stones');
  assert.equal(now(), will - cost);
  dice.next = [chance.voice, 0.2];
  assert.equal(store.wander(G, U, 'voice', NOW), null);

  store.setChannel(G, 'bot');
  const real = store.wander;
  const sources = [];
  store.wander = (guild, user, source, at) => {
    sources.push(source);
    dice.next = [0, 0.2];
    return real(guild, user, source, at);
  };
  const trips = () => sent.filter(({ body }) => body?.includes('Lịch luyện')).map(({ path }) => path);
  await features.chatted(G, U, 'c', NOW);
  await features.chatted(G, U, 'c', NOW + 1); // tin không được tính linh khí thì không đi
  await features.idled(G, [{ id: U, rate: 1 }], NOW);
  assert.deepEqual(sources, ['chat', 'voice']);
  assert.deepEqual(trips(), ['/channels/c/messages', '/channels/bot/messages']);
  assert.match(sent.find(({ body }) => body?.includes('Lịch luyện')).body, /linh thạch.*Tinh lực.*tốn 10/);
  assert.match(await press(U, `lich:go:${U}`), /tự diễn ra/);
});

test('gặp yêu thú: đủ sức thì tự đánh, không thì tự trốn, trốn hụt thì bị đánh trước', () => {
  const { store, dice } = make();
  store.getCultivator(G, U);
  dice.value = 0.2;
  dice.next = [0.7]; // gặp yêu thú thường
  const { points } = store.getMember(G, U);
  const won = store.roam(G, U, NOW);
  assert.deepEqual([won.event, won.kind, won.win, won.caught], ['beast', 'thuong', true, undefined]);
  assert.ok(store.getMember(G, U).points > points);
  dice.next = [0.7, 0.99, 0.2]; // Yêu Vương, trốn thoát
  const fled = store.roam(G, U, NOW);
  assert.deepEqual([fled.kind, fled.fled, fled.win], ['boss', true, undefined]);
  dice.next = [0.7, 0.99, 0.99]; // trốn không thoát
  const caught = store.roam(G, U, NOW);
  assert.deepEqual([caught.kind, caught.caught, caught.win], ['boss', true, false]);
});

test('lịch luyện thua không mất đồ, chỉ mất thêm tinh lực và mòn trang bị', async () => {
  const { store, dice, features, sent, charm } = make();
  const { cost, lostWill, gearWearLost } = config.journey;
  store.adjust(G, U, 100_000);
  for (const item of ['truc_co', 'ho_than']) store.buy(G, U, item, 1);
  store.buyGear(G, U, 'mu');
  store.chat(G, U, NOW);
  dice.next = [0.9]; // tập kích
  dice.value = 0.2;
  assert.equal(store.roam(G, U, NOW).event, 'ambush');
  charm(U, 'phu_boss', 2);

  dice.value = 0.05; // thua chắc Yêu Vương, và đủ thấp để tự đi khi chat
  const state = () => {
    const { worn, loose } = store.gear(G, U);
    return { bag: store.bag(G, U).map(({ item, count }) => [item, count]), worn: worn.map(({ id }) => id), loose: loose.length, points: store.getMember(G, U).points };
  };
  const before = state();
  const armor = () => store.gear(G, U).worn.find(({ slot }) => slot === 'ao').durability;
  const [durability, used] = [armor(), store.getCultivator(G, U).will_used];
  assert.equal(store.roam(G, U, NOW).win, false); // Yêu Vương
  assert.deepEqual(state(), before);
  assert.equal(store.getCultivator(G, U).will_used, used + cost + lostWill);
  assert.equal(armor(), durability - gearWearLost);

  await features.chatted(G, U, 'c', NOW + MINUTE);
  assert.match(sent.at(-1).body, /Thất bại.*mất thêm 15 tinh lực/);
});

test('bị đánh trước chỉ chậm một lượt, vẫn thắng được yêu thú thường', () => {
  const store = openStore(':memory:');
  const person = fighter(store.getCultivator(G, U), NOW);
  let wins = 0;
  for (let i = 0; i < 500; i += 1) {
    const enemy = monster(store.getCultivator(G, U), 'thuong', Math.random);
    enemy.attack *= config.journey.ambushAttack;
    wins += fight({ ...person, delay: 1 }, enemy, Math.random).win ? 1 : 0;
  }
  assert.ok(wins > 450, String(wins));
});

test('đan dụ yêu phải lắp vào ô mới dùng được, gọi đúng loại', async () => {
  const { store, press, dice, hunt } = make();
  store.adjust(G, U, 5000);
  store.buy(G, U, 'phu_tinhanh', 8);
  assert.match(await press(U, 'gear:wear', ['lure:phu_tinhanh']), /Đã lắp 5/);
  assert.equal(store.loadLure(G, U, 'phu_tinhanh').status, 'full');
  assert.equal(store.gear(G, U).used, 1); // vật phẩm không đặc biệt cùng loại chỉ chiếm 1 slot, đan đã lắp không chiếm chỗ
  assert.equal(store.roam(G, U, NOW).kind, 'tinhanh');
  assert.equal(store.getCultivator(G, U).lure_count, 4);
  store.buy(G, U, 'phu_thuong', 2);
  assert.equal(store.loadLure(G, U, 'phu_thuong').count, 2); // đổi loại thì loại cũ về túi
  assert.equal(store.bag(G, U).find(({ item }) => item === 'phu_tinhanh').count, 7);
  assert.equal(LURES[store.getCultivator(G, U).lure], 'phu_thuong');
  assert.equal(store.loadLure(G, U, 'truc_co').status, 'none');
  dice.value = 0.2;
  assert.equal(hunt('khac').win, true);
});
