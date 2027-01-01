import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { ASSET_MANIFEST, createActivity, demoSnapshot } from '../src/features/activity.js';
import { worldInfo } from '../src/rules/world.js';
import { G, NOW, U, make } from './helpers.js';

const publicRoot = fileURLToPath(new URL('../cloudflare/public', import.meta.url));

test('chibi pixel art: 84 PNG đúng kích thước, đủ lớp trong suốt, có APNG animation và trùng khớp kho ảnh', () => {
  const sizes = {
    art: { worldMap: [480, 320], sanctumBg: [480, 270], paper: [64, 64] },
    brush: { ring: [96, 96], stroke: [150, 32], seal: [24, 32] },
    ui: { gate: [96, 64] },
    chrome: { frame: [48, 48], medallion: [48, 48], plaque: [96, 32], bar: [128, 24] },
  };
  const groups = { layers: [128, 192], alt: [128, 192], scenes: [384, 168], thumbs: [192, 84] };
  const staticOnly = new Set(['/assets/pixel/paper.png', '/assets/pixel/chrome/frame.png', '/assets/pixel/chrome/medallion.png', '/assets/pixel/chrome/plaque.png', '/assets/pixel/chrome/bar.png']);
  const paths = new Set();
  for (const [group, files] of Object.entries(ASSET_MANIFEST)) {
    for (const [key, url] of Object.entries(files)) {
      assert.match(url, /^\/assets\/pixel\/[\w/-]+\.png$/);
      assert.ok(!paths.has(url), `Dùng trùng ảnh ${url}`);
      paths.add(url);
      const png = readFileSync(join(publicRoot, url));
      assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', url);
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)],
        sizes[group]?.[key] ?? groups[group] ?? [32, 32], url);
      assert.equal(png.subarray(-8, -4).toString(), 'IEND', url);
      if (!staticOnly.has(url)) {
        const actlIdx = png.indexOf('acTL');
        assert.ok(actlIdx > 0, `Thiếu APNG animation (acTL) ở ${url}`);
        assert.ok(png.readUInt32BE(actlIdx + 4) >= 2, `Cần tối thiểu 2 khung animation ở ${url}`);
      }
      if (['art', 'scenes', 'thumbs'].includes(group)) continue;
      assert.ok([4, 6].includes(png[25]) || png.includes('tRNS'), `Thiếu độ trong suốt ở ${url}`);
    }
  }
  assert.equal(paths.size, 84);
  const files = readdirSync(join(publicRoot, 'assets/pixel'), { recursive: true })
    .filter(name => name.endsWith('.png')).map(name => '/assets/pixel/' + name.replaceAll('\\', '/'));
  assert.deepEqual(new Set(files), paths);
  for (const name of ['index.html', 'client/styles.css', 'client/app.ts', 'client/game.ts']) {
    const source = readFileSync(join(publicRoot, '..', name), 'utf8');
    assert.doesNotMatch(source, /\/assets\/(ink|bat-hoang)\//, `${name} còn tham chiếu bộ ảnh cũ`);
    for (const [url] of source.matchAll(/\/assets\/pixel\/[\w/-]+\.png/g)) assert.ok(paths.has(url), url);
  }
});

test('activity snapshot: trả về đủ chỉ số tu sĩ, thế giới, linh mạch, trang bị và NPC', () => {
  const { store } = make();
  const activity = createActivity({ store });
  store.checkIn(G, U, NOW);
  store.chat(G, U, NOW);

  const state = activity.snapshot(G, U, NOW, { guildName: 'Thanh Vân Tông', userName: 'Lý Tiêu Dao' });
  assert.equal(state.guild.name, 'Thanh Vân Tông');
  assert.equal(state.user.name, 'Lý Tiêu Dao');
  assert.equal(state.cultivator.attributes.length, 4);
  assert.equal(state.cultivator.equipmentSlots.length, 9);
  assert.ok(state.cultivator.combat.hp > 0);
  assert.ok(state.cultivator.combat.power > 0);
  assert.equal(state.world.veins.length, 6);
  assert.ok(state.world.year >= 1);
  assert.ok(state.npcs.length > 0);
  assert.ok(state.world.veins.every((v) => typeof v.x === 'number' && typeof v.y === 'number' && v.icon.startsWith('/assets/')));
});

test('activity actions: cộng điểm tiềm năng và khai thác linh mạch hoạt động đúng luật', () => {
  const { store, db } = make();
  const activity = createActivity({ store });
  store.checkIn(G, U, NOW);
  store.chat(G, U, NOW);
  // Mở thế giới lên cấp 2 và thêm hoạt động cho 3 người để cộng hưởng.
  db.prepare('INSERT INTO worlds (guild_id, qi, rewarded) VALUES (?, ?, ?) ON CONFLICT (guild_id) DO UPDATE SET qi = excluded.qi, rewarded = excluded.rewarded')
    .run(G, worldInfo(2).qi, 2);
  store.chat(G, 'u2', NOW);
  store.chat(G, 'u3', NOW);

  // Chưa có tiềm năng thì báo hết.
  const noPot = activity.act(G, U, 'raise_stat', { stat: 'can_cot' }, NOW);
  assert.equal(noPot.ok, false);

  // Khi có tiềm năng thì cộng được Căn cốt nhưng không cộng được Ngộ tính.
  db.prepare('UPDATE cultivators SET potential = 2 WHERE guild_id = ? AND user_id = ?').run(G, U);
  const raised = activity.act(G, U, 'raise_stat', { stat: 'can_cot' }, NOW);
  assert.equal(raised.ok, true);
  assert.equal(raised.state.cultivator.potential, 1);
  const blocked = activity.act(G, U, 'raise_stat', { stat: 'ngo_tinh' }, NOW);
  assert.equal(blocked.ok, false);

  // Khai thác linh mạch cấp 2.
  const harvested = activity.act(G, U, 'harvest_vein', { item: 'linh_mach_tinh_sa' }, NOW);
  assert.equal(harvested.ok, true);
  assert.equal(harvested.state.world.harvest.done, true);
  assert.equal(harvested.state.world.harvest.participants, 1);

  // Thêm 2 đạo hữu nữa khai thác để đủ cộng hưởng (3 người).
  assert.equal(activity.act(G, 'u2', 'harvest_vein', { item: 'linh_mach_tinh_sa' }, NOW).ok, true);
  assert.equal(activity.act(G, 'u3', 'harvest_vein', { item: 'linh_mach_tinh_sa' }, NOW).ok, true);

  const resonance = activity.act(G, U, 'claim_resonance', {}, NOW);
  assert.equal(resonance.ok, true);
  assert.equal(resonance.state.world.harvest.bonusClaimed, true);
});

