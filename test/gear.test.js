import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { openStore } from '../src/node/db.js';
import { fighter } from '../src/rules/combat.js';
import { forgeGrades, planOf } from '../src/rules/forge.js';
import { SLOTS, capacityOf, gearCost, maxDurability } from '../src/rules/gear.js';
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
