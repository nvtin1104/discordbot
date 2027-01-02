import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { inflateSync } from 'node:zlib';
import { ASSET_MANIFEST, createActivity, demoSnapshot } from '../src/features/activity.js';
import { worldInfo } from '../src/rules/world.js';
import { G, NOW, U, make } from './helpers.js';

const publicRoot = fileURLToPath(new URL('../cloudflare/public', import.meta.url));

test('chibi pixel art: 118 PNG đúng kích thước, đủ lớp trong suốt, có APNG animation và trùng khớp kho ảnh', () => {
  const sizes = {
    art: { worldMap: [480, 320], sanctumBg: [480, 270], paper: [64, 64] },
    brush: { ring: [96, 96], stroke: [150, 32], seal: [24, 32] },
    ui: { gate: [96, 64] },
    chrome: {
      frame: [48, 48],
      medallion: [48, 48],
      plaque: [96, 32],
      bar: [128, 24],
      'panel-wood': [48, 48],
      'panel-parchment': [48, 48],
      'slot-bg': [36, 36],
      'slot-selected': [36, 36],
      'btn-normal': [48, 24],
      'btn-hover': [48, 24],
      'btn-active': [48, 24],
      'btn-disabled': [48, 24],
      hotbar: [64, 48],
      tooltip: [36, 36],
    },
  };
  const groups = { layers: [128, 192], alt: [128, 192], scenes: [384, 168], thumbs: [192, 84] };
  const staticOnly = new Set([
    '/assets/pixel/paper.png',
    '/assets/pixel/chrome/frame.png',
    '/assets/pixel/chrome/medallion.png',
    '/assets/pixel/chrome/plaque.png',
    '/assets/pixel/chrome/bar.png',
    '/assets/pixel/chrome/panel-wood.png',
    '/assets/pixel/chrome/panel-parchment.png',
    '/assets/pixel/chrome/slot-bg.png',
    '/assets/pixel/chrome/slot-selected.png',
    '/assets/pixel/chrome/btn-normal.png',
    '/assets/pixel/chrome/btn-hover.png',
    '/assets/pixel/chrome/btn-active.png',
    '/assets/pixel/chrome/btn-disabled.png',
    '/assets/pixel/chrome/hotbar.png',
    '/assets/pixel/chrome/tooltip.png',
  ]);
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
  assert.equal(paths.size, 118);
  const files = readdirSync(join(publicRoot, 'assets/pixel'), { recursive: true })
    .filter(name => name.endsWith('.png')).map(name => '/assets/pixel/' + name.replaceAll('\\', '/'));
  assert.deepEqual(new Set(files), paths);
  for (const name of ['index.html', 'client/styles.css', 'client/app.ts', 'client/game.ts']) {
    const source = readFileSync(join(publicRoot, '..', name), 'utf8');
    assert.doesNotMatch(source, /\/assets\/(ink|bat-hoang)\//, `${name} còn tham chiếu bộ ảnh cũ`);
    for (const [url] of source.matchAll(/\/assets\/pixel\/[\w/-]+\.png/g)) assert.ok(paths.has(url), url);
  }
});

function decodeApngFrames(buf) {
  let off = 8;
  let width = 0, height = 0, colorType = 6;
  let plte = null, trns = null, numFrames = 0;
  const frames = [];
  let cur = null;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.subarray(off + 4, off + 8).toString('ascii');
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      colorType = data[9];
    } else if (type === 'PLTE') plte = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'acTL') numFrames = data.readUInt32BE(0);
    else if (type === 'fcTL') {
      cur = {
        w: data.readUInt32BE(4), h: data.readUInt32BE(8),
        x: data.readUInt32BE(12), y: data.readUInt32BE(16),
        dispose: data[24], blend: data[25], chunks: [],
      };
      frames.push(cur);
    } else if (type === 'IDAT' && cur) cur.chunks.push(data);
    else if (type === 'fdAT' && cur) cur.chunks.push(data.subarray(4));
    off += 12 + len;
  }
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : 1;
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  const unfilter = (raw, w, h) => {
    const stride = w * bpp;
    const out = Buffer.alloc(h * stride);
    for (let y = 0; y < h; y++) {
      const ft = raw[y * (stride + 1)];
      const row = y * stride;
      for (let x = 0; x < stride; x++) {
        const v = raw[y * (stride + 1) + 1 + x];
        const a = x >= bpp ? out[row + x - bpp] : 0;
        const b = y > 0 ? out[row - stride + x] : 0;
        const c = x >= bpp && y > 0 ? out[row - stride + x - bpp] : 0;
        let r = v;
        if (ft === 1) r = (v + a) & 255;
        else if (ft === 2) r = (v + b) & 255;
        else if (ft === 3) r = (v + ((a + b) >> 1)) & 255;
        else if (ft === 4) r = (v + paeth(a, b, c)) & 255;
        out[row + x] = r;
      }
    }
    return out;
  };
  const canvas = Buffer.alloc(width * height * 4);
  const opaqueCounts = [];
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    const prev = f.dispose === 2 ? Buffer.from(canvas) : null;
    const px = unfilter(inflateSync(Buffer.concat(f.chunks)), f.w, f.h);
    for (let y = 0; y < f.h; y++) {
      for (let x = 0; x < f.w; x++) {
        const si = y * f.w + x;
        const di = ((f.y + y) * width + (f.x + x)) * 4;
        let r, g, b, a;
        if (colorType === 6) [r, g, b, a] = [px[si * 4], px[si * 4 + 1], px[si * 4 + 2], px[si * 4 + 3]];
        else if (colorType === 2) [r, g, b, a] = [px[si * 3], px[si * 3 + 1], px[si * 3 + 2], 255];
        else {
          const idx = px[si];
          [r, g, b, a] = [plte[idx * 3], plte[idx * 3 + 1], plte[idx * 3 + 2], trns && idx < trns.length ? trns[idx] : 255];
        }
        if (f.blend === 0 || a === 255) {
          canvas[di] = r; canvas[di + 1] = g; canvas[di + 2] = b; canvas[di + 3] = a;
        } else if (a > 0) {
          const sa = a / 255, da = canvas[di + 3] / 255, oa = sa + da * (1 - sa);
          canvas[di] = Math.round((r * sa + canvas[di] * da * (1 - sa)) / oa);
          canvas[di + 1] = Math.round((g * sa + canvas[di + 1] * da * (1 - sa)) / oa);
          canvas[di + 2] = Math.round((b * sa + canvas[di + 2] * da * (1 - sa)) / oa);
          canvas[di + 3] = Math.round(oa * 255);
        }
      }
    }
    let opaque = 0;
    for (let p = 3; p < canvas.length; p += 4) if (canvas[p] > 0) opaque++;
    opaqueCounts.push(opaque);
    if (f.dispose === 1) {
      for (let y = 0; y < f.h; y++) {
        for (let x = 0; x < f.w; x++) {
          const di = ((f.y + y) * width + (f.x + x)) * 4;
          canvas[di] = canvas[di + 1] = canvas[di + 2] = canvas[di + 3] = 0;
        }
      }
    } else if (f.dispose === 2 && prev) {
      prev.copy(canvas);
    }
  }
  return { width, height, numFrames, frames, opaqueCounts };
}

