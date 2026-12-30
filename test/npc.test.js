import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { connect } from '../src/node/db.js';
import { createApi, createFeatures } from '../src/features/index.js';
import { BOND, LINES, MEET, NAMES, NPC, affinity, bondLevel, npcPower } from '../src/rules/npc.js';
import { ITEMS } from '../src/rules/items.js';
import { TRAITS } from '../src/rules/personality.js';
import { realmCost } from '../src/rules/realms.js';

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

/** Đặt điểm tương tác giữa người chơi `a` và một NPC. */
const bond = (db, npc, points, partner = 0) =>
  db.prepare("INSERT OR REPLACE INTO npc_bonds (guild_id, npc_id, user_id, points, partner) VALUES (?, ?, 'a', ?, ?)").run(G, npc.id, points, partner);

test('NPC với người chơi: trò chuyện, tặng quà, giới hạn lượt mỗi ngày', () => {
  const { store } = make();
  const [npc, other] = store.npcs(G);
  assert.equal(store.befriend(G, 'a', npc.id, 'gift', NOW).status, 'poor');
  const talk = store.befriend(G, 'a', npc.id, 'talk', NOW);
  assert.ok(talk.status === 'ok' && talk.bond.points > 0);
  assert.equal(store.befriend(G, 'a', npc.id, 'invite', NOW).status, 'low');
  assert.equal(store.befriend(G, 'a', npc.id, 'dual', NOW).status, 'low');
  assert.equal(store.befriend(G, 'a', npc.id, 'vow', NOW).status, 'far');
  for (let i = 1; i < BOND.perNpc; i += 1) assert.equal(store.befriend(G, 'a', npc.id, 'talk', NOW).status, 'ok');
  assert.equal(store.befriend(G, 'a', npc.id, 'talk', NOW).status, 'tired');
  assert.equal(store.befriend(G, 'a', other.id, 'talk', NOW).status, 'ok');
  assert.equal(store.befriend(G, 'a', npc.id, 'talk', NOW + DAY).status, 'ok');
  assert.equal(store.befriend('khac', 'a', npc.id, 'talk', NOW).status, 'gone'); // NPC của máy chủ khác
  const all = store.npcs(G);
  let ok = 0;
  for (const one of all) for (let i = 0; i < BOND.perNpc; i += 1) ok += store.befriend(G, 'a', one.id, 'talk', NOW + 2 * DAY).status === 'ok';
  assert.equal(ok, BOND.perDay);
});

test('đồng hành: đi đủ số chuyến rồi thôi', () => {
  const { store, db } = make();
  const [npc] = store.npcs(G);
  bond(db, npc, BOND.levels[2].points);
  assert.equal(store.befriend(G, 'a', npc.id, 'invite', NOW).status, 'ok');
  assert.equal(store.befriend(G, 'a', npc.id, 'invite', NOW).status, 'with');
  for (let i = 0; i < BOND.company.trips; i += 1) {
    const trip = store.roam(G, 'a', NOW + i * DAY);
    assert.equal(trip.companion.id, npc.id);
    assert.notEqual(trip.event, 'npc');
  }
  assert.equal(store.npcInfo(G, 'a', npc.id, NOW).bond.trips, 0);
  assert.equal(store.roam(G, 'a', NOW + 9 * DAY).companion ?? null, null);
});

test('song tu với NPC: cần Tri kỷ, mỗi ngày một lần, đạo lữ được nhiều hơn', () => {
  const { store, db } = make();
  const [npc] = store.npcs(G);
  bond(db, npc, BOND.levels[3].points);
  const qi = store.getCultivator(G, 'a').qi;
  const first = store.befriend(G, 'a', npc.id, 'dual', NOW);
  assert.equal(first.status, 'ok');
  assert.equal(store.getCultivator(G, 'a').qi, qi + first.grant.amount);
  assert.equal(store.befriend(G, 'a', npc.id, 'dual', NOW).status, 'done');
  bond(db, npc, BOND.partner, 1);
  const second = store.befriend(G, 'a', npc.id, 'dual', NOW + DAY);
  assert.ok(second.grant.amount > first.grant.amount);
});

