import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createApi, createFeatures } from '../src/features/index.js';
import { connect } from '../src/node/db.js';
import { FEUD, likes } from '../src/rules/feud.js';

const G = 'g';
const NOW = Date.parse('2026-01-05T05:00:00Z');
const HOUR = 3_600_000;

function make() {
  let state = 42;
  const dice = { roll: () => (state = (state * 1664525 + 1013904223) % 4294967296) / 4294967296 };
  const db = new DatabaseSync(':memory:');
  const store = connect(db, () => dice.roll());
  const sent = [];
  const api = createApi(async (method, path, body) => {
    sent.push({ method, path, body: JSON.stringify(body) });
    return { id: `m${sent.length}` };
  });
  const features = createFeatures({ store, api, sleep: async () => {}, autoCheckIn: false });
  store.idle(G, 'a', 1, NOW);
  store.idle(G, 'b', 1, NOW);
  const npc = store.npcs(G)[0];
  const bond = (values) => db.prepare('INSERT OR REPLACE INTO npc_bonds (guild_id, npc_id, user_id, points, affection, grudge) VALUES (?, ?, ?, ?, ?, ?)')
    .run(G, npc.id, 'a', values.points ?? 0, values.affection ?? 0, values.grudge ?? 0);
  const grudge = () => db.prepare("SELECT grudge FROM npc_bonds WHERE npc_id = ? AND user_id = 'a'").get(npc.id)?.grudge ?? 0;
  /** Chạy lượt đầu chỉ để hẹn giờ, rồi lượt sau khi đã đến hạn. */
  const run = (at = NOW + FEUD.maxWaitMs + 1) => {
    store.tickFeuds(NOW);
    db.prepare("DELETE FROM cultivators WHERE user_id = 'b'").run();
    db.prepare('UPDATE cultivators SET active_at = ?').run(at);
    return store.tickFeuds(at);
  };
  return { db, store, sent, features, dice, npc, bond, grudge, run };
}

test('động thủ với NPC: bề trên xuất hiện và giận lây, đạo lữ của NPC cũng vậy, cừu hận có trần', () => {
  const { store, db, npc, bond, grudge } = make();
  const [, mate] = store.npcs(G);
  db.prepare('INSERT INTO npc_ties (guild_id, first, second, points, lover) VALUES (?, ?, ?, 90, 1)').run(G, Math.min(npc.id, mate.id), Math.max(npc.id, mate.id));
  assert.equal(store.befriend(G, 'a', npc.id, 'fight', NOW).status, 'ok');
  const elder = db.prepare('SELECT * FROM npc_elders WHERE npc_id = ?').get(npc.id);
  assert.ok(elder.realm >= npc.realm);
  assert.ok(db.prepare("SELECT grudge FROM feuds WHERE kind = 'elder' AND user_id = 'a'").get().grudge > 0);
  assert.ok(db.prepare('SELECT grudge FROM npc_bonds WHERE npc_id = ?').get(mate.id).grudge > 0);

  bond({ grudge: 99 });
  store.befriend(G, 'a', npc.id, 'fight', NOW);
  assert.equal(grudge(), FEUD.max);
});

test('cừu hận tới đỉnh thì quyết chiến, xong hạ xuống và được yên một thời gian', () => {
  const { store, bond, grudge, run } = make();
  bond({ grudge: FEUD.max });
  const [event] = run();
  assert.equal(event.kind, 'showdown');
  assert.equal(event.userId, 'a');
  assert.equal(grudge(), FEUD.grudge.showdown);
  assert.equal(store.tickFeuds(NOW + 2 * FEUD.maxWaitMs + 2).length, 0);
});

test('vừa tri âm vừa thù sâu thì hòa giải hoặc quyết đấu; tri âm có thể mang quà', () => {
  const { bond, grudge, run, dice } = make();
  bond({ grudge: FEUD.bond.torn, affection: FEUD.bond.affection });
  dice.roll = () => 0;
  assert.equal(run()[0].kind, 'forgive');
  assert.equal(grudge(), 0);

  const other = make();
  other.bond({ affection: FEUD.bond.affection });
  other.dice.roll = () => 0;
  assert.equal(other.run()[0].kind, 'care');
});

