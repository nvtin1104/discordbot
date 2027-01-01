import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { openStore } from '../src/node/db.js';
import { fighter } from '../src/rules/combat.js';
import { FLYING_SWORDS, FLYING_SWORD_RANKS, HIDDEN_STATS, hiddenStatOf } from '../src/rules/flying-swords.js';
import { forgeGrades, planOf } from '../src/rules/forge.js';
import { SLOTS, capacityOf, flyingSwordEffect, gearCost, maxDurability } from '../src/rules/gear.js';
import { journeyCost, willOf } from '../src/rules/journey.js';
import { speed } from '../src/rules/realms.js';
import { NEW_YEAR_2027_AT } from '../src/store/heaven.js';
import { WEAPONS, spiritSkill } from '../src/rules/weapons.js';
import { DAY, G, NOW, U, give, make } from './helpers.js';

test('trang bị: có sẵn y phục và nhẫn, mặc vào thì mạnh hơn và không chiếm chỗ', async () => {
  const { store, run, press } = make();
  const start = store.gear(G, U);
  assert.deepEqual([start.worn.map(({ slot }) => slot).sort(), start.used, start.capacity], [['ao', 'nhan'], 0, 40]);
  store.adjust(G, U, 10_000);
  assert.match(await press(U, 'gear:buy:mu'), /Đã mua/);
  assert.equal(store.buyGear(G, U, 'tui').status, 'ok');
  assert.equal(store.gear(G, U).used, SLOTS.mu.size + SLOTS.tui.size);
  const weak = fighter(store.getCultivator(G, U), NOW);
  for (const { id } of store.gear(G, U).loose) assert.equal(store.wearGear(G, U, id).status, 'ok');
  const full = store.gear(G, U);
  assert.deepEqual([full.used, full.capacity], [0, 60]);
  assert.ok(fighter(full.row, NOW).attack > weak.attack);
  assert.equal(store.wearGear('khac', 'v', full.worn[0].id).status, 'none'); // đồ của người khác
  assert.match(await run(U, 'trangbi'), /Nón Lá.*Sức chứa/);
  assert.equal(store.takeOff(G, U, 'mu').status, 'ok');
  assert.match(await press(U, 'gear:sell', [String(store.gear(G, U).loose[0].id)]), /Đã bán/);
  assert.equal(store.takeOff(G, U, 'constructor').status, 'none');
});

test('túi đầy: không mua được, đồ rơi bị bỏ lại, không tháo nhẫn được', async () => {
  const { store, press, run } = make();
  store.adjust(G, U, 100_000);
  // Lấp đầy 40/40 bằng vật phẩm đặc biệt (mỗi món chiếm 1 slot).
  for (let i = 0; i < 40; i += 1) give(store, U, 'dia_mach');
  assert.equal(store.buy(G, U, 'phu_thuong', 1), 'full');
  assert.match(await press(U, 'shop:more:phu_thuong:1'), /Túi không đủ chỗ/);
  assert.equal(store.buyGear(G, U, 'mu').status, 'full');
  assert.equal(store.takeOff(G, U, 'nhan').status, 'full');
  assert.equal(capacityOf(store.getCultivator(G, U)), 40);
  give(store, U, 'thien_tinh');
  assert.ok(!store.bag(G, U).some(({ item }) => item === 'thien_tinh'));
  give(store, U, 'linh_thao'); // dược liệu không chiếm chỗ
  assert.ok(store.bag(G, U).some(({ item }) => item === 'linh_thao'));
  assert.match(await run(U, 'tuido'), /40\/40.*đầy/);
});

test('nâng cấp trang bị và ô, hỏng thì mất tác dụng đến khi sửa', async () => {
  const { store, press, dice, hunt } = make();
  assert.equal(store.upgradeGear(G, U, 'ao').status, 'ore');
  dice.next = [];
  // Linh thạch 0,2 -> vật phẩm 0,35 -> Huyền Thiết 0,5
  for (let i = 0; i < 6; i += 1) {
    dice.next = [0.35, 0.5];
    assert.equal(store.roam(G, U, NOW + i * DAY).loot[0].item, 'huyen_thiet');
  }
  store.adjust(G, U, -1_000_000);
  assert.equal(store.upgradeGear(G, U, 'ao').status, 'poor');
  assert.equal(store.gear(G, U).ore, 6);
  store.adjust(G, U, 10_000);
  const guard = () => fighter({ ...store.getCultivator(G, U), qi: 0 }, NOW).defense; // không tính phần tăng theo kỳ
  const before = guard();
  assert.match(await press(U, 'gear:up', ['gear:ao']), /Vải Thô Y \+1/);
  assert.match(await press(U, 'gear:up', ['slot:nhan']), /lên cấp \*\*1/);
  const { ore, capacity, worn } = store.gear(G, U);
  assert.deepEqual([ore, capacity], [6 - gearCost({ grade: 0, level: 0 }).ore - config.gear.slotOre, 41]);
  assert.equal(store.upgradeSlot(G, U, 'constructor').status, 'none');
  assert.equal(worn.find(({ slot }) => slot === 'ao').level, 1);

  dice.value = 0.2;
  const fights = maxDurability({ grade: 0 });
  let broken = [];
  for (let i = 0; i < fights; i += 1) {
    broken = hunt(U, 'thuong', NOW + (10 + i) * DAY).broken;
    store.sellAll(G, U, 'yeu_dan');
  }
  assert.deepEqual(broken.length, 1);
  assert.ok(guard() < before);
  assert.match(await press(U, 'gear:fix'), /Đã sửa hết.*60/);
  assert.ok(guard() >= before);
  assert.equal(store.repairGear(G, U).status, 'none');
});