test('APNG: giải mã và ghép từng khung hiện đủ hình, không mất thân/biểu tượng hay bóng mờ', () => {
  const files = readdirSync(join(publicRoot, 'assets/pixel'), { recursive: true })
    .filter((name) => name.endsWith('.png'))
    .map((name) => join(publicRoot, 'assets/pixel', name));
  let checked = 0;
  for (const file of files) {
    const buf = readFileSync(file);
    if (buf.indexOf('acTL') < 0) continue;
    const { width, height, numFrames, frames, opaqueCounts } = decodeApngFrames(buf);
    assert.equal(frames.length, numFrames, `Số khung fcTL không khớp acTL ở ${file}`);
    assert.ok(opaqueCounts[0] > 0, `Khung đầu rỗng ở ${file}`);
    for (let i = 0; i < frames.length; i++) {
      assert.equal(frames[i].w, width, `Khung ${i} không đủ chiều rộng ở ${file}`);
      assert.equal(frames[i].h, height, `Khung ${i} không đủ chiều cao ở ${file}`);
      assert.equal(frames[i].x, 0, `Khung ${i} lệch x ở ${file}`);
      assert.equal(frames[i].y, 0, `Khung ${i} lệch y ở ${file}`);
      assert.equal(frames[i].dispose, 0, `Khung ${i} dùng dispose_op != 0 ở ${file}`);
      assert.equal(frames[i].blend, 0, `Khung ${i} dùng blend_op != 0 ở ${file}`);
      assert.ok(
        opaqueCounts[i] >= opaqueCounts[0] * 0.65 && opaqueCounts[i] <= opaqueCounts[0] * 1.5,
        `Khung ${i} mất hình (${opaqueCounts[i]} vs ${opaqueCounts[0]}) ở ${file}`,
      );
    }
    checked++;
  }
  assert.equal(checked, 103);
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

test('kho đồ & trang bị API: mặc, tháo, nâng cấp, sửa, bán, dùng đan, vứt và kiểm tra đủ lỗi', () => {
  const { store, db } = make();
  const activity = createActivity({ store });
  store.getCultivator(G, U);
  store.getCultivator(G, 'u2');

  // Chèn 1 áo Huyền phẩm (cần Trúc Cơ) và 1 mũ Phàm phẩm (mặc được ngay) cho U, và 1 mũ cho u2.
  const insertGear = (guildId, userId, slot, grade, durability = 100) =>
    Number(
      db
        .prepare('INSERT INTO gear (guild_id, user_id, slot, grade, level, durability, worn) VALUES (?, ?, ?, ?, 0, ?, 0)')
        .run(guildId, userId, slot, grade, durability).lastInsertRowid,
    );
  const huyenAo = insertGear(G, U, 'ao', 2, 200);
  const phamMu = insertGear(G, U, 'mu', 0, 120);
  const otherUserGear = insertGear(G, 'u2', 'mu', 0, 120);
  const otherGuildGear = insertGear('other-guild', U, 'mu', 0, 120);

  // 1. Chưa đủ cảnh giới để mặc Huyền phẩm ở Luyện Khí.
  const lowRealm = activity.act(G, U, 'wear_gear', { gearId: huyenAo, requestId: 'req-realm' }, NOW);
  assert.equal(lowRealm.ok, false);
  assert.match(lowRealm.message, /cảnh giới/);

  // 2. Món không tồn tại / sai chủ / sai guild.
  assert.equal(activity.act(G, U, 'wear_gear', { gearId: 999999 }).ok, false);
  assert.equal(activity.act(G, U, 'wear_gear', { gearId: otherUserGear }).ok, false);
  assert.equal(activity.act(G, U, 'wear_gear', { gearId: otherGuildGear }).ok, false);
  assert.equal(activity.act(G, U, 'sell_gear', { gearId: otherUserGear }).ok, false);
  assert.equal(activity.act(G, U, 'sell_gear', { gearId: 999999 }).ok, false);

  // 3. Mặc mũ Phàm phẩm thành công và hiện trong equipmentSlots.
  const worn = activity.act(G, U, 'wear_gear', { gearId: phamMu, requestId: 'req-wear-1' }, NOW);
  assert.equal(worn.ok, true);
  assert.equal(worn.state.cultivator.equipmentSlots.find((s) => s.slot === 'mu').equipped.id, phamMu);

  // 4. Bấm đúp cùng requestId bị chặn.
  const dupWear = activity.act(G, U, 'wear_gear', { gearId: phamMu, requestId: 'req-wear-1' }, NOW + 100);
  assert.equal(dupWear.ok, false);
  assert.equal(dupWear.duplicate, true);

  // 5. Không được vứt trang bị theo luật bot.
  const noDiscardGear = activity.act(G, U, 'discard_gear', { gearId: huyenAo }, NOW);
  assert.equal(noDiscardGear.ok, false);
  assert.match(noDiscardGear.message, /bán hoặc phân giải/);

  // 6. Nâng cấp trang bị & ô: thiếu Huyền Thiết -> thiếu linh thạch -> đủ thì thành công.
  assert.equal(activity.act(G, U, 'upgrade_gear', { slot: 'mu' }, NOW).ok, false);
  db.prepare("INSERT INTO inventory (guild_id, user_id, item, count) VALUES (?, ?, 'huyen_thiet', 20)").run(G, U);
  const poorUp = activity.act(G, U, 'upgrade_gear', { slot: 'mu' }, NOW);
  assert.equal(poorUp.ok, false);
  assert.match(poorUp.message, /linh thạch/);
  const poorSlot = activity.act(G, U, 'upgrade_slot', { slot: 'mu' }, NOW);
  assert.equal(poorSlot.ok, false);
  assert.match(poorSlot.message, /linh thạch/);

  store.adjust(G, U, 5000);
  const okUp = activity.act(G, U, 'upgrade_gear', { slot: 'mu', requestId: 'req-up-1' }, NOW);
  assert.equal(okUp.ok, true);
  assert.equal(okUp.state.cultivator.equipmentSlots.find((s) => s.slot === 'mu').equipped.level, 1);
  // Bấm đúp nâng cấp không trừ tiền/cấp lần 2.
  const dupUp = activity.act(G, U, 'upgrade_gear', { slot: 'mu', requestId: 'req-up-1' }, NOW + 50);
  assert.equal(dupUp.ok, false);
  assert.equal(dupUp.duplicate, true);
  assert.equal(dupUp.state.cultivator.equipmentSlots.find((s) => s.slot === 'mu').equipped.level, 1);

  const okSlot = activity.act(G, U, 'upgrade_slot', { slot: 'mu', requestId: 'req-slot-1' }, NOW);
  assert.equal(okSlot.ok, true);
  assert.equal(okSlot.state.cultivator.equipmentSlots.find((s) => s.slot === 'mu').slotLevel, 1);

  // 7. Sửa trang bị: nguyên vẹn -> lỗi; làm mòn + rút hết linh thạch -> thiếu linh thạch; đủ tiền -> sửa thành công.
  assert.equal(activity.act(G, U, 'repair_gear', {}, NOW).ok, false);
  db.prepare('UPDATE gear SET durability = 50 WHERE id = ?').run(phamMu);
  const bal = store.getMember(G, U).points;
  store.adjust(G, U, -bal);
  const poorFix = activity.act(G, U, 'repair_gear', {}, NOW);
  assert.equal(poorFix.ok, false);
  assert.match(poorFix.message, /linh thạch/);
  store.adjust(G, U, 2000);
  const okFix = activity.act(G, U, 'repair_gear', { requestId: 'req-fix-1' }, NOW);
  assert.equal(okFix.ok, true);
  assert.equal(okFix.state.cultivator.equipmentSlots.find((s) => s.slot === 'mu').equipped.durability, 120);

  // 8. Tháo trang bị khi túi đầy bị chặn; khi túi còn chỗ thì tháo thành công.
  // Lấp đầy túi bằng vật phẩm đặc biệt (như đan phẩm 5 chiếm mỗi viên 1 ô).
  db.prepare("INSERT INTO inventory (guild_id, user_id, item, count) VALUES (?, ?, 'tu_khi_p5', 80)").run(G, U);
  const fullTakeOff = activity.act(G, U, 'take_off_gear', { slot: 'mu' }, NOW);
  assert.equal(fullTakeOff.ok, false);
  assert.match(fullTakeOff.message, /không đủ chỗ/);
  db.prepare("DELETE FROM inventory WHERE guild_id = ? AND user_id = ? AND item = 'tu_khi_p5'").run(G, U);

  const okTakeOff = activity.act(G, U, 'take_off_gear', { slot: 'mu', requestId: 'req-off-1' }, NOW);
  assert.equal(okTakeOff.ok, true);
  assert.equal(okTakeOff.state.cultivator.equipmentSlots.find((s) => s.slot === 'mu').equipped, null);
  assert.equal(activity.act(G, U, 'take_off_gear', { slot: 'mu' }, NOW).ok, false);

  // 9. Bán trang bị chưa mặc thành công; bán lại món đã bán thất bại.
  const beforeSell = store.getMember(G, U).points;
  const soldGear = activity.act(G, U, 'sell_gear', { gearId: phamMu, requestId: 'req-sellg-1' }, NOW);
  assert.equal(soldGear.ok, true);
  assert.ok(store.getMember(G, U).points > beforeSell);
  assert.equal(activity.act(G, U, 'sell_gear', { gearId: phamMu }, NOW).ok, false);

  // 10. Dùng đan, bán vật phẩm, vứt vật phẩm + chống bấm đúp + món không tồn tại.
  assert.equal(activity.act(G, U, 'use_item', { item: 'khong_ton_tai' }, NOW).ok, false);
  assert.equal(activity.act(G, U, 'sell_item', { item: 'khong_ton_tai' }, NOW).ok, false);
  assert.equal(activity.act(G, U, 'discard_item', { item: 'khong_ton_tai' }, NOW).ok, false);

  db.prepare("INSERT INTO inventory (guild_id, user_id, item, count) VALUES (?, ?, 'tu_khi', 3)").run(G, U);
  const usedPill = activity.act(G, U, 'use_item', { item: 'tu_khi', requestId: 'req-use-1' }, NOW);
  assert.equal(usedPill.ok, true);
  assert.equal(usedPill.state.cultivator.bag.items.find((i) => i.key === 'tu_khi').count, 2);
  // Bấm đúp cùng requestId không trừ thêm viên thứ 2.
  const dupUse = activity.act(G, U, 'use_item', { item: 'tu_khi', requestId: 'req-use-1' }, NOW + 10);
  assert.equal(dupUse.ok, false);
  assert.equal(dupUse.duplicate, true);
  assert.equal(dupUse.state.cultivator.bag.items.find((i) => i.key === 'tu_khi').count, 2);

  // Bán hết phần còn lại của tu_khi.
  const beforeItemSell = store.getMember(G, U).points;
  const soldItem = activity.act(G, U, 'sell_item', { item: 'tu_khi', requestId: 'req-selli-1' }, NOW);
  assert.equal(soldItem.ok, true);
  assert.ok(store.getMember(G, U).points > beforeItemSell);
  assert.equal(soldItem.state.cultivator.bag.items.some((i) => i.key === 'tu_khi'), false);

  // Vật phẩm không có giá thu mua không bán được, nhưng vứt được.
  db.prepare("INSERT INTO inventory (guild_id, user_id, item, count) VALUES (?, ?, 'linh_chau', 2)").run(G, U);
  const cantSell = activity.act(G, U, 'sell_item', { item: 'linh_chau' }, NOW);
  assert.equal(cantSell.ok, false);
  const dropped = activity.act(G, U, 'discard_item', { item: 'linh_chau', requestId: 'req-drop-1' }, NOW);
  assert.equal(dropped.ok, true);
  assert.equal(dropped.state.cultivator.bag.items.some((i) => i.key === 'linh_chau'), false);
  assert.equal(activity.act(G, U, 'discard_item', { item: 'linh_chau' }, NOW).ok, false);

  // 11. load_lure: không phải đan dụ yêu, hết đan, thành công, bấm đúp, ô đầy, túi không đủ chỗ đổi loại.
  const notLure = activity.act(G, U, 'load_lure', { item: 'tu_khi' }, NOW);
  assert.equal(notLure.ok, false);
  assert.match(notLure.message, /không phải đan dụ yêu/);

  const noLure = activity.act(G, U, 'load_lure', { item: 'phu_thuong' }, NOW);
  assert.equal(noLure.ok, false);
  assert.match(noLure.message, /không còn/);

  db.prepare("INSERT INTO inventory (guild_id, user_id, item, count) VALUES (?, ?, 'phu_thuong', 8)").run(G, U);
  const loaded = activity.act(G, U, 'load_lure', { item: 'phu_thuong', requestId: 'req-lure-1' }, NOW);
  assert.equal(loaded.ok, true);
  assert.equal(loaded.state.cultivator.lureSlot.count, 5);
  assert.equal(loaded.state.cultivator.bag.items.find((i) => i.key === 'phu_thuong').count, 3);

  // Bấm đúp cùng requestId bị chặn.
  const dupLure = activity.act(G, U, 'load_lure', { item: 'phu_thuong', requestId: 'req-lure-1' }, NOW + 10);
  assert.equal(dupLure.ok, false);
  assert.equal(dupLure.duplicate, true);

  // Ô đan đã đầy (5/5) nên lắp thêm cùng loại thất bại.
  const fullLure = activity.act(G, U, 'load_lure', { item: 'phu_thuong', requestId: 'req-lure-2' }, NOW);
  assert.equal(fullLure.ok, false);
  assert.match(fullLure.message, /đầy/);

  // Đổi sang loại đan dụ yêu khác khi túi không đủ chỗ chứa đan cũ trả về.
  db.prepare("INSERT INTO inventory (guild_id, user_id, item, count) VALUES (?, ?, 'phu_tinhanh', 1)").run(G, U);
  db.prepare("INSERT INTO inventory (guild_id, user_id, item, count) VALUES (?, ?, 'tu_khi_p5', 80)").run(G, U);
  const swapFull = activity.act(G, U, 'load_lure', { item: 'phu_tinhanh', requestId: 'req-lure-3' }, NOW);
  assert.equal(swapFull.ok, false);
  assert.match(swapFull.message, /không đủ chỗ|đầy/);
});
