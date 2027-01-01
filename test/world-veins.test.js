import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FORMULAS } from '../src/rules/alchemy.js';
import { planOf } from '../src/rules/forge.js';
import { formation, ITEMS } from '../src/rules/items.js';
import { WORLD_VEINS, worldInfo } from '../src/rules/world.js';
import { DAY, G, NOW, U, bagged, make, put, stock } from './helpers.js';

const setWorld = (db, level, guild = G) =>
  db.prepare('INSERT INTO worlds (guild_id, qi, rewarded) VALUES (?, ?, ?) ON CONFLICT (guild_id) DO UPDATE SET qi = excluded.qi, rewarded = excluded.rewarded')
    .run(guild, worldInfo(level).qi, level);

test('linh mạch: sáu mốc, nguyên liệu và công thức đồng bộ, thưởng mở mạch', () => {
  assert.deepEqual(WORLD_VEINS.map((v) => v.level), [2, 4, 6, 8, 10, 15]);
  for (const vein of WORLD_VEINS) {
    const { level, item, pill, tool, count } = vein;
    assert.equal(ITEMS[item].size, 0);
    assert.ok(!ITEMS[item].find && !ITEMS[item].price);
    assert.equal(worldInfo(level).items[item], count);
    assert.equal(FORMULAS[pill].worldLevel, level);
    assert.equal(planOf(tool).worldLevel, level);
    assert.ok(FORMULAS[pill].items[item] > 0 && planOf(tool).items[item] > 0);
  }
  assert.equal(worldInfo(16).items.hon_don_nguyen_tinh, undefined);
});

test('linh mạch: khóa theo cấp, cần hoạt động trong ngày, chỉ chọn một mạch, qua ngày khai thác lại', () => {
  const { store, db } = make();
  const [first, second] = WORLD_VEINS;
  assert.equal(store.harvestWorld(G, U, first.item, NOW).status, 'locked');
  setWorld(db, 4);
  assert.equal(store.harvestWorld(G, U, first.item, NOW).status, 'inactive');
  store.chat(G, U, NOW - DAY);
  assert.equal(store.harvestWorld(G, U, first.item, NOW).status, 'inactive');
  store.chat(G, U, NOW);
  assert.equal(store.harvestWorld(G, U, 'bad', NOW).status, 'locked');
  assert.deepEqual(store.harvestWorld(G, U, first.item, NOW), { status: 'ok', item: first.item, count: first.count });
  assert.equal(store.harvestWorld(G, U, second.item, NOW).status, 'done');
  assert.equal(bagged(store)[first.item], first.count);
  const next = Date.parse('2026-01-02T00:00:00+07:00');
  assert.equal(store.worldHarvestStatus(G, U, next - 1).harvest.item, first.item);
  assert.equal(store.worldHarvestStatus(G, U, next).harvest, null);
  assert.equal(store.harvestWorld(G, U, second.item, next).status, 'inactive');
  store.idle(G, U, 1, next);
  assert.equal(store.harvestWorld(G, U, second.item, next).status, 'ok');
  assert.equal(bagged(store)[second.item], second.count);
});

test('linh mạch: cộng hưởng chỉ cho người tham gia, đúng mạch và một lần, tách máy chủ', () => {
  const { store, db } = make();
  const [first, second] = WORLD_VEINS;
  setWorld(db, 4);
  setWorld(db, 4, 'other');
  assert.equal(store.claimWorldResonance(G, U, NOW).status, 'unharvested');
  for (const user of [U, 'b', 'c']) store.chat(G, user, NOW);
  store.harvestWorld(G, U, second.item, NOW);
  assert.equal(store.claimWorldResonance(G, U, NOW).status, 'waiting');
  store.chat('other', U, NOW);
  store.harvestWorld('other', U, first.item, NOW);
  assert.equal(store.worldHarvestStatus(G, U, NOW).participants, 1);
  store.harvestWorld(G, 'b', first.item, NOW);
  store.harvestWorld(G, 'c', first.item, NOW);
  assert.equal(store.worldHarvestStatus(G, U, NOW).participants, 3);
  assert.deepEqual(store.claimWorldResonance(G, U, NOW), { status: 'ok', item: second.item, count: 1 });
  assert.equal(store.claimWorldResonance(G, U, NOW).status, 'done');
  assert.equal(bagged(store)[second.item], second.count + 1);
  assert.equal(store.claimWorldResonance(G, 'd', NOW).status, 'unharvested');
  assert.equal(store.claimWorldResonance('other', U, NOW).status, 'waiting');
  assert.equal(store.claimWorldResonance(G, U, NOW + DAY).status, 'unharvested');
});