test('đạo lữ: phải xác nhận, mỗi người một đạo lữ, giữ chân được NPC, chia tay được', async () => {
  const { store, db, press } = make();
  const [npc, other] = store.npcs(G);
  bond(db, npc, BOND.partner);
  bond(db, other, BOND.partner);
  assert.match(await press('a', `npc:askvow:${npc.id}`), /Xác nhận/);
  assert.equal(store.npcInfo(G, 'a', npc.id, NOW).bond.partner, 0);
  assert.match(await press('a', `npc:vow:${npc.id}`), /kết thành đạo lữ/);
  assert.equal(store.npcInfo(G, 'a', npc.id, NOW).bond.partner, 1);
  assert.equal(store.befriend(G, 'a', other.id, 'vow', NOW + DAY).status, 'have');
  assert.equal(store.befriend(G, 'a', npc.id, 'part', NOW).bond.partner, 0);
});

test('song tu giữa người chơi: người kia phải đồng ý, mỗi ngày một lần, từ chối được', async () => {
  const { store, run, press, sent } = make();
  store.idle(G, 'b', 1, Date.now());
  const options = [{ name: 'daohuu', value: 'b' }];
  const invite = async () => /songtu:yes:[^"\\]+/.exec(await run('a', 'songtu', options))?.[0];
  const customId = await invite();
  const qi = (user) => store.getCultivator(G, user).qi;
  const before = [qi('a'), qi('b')];
  assert.match(await press('a', customId), /không dành cho bạn/);
  assert.match(await press('c', customId), /không dành cho bạn/);
  assert.deepEqual([qi('a'), qi('b')], before);
  assert.match(await press('b', customId), /Điểm tương tác \+/);
  assert.ok(qi('a') > before[0] && qi('b') > before[1]);
  const after = [qi('a'), qi('b')];
  assert.match(await press('b', customId), /đã song tu rồi/);
  assert.deepEqual([qi('a'), qi('b')], after);
  assert.equal(store.closeness(G, 'b', 'a'), BOND.dual.points);
  assert.match(await run('a', 'songtu', [{ name: 'daohuu', value: 'a' }]), /thành viên khác/);
  store.setNature(G, 'd', 'songtu_off', 1);
  assert.match(await run('c', 'songtu', [{ name: 'daohuu', value: 'd' }]), /không nhận lời mời/);
  assert.match(await press('b', `songtu:yes:a:b:${Date.now() - 1}`), /hết hạn/);
  assert.ok(sent.length);
});

test('lịch luyện gặp NPC: mọi chuyện đều kể được, đổi điểm tương tác', async () => {
  const { chance } = MEET;
  MEET.chance = 100;
  try {
    const { store, db, features, sent } = make(3);
    store.setChannel(G, 'c');
    const seen = new Set();
    for (let i = 0; i < 80; i += 1) {
      const trip = store.roam(G, 'a', NOW + i * DAY);
      assert.equal(trip.event, 'npc');
      assert.ok(trip.change !== 0);
      seen.add(trip.what);
    }
    assert.equal(seen.size, Object.keys(MEET.outcomes).length);
    assert.ok(db.prepare('SELECT MIN(points) AS low FROM npc_bonds').get().low >= BOND.min);
    for (let i = 0; i < 200; i += 1) await features.idled(G, [{ id: 'a', rate: 1 }], NOW + (100 + i) * DAY);
    assert.ok(sent.some(({ body }) => body.includes('Hữu duyên thiên lý')));
    assert.ok(!sent.some(({ body }) => /undefined|NaN/.test(body)));
  } finally {
    MEET.chance = chance;
  }
});

test('/npc: mở danh sách, xem và bấm mọi nút đều được', async () => {
  const { store, db, run, press } = make();
  assert.match(await run('a', 'npc'), /Tu sĩ trong vùng/);
  const [npc] = store.npcs(G);
  bond(db, npc, BOND.partner);
  assert.ok((await press('a', 'npc:pick', [String(npc.id)])).includes(npc.name));
  store.adjust(G, 'a', 100_000);
  for (const deed of ['talk', 'gift', 'invite']) assert.match(await press('a', `npc:${deed}:${npc.id}`), /[💬🎁🧭]/u);
  assert.match(await press('a', `npc:talk:${npc.id}`), /mai hãy quay lại/);
  assert.match(await press('a', 'npc:view:999999'), /đã rời khỏi/);
  assert.match(await press('a', 'hoso:tinhcach'), /NPC thân thiết/);
});

test('NPC giảng đạo: mỗi ngày tối đa một buổi, người thân dễ ngộ hơn, nghe xong thân hơn', async () => {
  const { store, db, features, sent, dice } = make();
  store.setChannel(G, 'c');
  const [npc] = store.npcs(G);
  await features.tick(NOW);
  db.prepare('UPDATE npcs SET realm = 0, qi = ?').run(realmCost(0));
  dice.roll = () => 0.1; // ai cũng làm việc và đột phá thành công
  store.idle(G, 'a', 1, NOW + 2 * 3_600_000);
  await features.tick(NOW + 2 * 3_600_000);
  const lectures = sent.filter(({ body }) => body.includes('mở đàn giảng đạo'));
  assert.equal(lectures.length, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM world_events WHERE host > 0').get().count, 1);
  db.prepare('DELETE FROM world_events').run();

  bond(db, npc, BOND.partner, 1);
  const { chance } = (await import('../src/config.js')).config.mentor;
  dice.roll = () => Math.min(0.999, chance + 0.12); // chỉ đủ khi được cộng thêm nhờ thân
  const at = NOW + DAY;
  const lonely = store.addEvent(G, 'c', { kind: 'mentor' }, at);
  store.joinEvent(lonely.id, G, 'a', at);
  assert.equal(store.settleEvents(lonely.expiresAt)[0].fails.length, 1);
  const hosted = store.addEvent(G, 'c', { kind: 'mentor', host: npc.id }, at);
  store.joinEvent(hosted.id, G, 'a', at);
  const [result] = store.settleEvents(hosted.expiresAt);
  assert.equal(result.event.hostNpc.id, npc.id);
  assert.equal(result.shares.length, 1);
  assert.equal(store.npcInfo(G, 'a', npc.id, at).bond.points, BOND.partner + NPC.allies.bond);
});

test('NPC trong bí cảnh và tập kích: tối đa 2 người, không chia thưởng, xong thì thân hơn', () => {
  const { store } = make(5);
  const seen = new Set();
  for (let i = 0; i < 30; i += 1) {
    const at = NOW + i * DAY;
    store.idle(G, 'a', 1, at);
    const event = store.addEvent(G, 'c', { kind: i % 2 ? 'raid' : 'secretRealm' }, at);
    seen.add(event.allyNpcs.length);
    assert.equal(new Set(event.allyNpcs.map(({ id }) => id)).size, event.allyNpcs.length);
    const before = event.allyNpcs.map(({ id }) => store.npcInfo(G, 'a', id, at).bond.points);
    const [result] = store.settleEvents(event.expiresAt);
    assert.deepEqual((result.shares ?? result.victims).map(({ userId }) => userId), ['a']);
    event.allyNpcs.forEach(({ id }, index) => assert.equal(store.npcInfo(G, 'a', id, at).bond.points, before[index] + NPC.allies.bond));
  }
  assert.deepEqual([...seen].sort(), [0, 1, 2]);
  assert.ok(NPC.allies.max * NPC.allies.bonus <= 0.1 + 1e-9);
});

test('cơ sở dữ liệu cũ: mở lại vẫn giữ người chơi, có thêm tính cách', () => {
  const db = new DatabaseSync(':memory:');
  connect(db, seeded(1)).idle(G, 'cu', 5, NOW);
  const { qi } = db.prepare("SELECT qi FROM cultivators WHERE user_id = 'cu'").get();
  for (const table of ['npcs', 'npc_ties', 'npc_bonds', 'user_bonds', 'omens']) db.exec(`DROP TABLE ${table}`);
  for (const column of ['tinh_cach', 'tinh_cach_phu', 'gioi_tinh', 'npc_today', 'dual_today', 'auto_budget']) db.exec(`ALTER TABLE cultivators DROP COLUMN ${column}`);
  for (const column of ['host', 'allies']) db.exec(`ALTER TABLE world_events DROP COLUMN ${column}`);
  for (const table of ['deals', 'auctions']) db.exec(`ALTER TABLE ${table} DROP COLUMN worth`);
  const row = connect(db, seeded(2)).getCultivator(G, 'cu');
  assert.equal(row.qi, qi);
  assert.ok(row.tinh_cach > 0 && row.gioi_tinh === 0);
});