test('yêu thú bị hạ thì cả loài và đại năng ghi hận', () => {
  const { store, db } = make();
  db.prepare("UPDATE cultivators SET lure = 1, lure_count = 30, realm = 0, can_cot = 500, the_phach = 500 WHERE user_id = 'a'").run();
  let won = false;
  for (let i = 0; i < 20 && !won; i += 1) won = Boolean(store.roam(G, 'a', NOW + i * 10 * HOUR)?.win);
  assert.ok(won);
  const kinds = db.prepare("SELECT kind FROM feuds WHERE user_id = 'a' AND grudge > 0").all().map(({ kind }) => kind);
  assert.ok(kinds.includes('beast') && kinds.includes('overlord'));
});

test('tặng quà: đúng sở thích gấp đôi, đan bồi dưỡng tu vi, mỗi ngày có giới hạn', () => {
  const { store, db, npc } = make();
  db.prepare("INSERT INTO inventory (guild_id, user_id, item, count) VALUES (?, 'a', 'tu_khi', 20)").run(G);
  db.prepare('UPDATE npcs SET qi = 0, tinh_cach = 10 WHERE id = ?').run(npc.id);
  assert.ok(likes({ tinh_cach: 10 }, 'tu_khi'));
  const first = store.giftItemToNpc(G, 'a', npc.id, 'tu_khi', NOW);
  assert.equal(first.liked, true);
  for (let i = 1; i < FEUD.gift.perDay; i += 1) assert.equal(store.giftItemToNpc(G, 'a', npc.id, 'tu_khi', NOW).status, 'ok');
  assert.equal(store.giftItemToNpc(G, 'a', npc.id, 'tu_khi', NOW).status, 'limit');
  assert.equal(store.giftItemToNpc(G, 'a', npc.id, 'tu_khi', NOW + 24 * HOUR).status, 'ok');
  for (let i = 0; i < FEUD.gift.perDay; i += 1) assert.equal(store.giftItemToUser(G, 'a', 'b', 'tu_khi', NOW).status, 'ok');
  assert.equal(store.giftItemToUser(G, 'a', 'b', 'tu_khi', NOW).status, 'limit');
});

test('/anoan, /tangqua và tin đột kích hiển thị được', async () => {
  const { features, sent, bond, db, store } = make();
  bond({ grudge: FEUD.max, affection: 5 });
  db.prepare("INSERT INTO inventory (guild_id, user_id, item, count) VALUES (?, 'a', 'tu_khi', 1)").run(G);
  const base = { id: 'i', token: 't', application_id: 'app', guild_id: G, channel_id: 'c', member: { user: { id: 'a' }, roles: [] } };
  await features.handle({ ...base, type: 2, data: { name: 'anoan' } });
  assert.match(sent.at(-1).body, /Sổ ân oán/);
  assert.match(sent.at(-1).body, /100\/100/);
  await features.handle({ ...base, type: 2, data: { name: 'tangqua', options: [{ name: 'daohuu', value: 'b' }] } });
  assert.match(sent.at(-1).body, /tangqua:b/);
  await features.handle({ ...base, type: 3, data: { custom_id: 'tangqua:b', values: ['tu_khi'] } });
  assert.match(sent.at(-1).body, /Đã tặng/);

  store.setChannel(G, 'c');
  await features.tick(NOW);
  db.prepare('UPDATE cultivators SET active_at = ?').run(NOW + FEUD.maxWaitMs + 1);
  const before = sent.length;
  await features.tick(NOW + FEUD.maxWaitMs + 1);
  assert.ok(sent.slice(before).some(({ body }) => /Ân oán giang hồ/.test(body ?? '')));
});
