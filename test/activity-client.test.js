import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { bagInspector, bagResults, bagScreen, charPotential, filteredBag, heavenScreen, lureControls } from '../cloudflare/client/details.ts';
import { gearPieceIcon, portrait, renderEquipSlot, sceneryAssets, secrets, skyAt, world } from '../cloudflare/client/game.ts';
import { demoSnapshot } from '../src/features/activity.js';

const now = 1_800_000_000_000;
const view = {
  now, busy: false, offline: false, compact: false, narrow: false,
  bagSelected: 'item:huyen_thiet', bagFilter: 'all', bagSort: 'grade', bagSearch: '',
  bagEquipment: false, slot: 'vu_khi', preview: {}, aura: 'auto', place: '', zoom: 1,
};

test('Hành trang loại bỏ chi tiết và thao tác của món bị ẩn khi lọc hoặc tìm kiếm', () => {
  const game = demoSnapshot(now, 7);
  const gear = bagResults(game, { ...view, bagFilter: 'gear' });
  assert.match(gear, /data-confirm-sell-gear=/);
  assert.doesNotMatch(gear, /data-confirm-(?:sell|discard)-item=/);
  const empty = bagResults(game, { ...view, bagSearch: 'zzz' });
  assert.match(empty, /data-clear-filter/);
  assert.doesNotMatch(empty, /bag-inspector|data-confirm-|data-action=|data-bag-select=/);
  const ore = bagResults(game, { ...view, bagSearch: 'huyen thiet' });
  assert.match(ore, /data-confirm-sell-item="huyen_thiet"/);
  assert.doesNotMatch(ore, /Hấp thu đan|data-action="use_item"/);
});

test('Bộ lọc đan dược tách bùa ra khỏi đan và giữ nguyên quyền vứt đồ', () => {
  const game = demoSnapshot(now, 7);
  const pills = filteredBag(game, { ...view, bagFilter: 'pill' });
  assert.ok(pills.length > 0 && pills.every(e => e.item.category === 'pill'));
  const charms = filteredBag(game, { ...view, bagFilter: 'special' });
  const charm = charms.find(e => e.item?.category === 'talisman');
  assert.ok(charm);
  charm.item.canDiscard = false;
  assert.match(bagInspector(game, view, charm), /data-confirm-discard-item="[^"]+" disabled/);
});

test('Màn hình hẹp mở túi đồ trước và tách khung chi tiết khỏi lưới', () => {
  const game = demoSnapshot(now, 7);
  const v = { ...view, compact: true, narrow: true };
  const html = bagScreen(game, v);
  assert.match(html, /data-bag-pane="items" aria-selected="true"/);
  assert.match(html, /data-bag-select="item:huyen_thiet"/);
  assert.doesNotMatch(html, /bag-inspector|data-confirm-/);
  assert.match(bagInspector(game, v, filteredBag(game, v).find(e => e.id === v.bagSelected)), /Huyền Thiết/);
  assert.equal(bagInspector(game, v, undefined), '');
});

test('Tiềm năng hiển thị kỹ năng bị động, mốc mở và khóa cộng điểm Ngộ tính', () => {
  const game = demoSnapshot(now, 7);
  const html = charPotential(game, false);
  const insight = game.cultivator.attributes.find(a => a.key === 'ngo_tinh');
  assert.match(html, /data-stat="ngo_tinh" disabled/);
  for (const passive of insight.passives) {
    assert.ok(html.includes(passive.name));
    if (!passive.unlocked) assert.ok(html.includes(`Mở ở ${passive.need} điểm`));
  }
});

