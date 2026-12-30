import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { connect } from '../src/node/db.js';
import { createApi, createFeatures } from '../src/features/index.js';
import { AXES, TRAITS, dread, legacyChoice, natureOf, outcomesFor, rollTraits, willingPrice } from '../src/rules/personality.js';
import { TECHNIQUES } from '../src/rules/techniques.js';

const G = 'g';
const NOW = Date.parse('2026-01-05T05:00:00Z');
const MINUTE = 60_000;
const DAY = 86_400_000;
const { trade } = config.personality;
const id = (key) => Object.keys(TRAITS).indexOf(key) + 1;
const is = (first, second = first) => ({ tinh_cach: id(first), tinh_cach_phu: id(second) });

function make() {
  const dice = { value: 0.5 };
  const db = new DatabaseSync(':memory:');
  const store = connect(db, () => dice.value);
  const sent = [];
  const api = createApi(async (method, path, body) => {
    sent.push({ method, path, body: JSON.stringify(body) });
    return { id: `m${sent.length}` };
  });
  const features = createFeatures({ store, api, sleep: async () => {}, autoCheckIn: false });
  const press = async (user, customId) => {
    const before = sent.length;
    await features.handle({ id: 'i', application_id: 'app', token: 't', type: 3, guild_id: G, channel_id: 'c', member: { user: { id: user }, permissions: '0' }, data: { custom_id: customId } }, {});
    return sent.slice(before).map(({ body }) => body).join('\n');
  };
  /** Người có tính cách và linh thạch cho trước, hạn mức tính từ số linh thạch đó. */
  const person = (user, traits, points, at = NOW) => {
    store.adjust(G, user, points);
    store.idle(G, user, 1, at);
    db.prepare('UPDATE cultivators SET tinh_cach = ?, tinh_cach_phu = ? WHERE user_id = ?').run(traits.tinh_cach, traits.tinh_cach_phu, user);
  };
  const deal = (user, price, worth, expires = NOW + trade.dealMs) =>
    db.prepare("INSERT INTO deals (id, guild_id, user_id, item, count, price, expires_at, worth) VALUES (?, ?, ?, 'huyet_sam', 1, ?, ?, ?)").run(`d${user}${price}`, G, user, price, expires, worth);
  const points = (user) => store.getMember(G, user).points;
  return { db, store, sent, features, press, dice, person, deal, points };
}

test('tính cách: mỗi người có hai tính cách khác nhau, giữ nguyên về sau', () => {
  for (const value of [0, 0.3, 0.5, 0.999]) {
    const { tinh_cach: first, tinh_cach_phu: second } = rollTraits(() => value);
    assert.notEqual(first, second);
    for (const one of [first, second]) assert.ok(one >= 1 && one <= Object.keys(TRAITS).length);
  }
  const { store, dice } = make();
  const { tinh_cach: before } = store.getCultivator(G, 'a');
  dice.value = 0.9;
  assert.equal(store.getCultivator(G, 'a').tinh_cach, before);
  for (const trait of Object.values(TRAITS)) assert.ok(AXES.every((axis) => Math.abs(trait[axis] ?? 0) <= 2));
});

test('tính cách: đổi hướng lịch luyện, đánh hay chạy và truyền thừa', () => {
  const bold = is('dung_manh');
  const wary = is('can_trong');
  assert.ok(dread(bold) < 1 && dread(wary) > 1);
  assert.equal(dread({ tinh_cach: 0, tinh_cach_phu: 0 }), 1);
  const { outcomes } = config.journey;
  assert.ok(outcomesFor(bold, outcomes).beast > outcomes.beast);
  assert.ok(outcomesFor(wary, outcomes).ambush < outcomes.ambush);
  assert.ok(outcomesFor(is('tham_tai'), outcomes).stones > outcomes.stones);
  assert.ok(Object.values(outcomesFor(bold, outcomes)).every((weight) => weight > 0));
  const keyOf = (grade) => Object.keys(TECHNIQUES).find((key) => TECHNIQUES[key].grade === grade);
  const keys = ['hoang', 'thien', 'huyen'].map(keyOf);
  assert.equal(legacyChoice(bold, keys), 1);
  assert.equal(legacyChoice(wary, keys), 0);
});