test('vũ khí: chưa đủ cảnh giới thì không dùng được, linh tính lớn dần và có kỹ năng trong trận', async () => {
  const { store, db, press, run, dice, hunt } = make();
  store.getCultivator(G, U);
  const add = (model, spirit, skill) =>
    db.prepare("INSERT INTO gear (guild_id, user_id, slot, grade, durability, model, spirit, skill) VALUES (?, ?, 'vu_khi', 0, 99, ?, ?, ?) RETURNING id").get(G, U, model, spirit, skill).id;
  const high = add('dd_hien_vien', 1, 'pha');
  assert.equal(store.wearGear(G, U, high).status, 'realm');
  assert.match(await press(U, 'gear:wear', [`gear:${high}`]), /cần cảnh giới \*\*Kim Tiên/);
  const blade = add('kiem_vo_0', 1, 'bao');
  assert.equal(store.wearGear(G, U, blade).status, 'ok');
  const skill = () => fighter(store.getCultivator(G, U), NOW).skills.at(-1);
  assert.equal(skill().name, 'Khí Linh Xuất Thế');
  const { power } = skill();
  dice.value = 0.2;
  assert.equal(hunt().win, true);
  const worn = () => store.gear(G, U).worn.find(({ slot }) => slot === 'vu_khi');
  assert.deepEqual([worn().spirit, worn().durability], [1 + config.weapon.spiritWin, 98]);
  db.exec('UPDATE gear SET spirit = 301 WHERE worn = 1 AND model IS NOT NULL');
  assert.ok(skill().power > power);
  assert.match(await run(U, 'trangbi'), /Linh tính \*\*Nhân Khí Hợp Nhất.*Khí Linh Xuất Thế/);
  db.exec("UPDATE gear SET skill = 'hut' WHERE worn = 1 AND model IS NOT NULL");
  assert.ok(fighter(store.getCultivator(G, U), NOW).powers.lifesteal > 0);
  db.exec('UPDATE gear SET durability = 0 WHERE worn = 1 AND model IS NOT NULL'); // hỏng thì khí linh ngủ yên
  assert.equal(fighter(store.getCultivator(G, U), NOW).powers.lifesteal, 0);
  assert.ok(spiritSkill({ model: 'dd_hien_vien', spirit: 1, skill: 'pha' }).pierce > spiritSkill({ model: 'kiem_kim_10', spirit: 1, skill: 'pha' }).pierce);
  const chance = (level) => {
    const weights = forgeGrades(planOf('kiem_kim_0'), level, 1);
    return weights[4][1] / weights.reduce((sum, [, weight]) => sum + weight, 0);
  };
  assert.ok(chance(9) > chance(1) * 5);
});