test('Bản đồ giữ đủ địa danh và giới hạn phóng to, ẩn cổng khi hết giờ', () => {
  const game = demoSnapshot(now, 7);
  const map = world(game, view);
  assert.equal((map.match(/class="pin /g) ?? []).length, game.world.locations.length);
  assert.match(map, /aria-label="Thu nhỏ" disabled/);
  assert.match(world(game, { ...view, zoom: 2 }), /aria-label="Phóng to" disabled/);
  const gates = game.world.secretRealms;
  assert.match(map, /class="portal"/);
  const expired = { ...view, now: Math.max(...gates.map(g => g.expiresAt)) };
  assert.doesNotMatch(world(game, expired), /class="portal"|data-until=/);
  assert.match(secrets(game, expired, gates), /disabled>Đã đóng/);
  assert.match(secrets(game, view, []), /Chưa có bí cảnh đang mở/);
});

test('Nút Linh mạch phản ánh đúng cấp mở khóa và điều kiện tu luyện', () => {
  const initial = world(demoSnapshot(now, 1), view);
  assert.match(initial, /Linh mạch mở ở cấp 2/);
  assert.doesNotMatch(initial, /Linh mạch khả dụng/);
  const game = demoSnapshot(now, 7);
  assert.match(world(game, view), /Linh mạch khả dụng/);
  game.world.harvest.active = false;
  for (const vein of game.world.veins) vein.canHarvest = false;
  assert.match(world(game, view), /Cần tu luyện hôm nay/);
});

test('Đổi phong cảnh giữ nguyên ảnh trang bị và đủ hình cho sáu vùng ở cả hai chế độ', () => {
  const game = demoSnapshot(now, 7);
  const detailed = sceneryAssets(game.assets, true);
  const simple = sceneryAssets(game.assets, false);
  assert.equal(simple.art.worldMap, '/assets/pixel/map.png');
  assert.equal(detailed.art.worldMap, '/assets/landscapes/map.png');
  assert.equal(detailed.art.paper, simple.art.paper);
  assert.equal(detailed.alt, simple.alt);
  for (const assets of [simple, detailed]) {
    const paths = [assets.art.worldMap, assets.art.sanctumBg];
    for (const place of game.world.locations) paths.push(assets.scenes[place.id], assets.thumbs[place.id]);
    assert.equal(new Set(paths).size, 14);
    for (const path of paths) {
      const data = readFileSync(new URL('../cloudflare/public' + path, import.meta.url));
      assert.ok(data.includes('acTL'), path);
    }
  }
});

test('Túi đồ, ô thử và nhân vật dùng cùng lớp áo cao phẩm', () => {
  const game = demoSnapshot(now, 7);
  const gear = game.cultivator.looseGear.find(g => g.slot === 'ao' && g.isAlt);
  const preview = { ...view, preview: { ao: 'alt' } };
  const layer = game.assets.alt.ao;
  assert.ok(gearPieceIcon(game, gear).includes(layer));
  assert.ok(renderEquipSlot(game, preview, 'ao').includes(layer));
  assert.ok(portrait(game, preview).includes(layer));
  assert.ok(!portrait(game, view).includes(layer));
  const inspector = bagInspector(game, view, filteredBag(game, view).find(e => e.gear === gear));
  assert.match(inspector, /Món mới.*Thay đổi/);
  assert.ok(inspector.includes(layer));
});

test('Bộ chọn thu gọn giữ bộ lọc và tuân thủ quyền tháo đan, sửa đồ', () => {
  const game = demoSnapshot(now, 7);
  const html = bagScreen(game, { ...view, compact: true, bagFilter: 'gear' });
  assert.match(html, /data-filter-picker[^>]*>\s*<option[^>]*>Tất cả<\/option><option value="gear" selected>/);
  assert.match(html, /data-open="lure"/);
  const busy = lureControls(game, { ...view, busy: true });
  assert.match(busy, /data-slot-target="dan" disabled/);
  assert.match(busy, /data-action="repair_gear" disabled/);
});

test('Chân dung và tên đạo hữu thay đổi theo lựa chọn, có trạng thái trống', () => {
  const game = demoSnapshot(now, 7);
  const portraits = new Set();
  for (const npc of game.npcs) {
    const html = heavenScreen(game, 'npcs', String(npc.id), 'all');
    const profile = html.slice(html.indexOf('class="npc-profile-left"'));
    assert.ok(profile.includes('<h3>' + npc.name + '</h3>'));
    assert.ok(html.includes('value="' + npc.id + '" selected'));
    portraits.add(profile.match(/--portrait-x:[^"]+/)[0]);
  }
  assert.equal(portraits.size, game.npcs.length);
  assert.match(heavenScreen({ ...game, npcs: [] }, 'npcs', '', 'all'), /Chưa có đạo hữu/);
});

test('Ánh sáng thay đổi theo giờ địa phương', () => {
  const light = h => skyAt(new Date(2027, 0, 2, h).getTime()).light;
  assert.deepEqual([4, 5, 7, 16, 17, 19].map(light), ['night', 'twilight', 'day', 'day', 'twilight', 'night']);
});