test('giá tự trả không bao giờ quá giá trị món hàng', () => {
  const keys = Object.keys(TRAITS);
  for (const first of keys) for (const second of keys) for (const formula of [null, 'x']) {
    const price = willingPrice(is(first, second), { worth: 1000, formula });
    assert.ok(price > 0 && price <= 1000 * trade.maxRate, `${first} ${second}`);
  }
  assert.ok(natureOf(is('tham_tai')).greed > 0);
  assert.ok(willingPrice(is('tham_tai'), { worth: 1000 }) < willingPrice(is('hao_sang'), { worth: 1000 }));
});

test('tự mua của thương nhân: chờ chủ nhân trước, đúng hạn mức, tắt được, mỗi món quyết một lần', () => {
  const { store, person, deal, points } = make();
  person('a', is('hao_sang'), 10_000);
  deal('a', 700, 1000, NOW + trade.dealMs + MINUTE);
  assert.equal(store.autoDeals(NOW).length, 0); // còn sớm, để chủ nhân tự chọn
  assert.equal(store.autoDeals(NOW + MINUTE).length, 1);
  assert.equal(points('a'), 9300);
  assert.equal(store.nature(G, 'a', NOW).auto_budget, 10_000 * trade.share - 700);
  deal('a', 1400, 2000); // vượt phần còn lại của hạn mức 2.000
  assert.equal(store.autoDeals(NOW).length, 0);
  assert.equal(points('a'), 9300);
  assert.equal(store.autoDeals(NOW + DAY - 1).length, 0);

  person('dat', is('tham_tai'), 10_000);
  deal('dat', 990, 1000); // quá đắt
  person('tat', is('hao_sang'), 10_000);
  store.setNature(G, 'tat', 'trade_off', 1);
  deal('tat', 100, 1000);
  assert.equal(store.autoDeals(NOW).length, 0);
  assert.deepEqual([points('dat'), points('tat')], [10_000, 10_000]);
});

test('tự trả giá: chỉ cuối phiên, trả vừa đủ, bị vượt giá thì trả lại hạn mức', () => {
  const { store, db, person, points } = make();
  person('a', is('hao_sang'), 100_000);
  person('b', is('tham_tai'), 100_000);
  person('nghi', is('hao_sang'), 100_000, NOW - 2 * trade.activeMs);
  const ends = NOW + trade.auctionMs;
  db.prepare("INSERT INTO auctions (id, guild_id, user_id, item, count, price, expires_at, worth) VALUES ('p', ?, 'a', 'tay_tuy', 1, 3000, ?, 6000)").run(G, ends);
  assert.equal(store.autoBids(ends - trade.auctionMs - MINUTE).length, 0);
  const [bid] = store.autoBids(NOW);
  assert.equal(bid.bidder, 'a');
  assert.equal(bid.price, willingPrice(is('tham_tai'), { worth: 6000 }));
  assert.equal(points('a'), 100_000 - bid.price);
  assert.equal(store.autoBids(NOW + MINUTE).length, 0); // không ai trả cao hơn nữa
  const budget = () => store.nature(G, 'a', NOW).auto_budget;
  const before = budget();
  assert.equal(store.bid('p', G, 'b', bid.price * 2, NOW + MINUTE).status, 'ok');
  assert.equal(points('a'), 100_000);
  assert.equal(budget(), before + bid.price);
});

test('trang tính cách: chọn giới tính, bật tắt lựa chọn, giá trị lạ bị bỏ qua', async () => {
  const { store, press, person } = make();
  person('a', is('hieu_hoc'), 1000);
  assert.match(await press('a', 'hoso:tinhcach'), /Hiếu học/);
  assert.match(await press('a', 'tinhcach:gioi:2'), /Giới tính: \*\*♀️ Nữ/);
  await press('a', 'tinhcach:gioi:9');
  await press('a', 'tinhcach:realm:9');
  assert.match(await press('a', 'tinhcach:mua:1'), /Tự mua bán: \*\*tắt/);
  assert.deepEqual([store.getCultivator(G, 'a').gioi_tinh, store.getCultivator(G, 'a').realm], [2, 0]);
  assert.equal(store.setNature(G, 'a', 'qi', 1), false);
});