test('mỏ khoáng, khí phổ và bản nâng cấp trang bị cũ', () => {
  const { store, dice, db } = make();
  store.getCultivator(G, U);
  dice.value = 0;
  dice.next = [0.53, 0, 0, 0]; // mỏ khoáng, Huyền Thiết, có khí phổ
  const found = store.roam(G, U, NOW);
  assert.deepEqual([found.event, found.ore, found.learned.known], ['ore', { item: 'huyen_thiet', count: 2 }, false]);
  assert.equal(store.blueprints(G, U).known.size, config.forge.start.length + 1);
  dice.value = 0.5;
  for (let i = 0; i < 300; i += 1) {
    dice.next = [0.53, 0, 0, 0, 0, i / 300];
    const { learned } = store.roam(G, U, NOW + (i + 1) * DAY);
    assert.ok(!WEAPONS[learned.formula], learned.formula); // Luyện Khí còn quá xa bản vẽ độc bản
  }
  db.exec("UPDATE cultivators SET realm = 12, truc_co = 1, kim_dan = 1");
  store.getCultivator(G, U); // bù thần thông của các cảnh giới đã qua, có tung xúc xắc
  dice.next = [0.53, 0, 0, 0, 0];
  assert.ok(WEAPONS[store.roam(G, U, NOW + 400 * DAY).learned.formula].unique);

  const folder = mkdtempSync(join(tmpdir(), 'khi-'));
  const file = join(folder, 'bot.db');
  try {
    openStore(file).close();
    const old = new DatabaseSync(file);
    old.exec(`DROP TABLE gear;
      CREATE TABLE gear (id INTEGER PRIMARY KEY, guild_id TEXT NOT NULL, user_id TEXT NOT NULL, slot TEXT NOT NULL, grade INTEGER NOT NULL,
        level INTEGER NOT NULL DEFAULT 0, durability INTEGER NOT NULL, worn INTEGER NOT NULL DEFAULT 0);
      INSERT INTO gear VALUES (1, 'g', 'cu', 'ao', 4, 3, 100, 1);
      INSERT INTO cultivators (guild_id, user_id, root, outfitted) VALUES ('g', 'cu', 3, 1)`);
    old.close();
    for (let i = 0; i < 2; i += 1) { // chỉ nhân độ bền một lần
      const next = openStore(file);
      const [robe] = next.gear(G, 'cu').worn; // đồ đang mặc được giữ dù chưa đủ cảnh giới
      assert.deepEqual([robe.durability, robe.level, robe.model], [200, 3, null]);
      next.close();
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('phi kiếm: ô riêng, giảm tinh lực lịch luyện, tăng chiến đấu, tốc độ, tổng tinh lực và có chỉ số ẩn', async () => {
  const { store, db, press, run, dice } = make();
  store.adjust(G, U, 10_000);
  const beforeRow = store.getCultivator(G, U);
  const baseFight = fighter(beforeRow, NOW);
  const baseWill = willOf(beforeRow, NOW).max;
  const baseCost = journeyCost(beforeRow);
  const baseSpeed = speed(beforeRow, NOW);

  // Mua Phi Kiếm khởi đầu ở cửa hàng và mặc lên ô phi_kiem
  assert.match(await press(U, 'gear:buy:phi_kiem'), /Đã mua .*Phàm Thiết Phi Kiếm/);
  const starter = store.gear(G, U).loose.find(({ slot }) => slot === 'phi_kiem');
  assert.equal(starter.model, config.flyingSword.starter);
  assert.equal(store.wearGear(G, U, starter.id).status, 'ok');

  const starterRow = store.getCultivator(G, U);
  assert.ok(fighter(starterRow, NOW).attack > baseFight.attack);
  assert.ok(fighter(starterRow, NOW).haste > baseFight.haste);
  assert.ok(willOf(starterRow, NOW).max > baseWill);
  assert.ok(speed(starterRow, NOW) > baseSpeed);
  assert.ok(journeyCost(starterRow) <= baseCost);

  // Đổi sang Phi Kiếm bậc cao (Phong hệ + chỉ số ẩn Ngự Phong Hành) ở cảnh giới phù hợp
  db.exec('UPDATE cultivators SET realm = 7, truc_co = 1, kim_dan = 1');
  const addSword = (model, grade, spirit, skill) =>
    db.prepare("INSERT INTO gear (guild_id, user_id, slot, grade, durability, model, spirit, skill) VALUES (?, ?, 'phi_kiem', ?, 200, ?, ?, ?) RETURNING id").get(G, U, grade, model, spirit, skill).id;
  const uniqueId = addSword('pk_dd_truy_phong', 4, 1, 'ngu_phong');
  assert.equal(store.wearGear(G, U, uniqueId).status, 'ok');

  const highRow = store.getCultivator(G, U);
  const highCost = journeyCost(highRow);
  assert.ok(highCost < baseCost, `expected ${highCost} < ${baseCost}`);
  assert.ok(willOf(highRow, NOW).max > willOf({ ...highRow, gear: [] }, NOW).max + 30);
  assert.ok(flyingSwordEffect(highRow, 'flee') > 0);
  assert.ok(hiddenStatOf(highRow.gear.find(({ slot }) => slot === 'phi_kiem')).name === 'Côn Bằng Vạn Lý');

  // Giao diện /trangbi hiện ô Phi kiếm và chỉ số ẩn; nâng cấp ô phi_kiem hoạt động
  const ui = await run(U, 'trangbi');
  assert.match(ui, /Phi kiếm.*Côn Bằng Ngự Phong Kiếm.*Chỉ số ẩn: 🔮 Côn Bằng Vạn Lý/);

  // Chỉ số ẩn chiến đấu (Phá Giáp Kiếm Khí -> xuyên thủ) áp dụng vào fighter.powers
  const combatId = addSword('pk_dd_tu_tieu', 3, 1, 'pha_giap');
  assert.equal(store.wearGear(G, U, combatId).status, 'ok');
  assert.ok(fighter(store.getCultivator(G, U), NOW).powers.pierce > 0);

  // Hỏng thì mất tác dụng
  db.exec("UPDATE gear SET durability = 0 WHERE slot = 'phi_kiem' AND worn = 1");
  assert.equal(fighter(store.getCultivator(G, U), NOW).powers.pierce, 0);
  assert.equal(journeyCost(store.getCultivator(G, U)), baseCost);

  // Luyện Phi Kiếm ở /luyenkhi
  db.prepare("INSERT OR IGNORE INTO blueprints VALUES (?, ?, 'phi_kiem', 0)").run(G, U);
  const forgeUi = await press(U, 'luyenkhi:loai:kiem:0:vo:0', ['phi_kiem']);
  assert.match(forgeUi, /Phàm Thiết Phi Kiếm.*Phàm Kiếm.*Thức tỉnh chỉ số ẩn/);
  assert.equal(FLYING_SWORD_RANKS.length, 6);
  assert.ok(Object.hasOwn(FLYING_SWORDS, 'pk_dd_hon_don'));
  assert.ok(Object.hasOwn(HIDDEN_STATS, 'ngu_phong'));
  dice.next = [];
});

test('quà năm mới Đinh Mùi 2027: chỉ phát từ 00h 01/01/2027, tặng 2027 linh khí, đan thường, Đinh Mùi Kiếm và khôi phục được đợt phát sớm', async () => {
  const { store, db, features, sent, run } = make();
  store.setOption(G, 'heaven_channel', 'thiendao');
  store.getCultivator(G, U);
  store.getCultivator(G, 'u2');
  const beforePoints = store.getMember(G, U).points;
  const beforeQi = store.getCultivator(G, U).qi;

  // Trước 00h ngày 01/01/2027 thì chưa phát
  assert.deepEqual(await features.announceNewYear2027(NEW_YEAR_2027_AT - 1000), []);

  // Đúng 00h ngày 01/01/2027 (UTC+7) mới phát
  const first = await features.announceNewYear2027(NEW_YEAR_2027_AT);
  assert.equal(first.length, 1);
  assert.equal(first[0].count, 2);

  const row = store.getCultivator(G, U);
  const sword = row.gear.find(({ slot }) => slot === 'phi_kiem');
  assert.ok(sword && sword.model === 'pk_dd_dinh_mui' && sword.grade === 4 && sword.skill === 'dinh_mui');
  assert.equal(flyingSwordEffect(row, 'luck'), 0.2027);
  const afterPoints = store.getMember(G, U).points;
  assert.equal(afterPoints, beforePoints + 2027);
  assert.equal(row.qi, beforeQi + 2027);
  const bag = Object.fromEntries(store.bag(G, U).map(({ item, count }) => [item, count]));
  assert.ok(bag.tu_khi === 1 && bag.hoi_luc === 1 && bag.hoi_linh === 1 && bag.hoi_huyet === 1 && bag.thanh_tam === 1);
  // Không tặng đan đột phá / hỗ trợ đột phá
  assert.equal(bag.truc_co, undefined);
  assert.equal(bag.pha_chuong, undefined);
  assert.equal(bag.ho_mach, undefined);
  assert.match(await run(U, 'trangbi'), /Đinh Mùi Kiếm.*\+20,27% may mắn/);
  assert.ok(sent.some(({ path, body }) => path === '/channels/thiendao/messages' && /CHÚC MỪNG NĂM MỚI ĐINH MÙI 2027/.test(body) && /2\.027 linh khí/.test(body)));

  // Chạy lần 2 không phát trùng
  const second = await features.announceNewYear2027(NEW_YEAR_2027_AT + 1000);
  assert.equal(second.length, 0);
  assert.equal(store.getMember(G, U).points, afterPoints);

  // Mô phỏng đợt phát sớm trước 00h và kiểm tra rollback khôi phục lại thế giới + người chơi
  const earlyAt = NEW_YEAR_2027_AT - 60_000;
  store.setOption(G, 'gift_dinh_mui_2027', earlyAt);
  db.prepare('UPDATE cultivators SET qi = qi + 31122027, best_tier = 12 WHERE guild_id = ?').run(G);
  db.prepare('UPDATE worlds SET qi = qi + 62244054, rewarded = 5 WHERE guild_id = ?').run(G);
  const reverted = await features.rollbackEarlyNewYear2027();
  assert.equal(reverted.length, 1);
  assert.equal(store.getOption(G, 'gift_dinh_mui_2027'), null);
  assert.equal(store.getCultivator(G, U).gear.some(({ model }) => model === 'pk_dd_dinh_mui'), false);
  assert.equal(store.getCultivator(G, U).qi, beforeQi + 2027);
  assert.equal(store.getWorld(G).level, 1);
});