test('demoSnapshot: cung cấp dữ liệu mẫu đầy đủ cho chế độ xem trước', () => {
  const demo = demoSnapshot(NOW);
  assert.equal(demo.mode, 'demo');
  assert.equal(demo.cultivator.attributes.length, 4);
  assert.equal(demo.cultivator.equipmentSlots.length, 9);
  assert.equal(demo.world.veins.length, 6);
  assert.ok(demo.npcs.length >= 3);
  assert.ok(demo.leaderboard.cultivators.length >= 3);
});

test('bản đồ pixel liên kết đủ sáu vùng, hai bộ ngoại hình và các mốc Thiên Ngoại Thiên', () => {
  for (const level of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 14, 15, 16, 26]) {
    const { world, assets, cultivator } = demoSnapshot(NOW, level);
    assert.equal(world.name, worldInfo(level).name);
    assert.deepEqual(world.levels.filter(l => l.current).map(l => l.level), [level]);
    assert.ok(world.levels.some(l => l.level === level + 1 && !l.reached));
    assert.equal(new Set(world.levels.map(l => l.level)).size, world.levels.length);
    assert.equal(world.veins.filter(v => v.canHarvest).length, [2,4,6,8,10,15].filter(l => l <= level).length);
    assert.equal(new Set(world.locations.map(l => l.id)).size,6);
    for (const vein of world.veins) {
      const match = world.locations.filter(p => p.item === vein.item);
      assert.equal(match.length, 1);
      const [place] = match;
      assert.ok(assets.scenes[place.id] && assets.thumbs[place.id] && place.description && place.title);
      assert.ok(place.x > 0 && place.x < 100 && place.y > 0 && place.y < 100);
    }
    for (const {slot} of cultivator.equipmentSlots) {
      assert.ok(assets.gear[slot] && assets.layers[slot] && assets.alt[slot]);
      assert.notEqual(assets.layers[slot],assets.alt[slot]);
    }
  }
});

test('bí cảnh chung: Discord và Activity ghi danh một lần, chỉ bot chốt thưởng', () => {
  const { store } = make();
  const activity = createActivity({store});
  store.chat(G, U, NOW);
  const event = store.addEvent(G, 'chat', {kind:'secretRealm'}, NOW);
  store.setEventMessage(event.id,'chat','m1');
  const join = (user,now=NOW) => activity.act(G,user,'join_secret_realm',{eventId:event.id},now);
  const gate = activity.snapshot(G,U,NOW).world.secretRealms[0];
  assert.equal(gate.joined, true);
  assert.equal(gate.participants,1);
  assert.ok(gate.messageUrl.endsWith('/chat/m1'));
  assert.equal(join(U).state.world.secretRealms[0].participants,1);
  const result = join('two');
  assert.equal(result.ok,true);
  assert.equal(result.state.world.secretRealms[0].participants,2);
  assert.equal(store.joinEvent(event.id,G,'two',NOW).status,'joined');
  assert.equal(store.joinEvent(event.id,G,'three',NOW).status,'ok');
  assert.equal(join('three').state.world.secretRealms[0].participants,3);
  assert.equal(store.getMember(G,'two').points,0);
  assert.equal(join('four',event.expiresAt).ok,false);
  assert.deepEqual(activity.snapshot(G,U,event.expiresAt).world.secretRealms,[]);
  const [settled] = store.settleEvents(event.expiresAt);
  assert.equal(settled.shares.length,3);
  assert.ok(store.getMember(G,'two').points>0);
  assert.deepEqual(store.settleEvents(event.expiresAt),[]);
});

test('bí cảnh chỉ hiện đúng máy chủ, đúng loại và sắp theo hạn đóng', () => {
  const {store}=make();
  const a=createActivity({store});
  const later=store.addEvent(G,'c',{kind:'secretRealm'},NOW+100);
  const first=store.addEvent(G,'c',{kind:'secretRealm'},NOW);
  const raid=store.addEvent(G,'c',{kind:'raid'},NOW);
  const other=store.addEvent('other','c',{kind:'secretRealm'},NOW);
  const gates=a.snapshot(G,U,NOW+200).world.secretRealms;
  assert.deepEqual(gates.map(r=>r.id),[first.id,later.id]);
  assert.ok(gates.every(r=>!r.joined && r.participants===0));
  for(const eventId of [other.id,raid.id,'',null,'x']){
    assert.equal(a.act(G,U,'join_secret_realm',{eventId},NOW+200).ok,false);
  }
  assert.equal(store.joinEvent(raid.id,G,U,NOW+200).status,'ok');
  assert.equal(store.openSecretRealms('other',U,NOW+200)[0].participants,0);
});
