import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { connect } from '../src/db.js';
import { createApi, createFeatures } from '../src/features/index.js';
import { BOND, LINES, MEET, NAMES, NPC, affinity, bondLevel, npcPower } from '../src/npc.js';
import { ITEMS } from '../src/items.js';
import { TRAITS } from '../src/personality.js';
import { realmCost } from '../src/realms.js';

const G = 'g';
const NOW = Date.parse('2026-01-05T05:00:00Z');
const MINUTE = 60_000;
const DAY = 86_400_000;

/** Xúc xắc giả ngẫu nhiên nhưng lần nào chạy cũng giống nhau. */
function seeded(seed = 1) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function make(seed) {
  const dice = { roll: seeded(seed) };
  const db = new DatabaseSync(':memory:');
  const store = connect(db, () => dice.roll());
  const sent = [];
  const api = createApi(async (method, path, body) => {
    sent.push({ method, path, body: JSON.stringify(body) });
    return { id: `m${sent.length}` };
  });
  const features = createFeatures({ store, api, sleep: async () => {}, autoCheckIn: false });
  const interact = async (user, extra) => {
    const before = sent.length;
    await features.handle({ id: 'i', application_id: 'app', token: 't', guild_id: G, channel_id: 'c', member: { user: { id: user }, permissions: '0' }, ...extra }, {});
    return sent.slice(before).map(({ body }) => body).join('\n');
  };
  const press = (user, customId, values) => interact(user, { type: 3, data: { custom_id: customId, values } });
  const run = (user, name, options = [], resolved = {}) => interact(user, { type: 2, data: { name, options, resolved } });
  store.idle(G, 'a', 1, NOW);
  return { db, store, sent, features, press, run, dice };
}

test('NPC: dữ liệu đủ lời thoại, tên và vật phẩm có thật', () => {
  for (const key of Object.keys(TRAITS)) assert.ok(LINES[key]?.length, key);
  for (const list of [NAMES.nam, NAMES.nu]) assert.ok(NAMES.ho.length * list.length > NPC.count * 5);
  for (const key of Object.keys(MEET.items)) assert.ok(ITEMS[key] && !ITEMS[key].auto, key);
  assert.deepEqual([-10, 0, 20, 80, 1000].map(bondLevel), [0, 0, 1, 2, 3]);
  const same = { tinh_cach: 1, tinh_cach_phu: 2 };
  assert.equal(affinity(same, same), 1);
  assert.ok(npcPower({ realm: 3, qi: 0 }) > npcPower({ realm: 2, qi: 0 }));
  assert.ok(BOND.partner > BOND.levels.at(-1).points);
});

test('NPC: đủ số, không trùng tên, không vượt giới hạn việc mỗi ngày, không vào bảng xếp hạng', () => {
  const { store, db } = make();
  const people = store.npcs(G);
  assert.equal(people.length, NPC.count);
  assert.equal(new Set(people.map(({ name }) => name)).size, NPC.count);
  store.tickNpcs(NOW);
  let told = 0;
  for (let at = NOW; at < NOW + 0.5 * DAY; at += MINUTE) told += store.tickNpcs(at).filter((event) => event.told).length;
  assert.ok(told <= NPC.newsPerDay);
  const acts = db.prepare('SELECT acts_today FROM npcs').all().map((row) => row.acts_today);
  assert.ok(acts.some((count) => count > 0));
  assert.ok(Math.max(...acts) <= NPC.actsPerDay);
  assert.deepEqual(store.topCultivators(G, 50).map((row) => row.user_id), ['a']);
});

test('NPC: sống lâu dài vẫn đủ số, không vượt trần cảnh giới, linh khí hợp lệ', () => {
  const { store, db } = make(7);
  for (let at = NOW; at < NOW + 120 * DAY; at += 10 * MINUTE) {
    if ((at - NOW) % DAY === 0) store.idle(G, 'a', 1, at);
    store.tickNpcs(at);
  }
  const people = store.npcs(G);
  assert.equal(people.length, NPC.count);
  for (const { realm, qi } of people) assert.ok(realm <= NPC.lead && qi >= 0 && qi <= realmCost(realm));
  assert.ok(db.prepare('SELECT COUNT(*) AS count FROM npc_ties').get().count > 0);
  const present = new Set(people.map(({ id }) => id));
  for (const { first, second } of db.prepare('SELECT * FROM npc_ties').all()) assert.ok(present.has(first) && present.has(second));
});

test('NPC: máy chủ vắng lâu thì nghỉ', () => {
  const { store, db } = make();
  store.tickNpcs(NOW);
  store.tickNpcs(NOW + NPC.quietMs + DAY);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM npcs WHERE acts_today > 0').get().count, 0);
});