test('linh mạch: công thức tự mở đúng cấp, vẫn cần phẩm nghề, luyện và dùng được', () => {
  const { store, db, dice } = make();
  const first = WORLD_VEINS[0];
  for (const vein of WORLD_VEINS) {
    assert.equal(store.brew(G, U, vein.pill, 1, NOW).status, 'world');
    assert.equal(store.forge(G, U, vein.tool, NOW).status, 'world');
  }
  setWorld(db, 2);
  assert.ok(store.formulas(G, U).known.some(({ key }) => key === first.pill));
  assert.ok(store.blueprints(G, U).known.has(first.tool));
  assert.ok(!store.formulas(G, U).known.some(({ key }) => key === WORLD_VEINS[1].pill));
  assert.equal(store.brew(G, U, first.pill, 1, NOW).status, 'level');
  assert.equal(store.forge(G, U, first.tool, NOW).status, 'level');
  db.prepare('UPDATE cultivators SET alchemy_exp = 10, forge_exp = 1000 WHERE guild_id = ? AND user_id = ?').run(G, U);
  assert.equal(store.brew(G, U, first.pill, 1, NOW).status, 'items');
  put(db, FORMULAS[first.pill].items);
  dice.value = 0;
  const brew = store.brew(G, U, first.pill, 1, NOW);
  assert.equal(brew.status, 'ok');
  const [{ result }] = store.finishCrafts(brew.endsAt);
  const [pill] = Object.keys(result.made);
  assert.equal(ITEMS[pill].base, first.pill);
  assert.equal(store.useItem(G, U, pill, brew.endsAt).status, 'ok');
  stock(db, first.tool);
  const forge = store.forge(G, U, first.tool, brew.endsAt);
  assert.equal(forge.status, 'ok');
  assert.equal(store.finishCrafts(forge.endsAt)[0].result.goods.item, first.tool);
  setWorld(db, 15);
  for (const v of WORLD_VEINS) {
    assert.ok(store.formulas(G, U).known.some(({ key }) => key === v.pill));
    assert.ok(store.blueprints(G, U).known.has(v.tool));
  }
  put(db, { hon_don_tran: 1 });
  assert.equal(store.useItem(G, U, 'hon_don_tran', forge.endsAt).status, 'ok');
  assert.equal(formation(store.getCultivator(G, U), forge.endsAt).stat, 'attack');
});

test('linh mạch: giao diện /thegioi và nút riêng tư thực hiện khai thác', async () => {
  const { store, db, run, press } = make();
  setWorld(db, 2);
  store.chat(G, U, Date.now());
  assert.match(await run(U, 'thegioi'), /thegioi:mach/);
  assert.match(await press(U, 'thegioi:mach'), /Linh Mạch Sơ Sinh.*thegioi:harvest.*"flags":64/);
  assert.match(await press(U, 'thegioi:harvest', [WORLD_VEINS[0].item]), /Đã khai thác/);
  assert.equal(bagged(store)[WORLD_VEINS[0].item], WORLD_VEINS[0].count);
  assert.match(await press(U, 'thegioi:harvest', [WORLD_VEINS[0].item]), /đã nhận phần này/);
  assert.match(await press(U, 'thegioi:bonus'), /Chưa đủ người/);
});
