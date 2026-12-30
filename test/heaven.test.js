import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import catalog from '../src/catalog/thien-co.json' with { type: 'json' };
import { connect } from '../src/node/db.js';
import { createApi, createFeatures } from '../src/features/index.js';
import { GIFTS, OMENS } from '../src/store/heaven.js';
import { ITEMS } from '../src/rules/items.js';

const G = 'g';
const NOW = Date.parse('2026-01-01T05:00:00Z');
const MINUTE = 60_000;
const DAY = 86_400_000;
const { maxWaitMs, quietMs } = catalog.settings;

function make() {
  const dice = { value: 0.5 };
  const db = new DatabaseSync(':memory:');
  const store = connect(db, () => dice.value);
  const sent = [];
  const api = createApi(async (method, path, body) => {
    sent.push(JSON.stringify(body));
    return { id: `m${sent.length}` };
  });
  const features = createFeatures({ store, api, sleep: async () => {}, autoCheckIn: false });
  /** Vị trí xúc xắc để `kind` trúng, khi mọi lần bốc dùng chung một giá trị. */
  const aim = (kind) => {
    const all = Object.entries({ ...GIFTS, ...OMENS });
    const total = all.reduce((sum, [, { weight }]) => sum + weight, 0);
    const before = all.slice(0, all.findIndex(([key]) => key === kind)).reduce((sum, [, { weight }]) => sum + weight, 0);
    dice.value = (before + 0.5) / total;
  };
  return { db, store, sent, features, dice, aim };
}

test('thiên cơ: tặng cả người offline, bỏ qua người chưa tu luyện, không phát trùng', () => {
  const { store, aim, dice } = make();
  store.idle(G, 'online', 1, NOW);
  store.idle(G, 'offline', 1, NOW - 100 * DAY);
  store.getCultivator(G, 'chua');
  assert.deepEqual(store.rollHeaven(NOW), []); // lần đầu chỉ hẹn giờ
  aim('linh_vu');
  const before = store.getCultivator(G, 'offline').qi;
  const [gift, ...rest] = store.rollHeaven(NOW + maxWaitMs);
  dice.value = 0.5;
  assert.equal(rest.length, 0);
  assert.deepEqual([gift.type, gift.kind, gift.people], ['gift', 'linh_vu', 2]);
  assert.ok(store.getCultivator(G, 'offline').qi > before);
  assert.equal(store.getCultivator(G, 'chua').qi, 0);
  assert.deepEqual(store.rollHeaven(NOW + maxWaitMs), []);
});

test('thiên cơ: bot tắt lâu chỉ phát một lần, máy chủ vắng quá lâu thì ngưng', () => {
  const { store } = make();
  store.idle(G, 'a', 1, NOW);
  store.rollHeaven(NOW);
  assert.equal(store.rollHeaven(NOW + 3 * DAY).length, 1);
  assert.equal(store.rollHeaven(NOW + 3 * DAY + MINUTE).length, 0);
  assert.equal(store.rollHeaven(NOW + quietMs + DAY).length, 0);
});

test('thiên cơ: vật phẩm có thật và không tự dùng, vào túi từng người', () => {
  for (const { items = {} } of Object.values(GIFTS)) {
    for (const key of Object.keys(items)) assert.ok(ITEMS[key] && !ITEMS[key].auto, key);
  }
  const { store, aim } = make();
  store.idle(G, 'a', 1, NOW);
  store.rollHeaven(NOW);
  aim('ban_dan');
  const [{ item, count }] = store.rollHeaven(NOW + maxWaitMs);
  assert.deepEqual(store.bag(G, 'a'), [{ item, count }]);
});

test('dị tượng: linh triều tăng linh khí, hết giờ thì thôi, an hòa chặn kiếp nạn', () => {
  const { store, db, dice } = make();
  const gain = (at) => store.idle(G, 'a', 1, at).amount;
  const base = gain(NOW);
  const appear = (kind) => db.prepare('INSERT OR REPLACE INTO omens VALUES (?, ?, ?)').run(G, kind, NOW + 10 * MINUTE);
  appear('linh_trieu');
  assert.ok(Math.abs(gain(NOW + MINUTE) / base - OMENS.linh_trieu.qi) < 0.01);
  assert.equal(gain(NOW + 11 * MINUTE), base);
  db.prepare('UPDATE cultivators SET realm = 1, truc_co = 1').run();
  dice.value = 0;
  appear('an_hoa');
  assert.equal(store.idle(G, 'a', 1, NOW + 2 * MINUTE).woe, null);
  assert.ok(store.idle(G, 'a', 1, NOW + 11 * MINUTE).woe);
});

test('thiên cơ: báo một tin, không nhắc tên ai', async () => {
  const { store, features, sent, aim } = make();
  store.setChannel(G, 'bot');
  store.idle(G, 'a', 1, NOW);
  store.rollHeaven(NOW);
  aim('thach_vu');
  await features.tick(NOW + maxWaitMs);
  const texts = sent.filter((text) => text.includes(GIFTS.thach_vu.name));
  assert.equal(texts.length, 1);
  assert.match(texts[0], /"parse":\[\]/);
  assert.ok(store.getMember(G, 'a').points > 0);
});
