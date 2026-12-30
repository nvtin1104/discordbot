import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { FORMULAS } from '../src/rules/alchemy.js';
import { ITEMS } from '../src/rules/items.js';
import { DAY, G, NOW, U, make } from './helpers.js';

test('thương nhân: chỉ người gặp mua được, mua một lần', async () => {
  const { store, press, dice, sent, features } = make();
  store.getCultivator(G, U);
  const real = store.wander;
  store.wander = (guild, user, source, at) => {
    dice.next = [0, 0.15, 0.65, 0]; // đi, gặp thương nhân bán Băng Tâm Thảo, giá thấp nhất
    return real(guild, user, source, at);
  };
  await features.chatted(G, U, 'c', Date.now());
  const [, id] = sent.map(({ body }) => body?.match(/thuongnhan:([\w-]+)/)).find(Boolean);
  assert.match(await press('khac', `thuongnhan:${id}`), /không phải của bạn/);
  store.adjust(G, U, -1_000_000);
  assert.match(await press(U, `thuongnhan:${id}`), /Không đủ linh thạch/);
  store.adjust(G, U, 1000);
  assert.match(await press(U, `thuongnhan:${id}`), /đã mua/);
  assert.equal(store.getMember(G, U).points, 1000 - 700 * config.trade.minRate);
  assert.deepEqual(store.bag(G, U).filter(({ item }) => item === 'bang_tam'), [{ item: 'bang_tam', count: 6 }]);
  assert.match(await press(U, `thuongnhan:${id}`), /không phải của bạn/);
});

test('đấu giá: giữ linh thạch, trả lại người bị vượt giá, hết giờ thì giao hàng', async () => {
  const { store, press, dice, sent, features, run } = make();
  store.setOption(G, 'heaven_channel', 'troi');
  const start = Date.now();
  const real = store.wander;
  store.wander = (guild, user, source, at) => {
    dice.next = [0, 0.185, 0.57]; // đi, gặp đấu giá Cửu Thiên Tiên Thảo
    return real(guild, user, source, at);
  };
  await features.chatted(G, U, 'c', start);
  const [, id, low] = sent.map(({ body }) => body?.match(/daugia:([\w-]+):(\d+)/)).find(Boolean);
  assert.equal(Number(low), 5000 * config.trade.startRate);
  assert.ok(sent.some(({ path, body }) => path === '/channels/troi/messages' && /Phiên đấu giá/.test(body)));
  assert.ok(store.nextDeadline() <= start + config.trade.auctionMs);
  for (const [who, points] of [['a', 10_000], ['b', 10_000], ['c', 0]]) store.adjust(G, who, points);
  const points = (who) => store.getMember(G, who).points;
  const poor = points('c');
  assert.match(await press('a', `daugia:${id}:${low}`), /<@a>/);
  assert.equal(points('a'), 7500);
  assert.match(await press('a', `daugia:${id}:9000`), /cao nhất rồi/);
  for (const amount of ['2600', '-5', 'x', '9999.5']) assert.match(await press('b', `daugia:${id}:${amount}`), /trả cao hơn/);
  assert.match(await press('c', `daugia:${id}:3000`), /Không đủ linh thạch/);
  assert.equal(points('c'), poor);
  await press('b', `daugia:${id}:3000`);
  assert.deepEqual([points('a'), points('b')], [10_000, 7000]);
  // Trả giá sát giờ thì phiên kéo dài.
  const late = start + config.trade.auctionMs - 1000;
  assert.equal(store.bid(id, G, 'a', 4000, late).auction.expires_at, late + config.trade.lateMs);
  // Mỗi máy chủ một phiên: gặp phiên khác lúc này thì thành thương nhân.
  store.getCultivator(G, 'b');
  dice.next = [0.185];
  assert.equal(store.roam(G, 'b', start).event, 'merchant');
  dice.next = [];
  await features.tick(late + config.trade.lateMs + 1);
  assert.deepEqual([points('a'), points('b')], [6000, 10_000]);
  assert.deepEqual(store.bag(G, 'a'), [{ item: 'tien_thao', count: 2 }]);
  assert.match(sent.at(-1).body, /<@a>.*thắng đấu giá/);
  assert.match(await press('b', `daugia:${id}:9000`), /đã kết thúc/);
  assert.match(await run('b', 'thiendao'), /thắng đấu giá.*trả \*\*3\.000/);
  await features.tick(late + 10 * DAY);
  assert.equal(points('a'), 6000);
});

test('túi đồ đầy mọi loại đan vẫn trong giới hạn của Discord', async () => {
  const { store, run, press, sent } = make();
  store.bag = () => Object.keys(ITEMS).map((item) => ({ item, count: 99 }));
  await run(U, 'tuido');
  const { data } = JSON.parse(sent.at(-1).body);
  assert.ok(data.embeds[0].description.length <= 4096 && data.components.length <= 5);
  const menus = data.components.map(({ components: [menu] }) => menu).filter(({ options }) => options);
  assert.equal(new Set(menus.map(({ custom_id: id }) => id)).size, menus.length);
  for (const action of ['bag:more', 'bag:drop']) {
    await press(U, action);
    const { data: view } = JSON.parse(sent.at(-1).body);
    assert.ok(view.components.length <= 5);
    menus.push(...view.components.map(({ components: [menu] }) => menu).filter(({ options }) => options));
  }
  for (const { options } of menus) {
    assert.ok(options.length <= 25);
    for (const { label, description } of options) assert.ok(label.length <= 100 && description.length <= 100);
  }
  const person = store.getCultivator(G, U);
  store.formulas = () => ({ row: { ...person, alchemy_exp: 900 }, known: Object.keys(FORMULAS).map((key) => ({ key, exp: 34, mastery: 3 })) });
  let shown = 0;
  for (let page = 0; page < 6; page += 1) {
    await press(U, `luyendan:page:${page}`);
    const { data: view } = JSON.parse(sent.at(-1).body);
    const { description } = view.embeds[0];
    assert.ok(description.length < 4096 && /dược liệu gặp khi lịch luyện/.test(description));
    shown += view.components[0].components[0].options.length;
  }
  assert.equal(shown, Object.keys(FORMULAS).length);
});

test('cửa hàng: mọi món đều có trong menu, mỗi menu không quá 25', async () => {
  const { run, press, store, sent } = make();
  await run(U, 'cuahang');
  const { data } = JSON.parse(sent.at(-1).body);
  const menus = data.components.map(({ components: [first] }) => first.options).filter(Boolean);
  assert.ok(menus.length === 2 && menus.every((options) => options.length <= 25));
  const sold = Object.keys(ITEMS).filter((key) => ITEMS[key].price);
  assert.deepEqual(menus.flat().map(({ value }) => value).sort(), sold.sort());
  assert.ok(data.embeds[0].description.length <= 4096);
  store.adjust(G, U, 60);
  assert.match(await press(U, 'shop:pick', ['hoi_linh']), /Đã mua/);
});

test('bán vật phẩm nhặt được và đan thừa, vứt đồ thì hỏi lại', async () => {
  const { store, press, dice } = make();
  // 0: nhặt được; 0: ra vật phẩm; 0,8 rơi vào nhóm linh thảo
  store.getCultivator(G, U);
  dice.next = [0.5, 0, 0, 0, 0.7];
  const { find } = store.chat(G, U, NOW);
  assert.deepEqual(find.items.map(({ item }) => item), ['linh_thao']);
  assert.match(await press(U, 'bag:sell', ['linh_thao']), /được \*\*80 linh thạch/);
  assert.match(await press(U, 'bag:sell', ['linh_thao']), /không còn món này/);
  store.adjust(G, U, 500);
  store.buy(G, U, 'truc_co', 1);
  assert.match(await press(U, 'bag:sell', ['truc_co']), /được \*\*50 linh thạch/);
  assert.equal(store.bag(G, U).length, 0);

  store.adjust(G, U, 2000);
  store.buy(G, U, 'pha_chuong', 2);
  const { points } = store.getMember(G, U);
  assert.match(await press(U, 'bag:drop'), /bag:pick/);
  assert.match(await press(U, 'bag:pick', ['pha_chuong']), /Vứt hết \*\*2 .*bag:toss:pha_chuong/);
  assert.equal(store.bag(G, U)[0].count, 2); // chưa xác nhận thì còn nguyên
  assert.match(await press(U, 'bag:toss:pha_chuong'), /Đã vứt 2/);
  assert.deepEqual([store.bag(G, U).length, store.getMember(G, U).points], [0, points]);
  assert.match(await press(U, 'bag:toss:pha_chuong'), /không còn món này/);
  assert.match(await press(U, 'bag:back'), /Túi trống/);
});

test('mọi món nằm được trong túi đều bán được, đan phẩm cao được giá hơn', () => {
  for (const [key, { auto, sell, price }] of Object.entries(ITEMS)) {
    assert.ok(sell > 0 || auto, key);
    if (price && sell) assert.ok(sell < price, key);
  }
  assert.ok(ITEMS.pha_chuong_p9.sell > ITEMS.pha_chuong.sell);
});
