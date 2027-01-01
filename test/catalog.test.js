import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { attendancePoints, serverBonus } from '../src/rules/attendance.js';
import { BEASTS, fight, fighter, monster, powerOf } from '../src/rules/combat.js';
import { config } from '../src/config.js';
import { openStore } from '../src/node/db.js';
import { GEAR_GRADES, LURES, SLOTS, STARTER, capacityOf, gearCost, pieceBonus, pieceCapacity, repairCost, slotCost } from '../src/rules/gear.js';
import { FORMULAS, RARITIES, bonusChance, brewChance, brewGrades } from '../src/rules/alchemy.js';
import { BLUEPRINTS, COMMON_BLUEPRINTS, forgeBoost, forgeChance, forgeGrades, isTool, planOf } from '../src/rules/forge.js';
import { WEAPONS, WEAPON_CLASSES, spiritPool, weaponBonus } from '../src/rules/weapons.js';
import { FLYING_SWORDS, FLYING_SWORD_ELEMENTS, FLYING_SWORD_RANKS, HIDDEN_STATS, flyingSwordBonus, hiddenPool } from '../src/rules/flying-swords.js';
import { dealPrice } from '../src/store/market.js';
import { AUCTION, MERCHANT } from '../src/rules/market.js';
import { BUFFS, FOUND_GRADES, ITEMS, PILL_GRADES, isItem, pillFor, pillKey, pillRange, pillRealmRate, pillShare } from '../src/rules/items.js';
import { INSIGHT_PILLS, learnBonus } from '../src/rules/insight.js';
import { PHYSIQUES, luckOf, physiqueBonus } from '../src/rules/physiques.js';
import { giftPrice } from '../src/rules/npc.js';
import { dread, natureOf, willingPrice } from '../src/rules/personality.js';
import { PATHS, REALMS, ROOTS, ROOT_GRADES, STAGES, breakthroughChance, breakthroughLoss, costRate, pathGain, quest, realmCost, speed, tierCost } from '../src/rules/realms.js';
import { POWERS, POWER_RANKS, POWER_TYPES, focusOf, powerBonus, powerText } from '../src/rules/powers.js';
import { MIND, RENOWN, mindOf, renownOf } from '../src/rules/renown.js';
import { RECIPES } from '../src/rules/roots.js';
import { SKILLS, SKILL_TYPES, skillAt, skillExpOf, skillLevel } from '../src/rules/skills.js';
import { WORLD_LEVELS, worldInfo, worldVein } from '../src/rules/world.js';
import { fleeChance, willOf } from '../src/rules/journey.js';
import { craftMs } from '../src/rules/furnace.js';
import { ELEMENTS, GRADES, TECHNIQUES, bonusOf, expOf, fitOf } from '../src/rules/techniques.js';

const folder = new URL('../src/catalog/', import.meta.url);
const files = Object.fromEntries(
  readdirSync(folder).map((name) => [name.replace('.json', ''), JSON.parse(readFileSync(new URL(name, folder), 'utf8'))]),
);
const at = (root, path) => path.split('.').reduce((value, key) => value?.[key], root);

const MATH = { lamTron: Math.round, lamTronLen: Math.ceil, lamTronXuong: Math.floor, can: Math.sqrt, min: Math.min, max: Math.max };
/** Tính một công thức trong cong-thuc.json với các biến cho trước. */
function calc(id, bien) {
  const formula = at(files['cong-thuc'], id);
  assert.deepEqual(Object.keys(bien).sort(), Object.keys(formula.bien).sort(), `${id}: thiếu hoặc thừa biến`);
  const so = Object.fromEntries(Object.entries(formula.so).map(([name, path]) => [name, at({ ...files, config }, path)]));
  for (const [name, value] of Object.entries(so)) assert.equal(typeof value, 'number', `${id}: không tìm thấy hằng số ${name}`);
  const scope = { ...MATH, ...so, ...bien };
  return new Function(...Object.keys(scope), `return ${formula.congThuc}`)(...Object.values(scope));
}
const close = (actual, expected, message) =>
  assert.ok(Math.abs(actual - expected) < 1e-9 * Math.max(1, Math.abs(expected)), `${message}: ${actual} khác ${expected}`);

const NOW = Date.parse('2026-01-01T05:00:00Z');
function person(changes = {}) {
  const store = openStore(':memory:');
  const row = { ...store.getCultivator('g', 'u'), ...changes };
  store.close?.();
  return row;
}

test('catalog: các file chỉ tham chiếu tới thứ có thật', () => {
  const known = (key, list, where) => assert.ok(Object.hasOwn(list, key), `${where}: không có "${key}"`);
  for (const [key, { element, grade, skill }] of Object.entries(TECHNIQUES)) {
    known(grade, GRADES, key);
    known(skill, SKILLS, key);
    if (element !== null) known(element, ELEMENTS, key);
  }
  for (const [key, { element, type }] of Object.entries(SKILLS)) {
    known(type, SKILL_TYPES, key);
    if (element !== null) known(element, ELEMENTS, key);
  }
  for (const [key, { element, grade }] of Object.entries(PHYSIQUES)) {
    known(grade, files['the-chat'].grades, key);
    if (element && element !== 'every') known(element, ELEMENTS, key);
  }
  for (const { beats } of Object.values(ELEMENTS)) known(beats, ELEMENTS, 'beats');
  for (const { pill } of REALMS.slice(1)) assert.ok(isItem(pill), pill);
  for (const { item } of Object.values(RECIPES)) assert.ok(isItem(item), item);
  for (const lure of LURES.slice(1)) assert.ok(isItem(lure), lure);
  for (const { lure } of Object.values(config.journey.kinds)) assert.ok(LURES.includes(lure), lure);
  for (const kind of Object.keys(config.journey.kinds)) known(kind, BEASTS, 'kinds');
  for (const slot of STARTER) known(slot, SLOTS, 'starter');
  for (const [slot, { names }] of Object.entries(SLOTS)) if (slot !== 'vu_khi' && slot !== 'phi_kiem') assert.equal(names.length, GEAR_GRADES.length, slot);
  assert.deepEqual([WORLD_LEVELS[0].qi, WORLD_LEVELS[0].speed], [0, 0]);
  for (const item of Object.keys(worldInfo(WORLD_LEVELS.length + 1).items)) assert.ok(isItem(item), item);
  for (const [index, { name, qi, speed: rate, items }] of WORLD_LEVELS.entries()) {
    for (const item of Object.keys(items)) assert.ok(isItem(item), `${name}: ${item}`);
    if (index) assert.ok(qi > WORLD_LEVELS[index - 1].qi && rate > WORLD_LEVELS[index - 1].speed, name);
  }
  assert.equal(files['chien-dau'].monsters.length, REALMS.length);
  assert.equal(config.breakthrough.days.length, REALMS.length - 1);
  assert.equal(config.breakthrough.activities.length, REALMS.length - 1);
  assert.equal(STAGES.length, 4);
  assert.deepEqual([Object.keys(PATHS.truc_co).length, Object.keys(PATHS.kim_dan).length], [3, 9]);
  assert.deepEqual(REALMS.map(({ paths }) => paths ?? null).filter(Boolean), ['truc_co', 'kim_dan']);
  for (const [name, table] of Object.entries(PATHS)) {
    const grades = Object.values(table);
    for (const [index, { items, ...path }] of grades.entries()) {
      for (const item of Object.keys(items)) assert.ok(isItem(item), `${name}: ${item}`);
      if (!index) continue;
      for (const key of ['qi', 'cost', 'speed', 'hp', 'attack', 'defense', 'carry']) assert.ok(path[key] > grades[index - 1][key], `${name} ${key}`);
      assert.ok(path.chance < grades[index - 1].chance, name);
    }
  }
  for (const item of config.breakthrough.lostItems) assert.ok(isItem(item), item);
  for (const item of Object.keys(config.journey.treasures)) assert.ok(isItem(item), item);
  for (const [index, { stats }] of REALMS.entries()) if (index) assert.ok(stats.hp > REALMS[index - 1].stats.hp);
  assert.ok(Object.keys(POWERS).length >= REALMS.length - 1); // đủ để không trùng
  for (const [key, { type, bonus, effect }] of Object.entries(POWERS)) {
    known(type, POWER_TYPES, key);
    assert.ok(type === 'buff' ? bonus && !effect : effect && !bonus, key);
    assert.doesNotMatch(powerText({ key, rank: 0 }), /undefined|NaN/);
  }
  assert.ok(ITEMS.hoi_linh.energy >= Math.max(...Object.values(SKILL_TYPES).map(({ cost }) => cost ?? 0))); // một viên luôn đủ tung kỹ năng
  assert.equal(ROOTS.length, Object.keys(ELEMENTS).length);
  const { start, masteryExp, masteryNames } = config.alchemy;
  for (const [key, { rarity, level, items, chance, count }] of Object.entries(FORMULAS)) {
    known(rarity, RARITIES, key);
    assert.ok(level >= 1 && level <= PILL_GRADES, key);
    for (const item of Object.keys(items)) assert.ok(isItem(item) && !ITEMS[item].grade, `${key}: ${item}`);
    assert.ok(chance > 0 && chance <= 1 && count >= 1, key);
  }
  for (const key of start) assert.equal(FORMULAS[key].level, 1, key);
  assert.equal(masteryExp.length, masteryNames.length);
  for (const item of Object.keys(config.journey.herbs)) assert.ok(isItem(item) && ITEMS[item].size === 0, item);
  // Mua rẻ nhất cũng không bán lại có lời, và giá luôn thấp hơn cửa hàng.
  for (const [goods, rate] of [[MERCHANT, config.trade.minRate], [AUCTION, config.trade.startRate]]) {
    for (const [item, { count, price }] of Object.entries(goods)) {
      assert.ok(isItem(item), item);
      if (item === 'dan_quyen' || item === 'khi_pho') continue;
      assert.ok(price * rate > (ITEMS[item].sell ?? 0) * count, item);
    }
  }
  // Mỗi công pháp đặc biệt có đúng một loại đan để luyện.
  const special = Object.keys(TECHNIQUES).filter((key) => TECHNIQUES[key].special);
  assert.deepEqual(Object.values(ITEMS).flatMap(({ use }) => use?.technique ?? []).sort(), special.sort());
  assert.deepEqual([config.alchemy.levelExp.length, FOUND_GRADES.length], [PILL_GRADES, PILL_GRADES]);
});

test('đan 9 phẩm: phẩm cao mạnh hơn, chỉ phẩm 1 bán và nhặt theo trọng số', () => {
  const bases = Object.keys(ITEMS).filter((key) => ITEMS[key].grade === 1);
  assert.equal(bases.length, 24);
  // Mọi loại đan đều có đan phương: đan chia phẩm, đan đột phá và các đan dùng được khác. Bùa, nguyên liệu và thư tịch thì không.
  const pills = Object.keys(ITEMS).filter((key) => (ITEMS[key].grade ?? 1) === 1 && /Đan( phẩm 1)?$/.test(ITEMS[key].name) && key !== 'yeu_dan' && !ITEMS[key].use?.insight);
  assert.deepEqual(Object.keys(FORMULAS).sort(), pills.sort());
  assert.deepEqual(BUFFS, { all: 'tu_linh', voice: 'an_than', chat: 'ngo_dao' });
  const strength = ({ use, chance, energy, heal, keep }) => use?.qi ?? use?.will ?? use?.train ?? use?.rate ?? use?.amount ?? chance ?? energy ?? heal ?? 1 / keep;
  for (const base of bases) {
    for (let grade = 1; grade <= PILL_GRADES; grade += 1) {
      const item = ITEMS[pillKey(base, grade)];
      assert.deepEqual([item.base, item.grade, Boolean(item.price)], [base, grade, grade === 1 && Boolean(ITEMS[base].price)]);
      assert.ok(item.note.length <= 100 && !/[{}]|NaN|undefined/.test(item.note), item.note);
      if (grade > 1) {
        assert.ok(strength(item) > strength(ITEMS[pillKey(base, grade - 1)]), item.name);
        assert.ok(!item.find);
      }
    }
  }
  assert.match(ITEMS.tu_khi_p9.note, /60\.000/);
  assert.match(ITEMS.tu_linh.note, /^\+50% /);
  assert.match(ITEMS.ho_mach_p9.note, /75%/);
});

test('hấp thu đan: đúng khoảng thì trọn vẹn, phẩm thấp yếu đi, phẩm cao không hơn phẩm cao nhất của khoảng', () => {
  assert.deepEqual([0, 1, 2, 12].map((realm) => Object.values(pillRange(realm))), [[1, 3], [1, 3], [2, 4], [7, 9]]);
  const strength = ({ use, chance, energy, heal, keep }) => use?.qi ?? use?.will ?? use?.train ?? use?.rate ?? use?.amount ?? chance ?? energy ?? heal ?? 1 - keep;
  for (const base of Object.keys(ITEMS).filter((key) => ITEMS[key].grade === 1)) {
    for (let realm = 0; realm < REALMS.length; realm += 1) {
      const { low, high } = pillRange(realm);
      const at = (grade) => strength(pillFor(pillKey(base, grade), realm));
      for (let grade = 1; grade <= PILL_GRADES; grade += 1) {
        const full = strength(ITEMS[pillKey(base, Math.min(grade, high))]);
        close(at(grade), full * pillShare(grade, realm), `${base} ${grade} ${realm}`);
        assert.ok(grade < low ? at(grade) < full : at(grade) === full);
        if (grade > 1) assert.ok(at(grade) >= at(grade - 1));
        assert.doesNotMatch(pillFor(pillKey(base, grade), realm).note, /[{}]|NaN|undefined/);
      }
    }
  }
  assert.match(pillFor('tu_khi', 12).note, /^\+8\.000 /);
  assert.equal(pillFor('truc_co', 5), ITEMS.truc_co);
});

test('đan ngộ tính: cấp càng cao càng mạnh, càng hiếm, chỉ gặp được', () => {
  assert.equal(INSIGHT_PILLS.length, 4);
  for (const [index, key] of INSIGHT_PILLS.entries()) {
    const { price, find, use } = ITEMS[key];
    assert.ok(!price && !find && !Object.hasOwn(MERCHANT, key) && !Object.hasOwn(AUCTION, key) && !Object.hasOwn(FORMULAS, key), key);
    if (!index) continue;
    const before = ITEMS[INSIGHT_PILLS[index - 1]].use;
    assert.ok(use.insight > before.insight && use.realm > before.realm && use.limit < before.limit && use.weight < before.weight, key);
  }
});

test('1.468 vũ khí: tên không trùng, món nào cũng luyện được, cảnh giới cao thì mạnh, bền và luyện lâu hơn', () => {
  const list = Object.values(WEAPONS);
  assert.equal(list.length, 1468);
  assert.equal(new Set(list.map(({ name }) => name)).size, 1468);
  assert.equal(files['vu-khi'].classByRealm.length, REALMS.length);
  for (const names of Object.values(files['vu-khi'].names)) assert.equal(names.length, REALMS.length);
  for (const { spirit } of WEAPON_CLASSES) assert.equal(spirit.length, GEAR_GRADES.length);
  for (const { realmPower } of Object.values(config.journey.kinds)) assert.equal(realmPower.length, REALMS.length);
  assert.equal(new Set(BLUEPRINTS).size, BLUEPRINTS.length);
  for (const key of BLUEPRINTS) assert.ok(!Object.hasOwn(FORMULAS, key), key); // khí phổ và đan phương dùng chung cột khi mua bán
  assert.ok(Object.hasOwn(WEAPONS, config.weapon.starter) && config.forge.start.every((key) => COMMON_BLUEPRINTS.includes(key)));
  for (const target of [...Object.keys(WEAPONS), ...COMMON_BLUEPRINTS.filter(isTool), ...['ao', 'mu', 'giay', 'nhan', 'tui', 'dai', 'ngoc'].flatMap((slot) => GEAR_GRADES.map((_, grade) => `${slot}@${grade}`))]) {
    const { items, level, minutes, chance, blueprint } = planOf(target);
    for (const [item, count] of Object.entries(items)) assert.ok(isItem(item) && count > 0, `${target}: ${item}`);
    assert.ok(level >= 1 && level <= 9 && minutes > 0 && chance > 0 && BLUEPRINTS.includes(blueprint), target);
  }
  for (const { key } of list) for (const skill of spiritPool(key)) assert.ok(Object.hasOwn(files['vu-khi'].skills, skill), key);
  const row = person();
  for (const { type, element, realm, unique } of list) {
    if (unique || !realm) continue;
    const [low, high] = [realm - 1, realm].map((at) => `${type}_${element}_${at}`);
    const power = (model) => Object.values(weaponBonus(row, { model })).reduce((sum, value) => sum + value, 0);
    assert.ok(power(high) > power(low) && planOf(high).minutes > planOf(low).minutes, high);
  }
  for (const item of Object.keys(config.journey.ores)) assert.ok(isItem(item) && ITEMS[item].sell, item);
  // Khoáng và thiên tài địa bảo nào cũng kiếm được và có chỗ dùng.
  const needed = new Set([...Object.keys(WEAPONS), ...COMMON_BLUEPRINTS.filter(isTool), ...['dai', 'ngoc'].map((slot) => `${slot}@4`)].flatMap((target) => Object.keys(planOf(target).items)));
  for (const item of [...Object.keys(config.journey.ores), 'hoa_lien', 'phuong_vu', 'long_lan', 'nguyet_hoa', 'thai_duong', 'bo_de']) assert.ok(needed.has(item), item);
  for (const item of needed) assert.ok(item === 'yeu_dan' || worldVein(item) || [config.journey.ores, config.journey.treasures, config.journey.herbs].some((table) => Object.hasOwn(table, item)), item);
  for (const [key, { minutes }] of Object.entries(FORMULAS)) assert.ok(minutes > 0, key);
});

test('136 Phi Kiếm: 6 bậc, 9 thuộc tính, 19 độc bản, 11 chỉ số ẩn, tên không trùng và luyện được', () => {
  const list = Object.values(FLYING_SWORDS);
  assert.equal(list.length, 136);
  assert.equal(new Set(list.map(({ name }) => name)).size, 136);
  assert.equal(FLYING_SWORD_RANKS.length, 6);
  assert.equal(FLYING_SWORD_ELEMENTS.length, 9);
  assert.equal(Object.keys(HIDDEN_STATS).length, 11);
  assert.ok(Object.hasOwn(FLYING_SWORDS, config.flyingSword.starter));
  for (const sword of list) {
    const plan = planOf(sword.key);
    assert.ok(plan && plan.piece?.slot === 'phi_kiem', sword.key);
    for (const [item, count] of Object.entries(plan.items)) assert.ok(isItem(item) && count > 0, `${sword.key}: ${item}`);
    assert.ok(plan.level >= 1 && plan.level <= 9 && plan.minutes > 0 && plan.chance > 0, sword.key);
    for (const hidden of hiddenPool(sword.key)) assert.ok(Object.hasOwn(HIDDEN_STATS, hidden), `${sword.key}: ${hidden}`);
  }
  const row = person();
  for (let realm = 1; realm < REALMS.length; realm += 1) {
    const low = flyingSwordBonus(row, { model: `pk_phong_${realm - 1}`, grade: 0, level: 0, durability: 100 });
    const high = flyingSwordBonus(row, { model: `pk_phong_${realm}`, grade: 0, level: 0, durability: 100 });
    assert.ok(high.attack > low.attack && high.maxWill > low.maxWill && high.journeyCost > low.journeyCost);
  }
});

test('danh vọng, tâm tính: bậc tăng dần, giảm giá không để mua đi bán lại có lời', () => {
  for (const [levels, of, column] of [[RENOWN.levels, renownOf, 'danh_vong'], [MIND.levels, mindOf, 'tam_tinh']]) {
    for (const [index, item] of levels.entries()) {
      assert.deepEqual([of({ [column]: item.points }).level, of({ [column]: item.points }).name], [index, item.name]);
      const before = levels[index - 1];
      if (before) for (const key of Object.keys(item).filter((name) => name !== 'name')) assert.ok(item[key] > before[key], item.name);
    }
  }
  const lowest = 1 - RENOWN.levels.at(-1).discount / 100;
  for (const [key, { price, sell }] of Object.entries(ITEMS)) if (price && sell) assert.ok(sell <= price * lowest, key);
  const famous = { danh_vong: RENOWN.levels.at(-1).points };
  for (const [item, { count, price }] of Object.entries(MERCHANT)) {
    if (!price) continue;
    const cost = dealPrice(famous, { item, count }, Math.round(price * config.trade.minRate));
    if (ITEMS[item]?.sell) assert.ok(ITEMS[item].sell * count <= cost, `thương nhân bán ${item}`);
    assert.ok(cost < price, item);
  }
});

test('catalog: mọi file có mô tả, chú thích trỏ đúng mục', () => {
  for (const [name, { moTa, chuThich, ...data }] of Object.entries(files)) {
    assert.ok(moTa, name);
    if (name === 'cong-thuc') continue;
    for (const path of Object.keys(chuThich)) assert.notEqual(at(data, path), undefined, `${name}: ${path}`);
  }
});

test('công thức: khớp với mã', () => {
  const checked = new Set();
  const same = (id, bien, actual) => {
    checked.add(id);
    close(calc(id, bien), actual, id);
  };

  const row = person({
    realm: 2, qi: tierCost(2, 1, 1.05) + tierCost(2, 2, 1.05), root: 3, root_grade: 1, elements: 0b11000, physique: 'hoa_thanh', technique: 'hoa_1',
    technique_exp: expOf(4), ngo_tinh: 3, can_cot: 4, khi_van: 5, the_phach: 6, dao_speed: 12, dao_hp: 25, dao_attack: 15, dao_defense: 7,
    fails: 2, boost: 0, guard: 0, debuff_speed: 0, debuff_combat: 0, tam_tinh: 600, passives: [], skills: [], technique_at: 0,
    truc_co: 2, kim_dan: 0, powers: [{ key: 'thon_linh', rank: 1, realm: 1 }, { key: 'kim_cuong', rank: 2, realm: 2 }],
  });
  const technique = bonusOf('hoa_1', row.elements, row.technique_exp);
  const physique = physiqueBonus(row);

  // Đan dược
  same('danDuoc.phamDan', { goc: 20000, grow: ITEMS.tu_khi.grow, pham: 7 }, ITEMS.tu_khi_p7.use.qi);
  same('danDuoc.linhKhi', { qi: 30000, canhGioi: 3 }, 30000 * pillRealmRate(3));
  for (const [realm, grade] of [[0, 1], [2, 1], [12, 1], [12, 8]]) same('danDuoc.hapThu', { canhGioi: realm, pham: grade }, pillShare(grade, realm));
  same('congPhap.linhHoi', { ngoTinh: 3 }, learnBonus(row));
  const { chance: easy, level: yeuCau } = FORMULAS.tu_linh;
  same('danDuoc.thanhCong', { chance: easy, danSu: 5, yeuCau, thongThao: 3 }, brewChance('tu_linh', 5, 3));
  same('danDuoc.themVien', { danSu: 5, yeuCau, thongThao: 3 }, bonusChance('tu_linh', 5, 3));
  same('danDuoc.phamRaLo', { cap: 6, pham: 4 }, brewGrades(6)[3][1]);

  // Tu luyện
  same('tuLuyen.linhKhiTang', { canhGioi: 3, tang: 5, canCo: 1.4 }, tierCost(3, 5, 1.4));
  const pace = {
    canhGioi: 2, linhCan: ROOTS[3].speed, phamLinhCan: ROOT_GRADES[1].speed, daoTam: 12,
    congPhap: technique.speed, theChat: physique.speed, thanThong: powerBonus(row, 'speed'), chiSo: 3, dan: 0, tamTinh: 10, tauHoa: 1,
  };
  same('tuLuyen.tocDo', pace, speed(row, NOW, 'chat'));
  same(
    'tuLuyen.tocDo',
    { ...pace, chiSo: 4, dan: pillFor('tu_linh', 2).use.rate, tauHoa: config.woe.speed },
    speed({ ...row, buff_all: NOW + 1, debuff_speed: NOW + 1 }, NOW, 'voice'),
  );

  // Đột phá
  const chance = { canhGioi: 2, capDotPha: PATHS.thuong.thuong.chance, thatBai: 2, khiVan: 5, tamTinh: mindOf(row).chance, phaChuong: 0 };
  same('dotPha.tiLe', chance, breakthroughChance(row, 'thuong'));
  same('dotPha.tiLe', { ...chance, phaChuong: pillFor('pha_chuong', 2).chance }, breakthroughChance({ ...row, boost: 1 }, 'thuong'));
  const loss = { linhKhiCanhGioi: realmCost(2, costRate(row)), thePhach: 6, hoMach: 1 };
  same('dotPha.linhKhiMat', loss, breakthroughLoss(row));
  same('dotPha.linhKhiMat', { ...loss, hoMach: pillFor('ho_mach', 2).keep }, breakthroughLoss({ ...row, guard: 1 }));
  const { messages, messagesStep } = config.breakthrough;
  same('dotPha.yeuCau', { goc: messages, canhGioi: 2, buoc: messagesStep }, quest(2).messages);

  // Thần thông
  assert.equal(costRate(row), 1 + PATHS.truc_co.dia.cost);
  same('thanThong.thuongDotPha', { goc: PATHS.thuong.thuong.hp, carryTrucCo: 0.2, carryKimDan: 1 }, pathGain({ ...row, kim_dan: 9 }, 'thuong').hp);
  same('thanThong.chuyenTam', { cap: 4, ngay: 12 }, focusOf(row, NOW, NOW - 12 * 86_400_000));
  same('thanThong.chuyenTam', { cap: 4, ngay: 3 }, focusOf({ ...row, technique_at: NOW - 3 * 86_400_000 + config.technique.switchMs }, NOW, 1));
  same('thanThong.tacDung', { goc: POWERS.kim_cuong.bonus.hp, rate: POWER_RANKS[2].rate }, powerBonus(row, 'hp'));

  // Công pháp, kỹ năng, thể chất
  same('congPhap.thuanThuc', { cap: 4 }, expOf(4));
  same('congPhap.hopHe', { soHe: 2 }, fitOf('hoa_1', row.elements));
  same(
    'congPhap.tacDung',
    { goc: files['cong-phap'].base.hoa.attack, pham: GRADES.hoang.rate, hopHe: fitOf('hoa_1', row.elements), cap: 4 },
    technique.attack,
  );
  same('kyNang.thuanThuc', { cap: 3 }, skillExpOf(3));
  for (const level of [1, 5, 10]) same('kyNang.capToiDa', { capCongPhap: level }, skillLevel(1e9, expOf(level)));
  same('kyNang.tacDung', { goc: SKILLS.hoa_1.power, cap: 3 }, skillAt('hoa_1', 3).power);
  same('theChat.tacDung', { goc: PHYSIQUES.hoa_thanh.attack, congHuong: config.physique.resonance[2] }, physique.attack);

  // Chiến đấu
  const worn = (key) => row.gear.reduce((sum, item) => sum + (pieceBonus(row, item)[key] ?? 0), 0);
  const heSoCanhGioi = calc('chienDau.heSoCanhGioi', { tang: 3, ky: 0 });
  const { stats } = REALMS[2];
  const nature = { tinh_cach: 5, tinh_cach_phu: 1 };
  const { courage, caution, greed, warmth, study } = natureOf(nature);
  same('tinhCach.sucYeuThu', { ganDa: courage, canTrong: caution }, dread(nature));
  same('tinhCach.giaTuTra', { giaTri: 1000, thamLam: greed, hoaNha: warmth, hieuHoc: study }, willingPrice(nature, { worth: 1000, formula: 'x' }));
  same('npc.giaQua', { canhGioi: 3 }, giftPrice({ realm: 3 }));
  checked.add('chienDau.heSoCanhGioi');
  const me = fighter(row, NOW);
  const stat = { heSoCanhGioi, tamMa: 1 };
  same('chienDau.chiSo', { ...stat, goc: stats.hp, diem: 6, congThem: 25 + technique.hp + physique.hp + powerBonus(row, 'hp') + worn('hp') }, me.hp);
  const attack = { ...stat, goc: stats.attack, diem: 3, congThem: 15 + technique.attack + physique.attack + worn('attack') };
  same('chienDau.chiSo', attack, me.attack);
  same('chienDau.chiSo', { ...attack, tamMa: config.woe.combat }, fighter({ ...row, debuff_combat: NOW + 1 }, NOW).attack);
  same('chienDau.chiMang', { khiVan: 5, congThem: physique.crit }, me.crit);
  same('chienDau.tocDanh', { congThem: physique.haste + worn('haste') }, me.haste);
  same('chienDau.linhLuc', { canhGioi: 2, ngoTinh: 3, congThem: technique.energy }, me.energy);
  same('chienDau.neDon', { khiVan: 5, congThem: technique.dodge + worn('dodge') }, me.dodge);
  same('chienDau.giamThuong', { canCot: 4, congThem: technique.guard + worn('guard') }, me.guard);
  same('chienDau.chienLuc', { cong: me.attack, thu: me.defense, hp: me.hp, tocDanh: me.haste }, powerOf(me));
  const beast = config.journey.kinds.tinhanh;
  same('chienDau.yeuThu', { goc: stats.attack, heSoCanhGioi, power: beast.power, realmPower: beast.realmPower[2] }, monster(row, 'tinhanh', () => 0).attack);
  // Người đầu dùng kỹ năng khắc hệ, người sau chỉ đánh thường. random 0,5 thì không dao động và không chí mạng.
  const first = { hp: 9999, attack: 100, defense: 40, crit: 0, haste: 200, element: 'hoa', skills: [{ name: 'A', cooldown: 1, power: 1.4, pierce: 0.4 }] };
  const second = { hp: 9999, attack: 90, defense: 55, crit: 1, guard: 0.2, element: 'kim' };
  const { log } = fight(first, second, () => 0.5);
  const hit = { cong: 100, thu: 55, daoDong: 1, chiMang: 1, kyNang: 1.4, khacHe: config.combat.counter, xuyenThu: 0.4, giamThuong: 0.2 };
  same('chienDau.satThuong', hit, log.find(({ side }) => side === 0).damage);
  const back = { cong: 90, thu: 40, daoDong: 1, chiMang: config.combat.critDamage, kyNang: 1, khacHe: 1, xuyenThu: 0, giamThuong: 0 };
  same('chienDau.satThuong', back, log.find(({ side }) => side === 1).damage);

  // Trang bị
  const ring = { slot: 'nhan', grade: 1, level: 2, durability: 70 };
  const geared = { ...row, slot_nhan: 3, gear: [ring] };
  const size = calc('trangBi.tacDung', { goc: SLOTS.nhan.capacity, pham: GEAR_GRADES[1].capacity, cap: 2, capO: 3 });
  assert.equal(pieceCapacity(geared, ring), Math.round(size));
  const robe = { slot: 'ao', grade: 2, level: 1, durability: 9 };
  same('trangBi.tacDung', { goc: SLOTS.ao.bonus.hp, pham: GEAR_GRADES[2].rate, cap: 1, capO: 0 }, pieceBonus({ ...row, slot_ao: 0 }, robe).hp);
  const blade = { slot: 'vu_khi', grade: 1, model: 'dd_long_tuyen', spirit: 1 + config.weapon.spiritExp[2] };
  const { uniqueBonus, resonance } = config.weapon;
  const weapon = { goc: files['vu-khi'].types.kiem.bonus.attack, canhGioi: 4, docBan: uniqueBonus, bac: 3 };
  same('trangBi.vuKhi', { ...weapon, congHuong: 1 }, weaponBonus(row, blade).attack);
  same('trangBi.vuKhi', { ...weapon, congHuong: resonance }, weaponBonus({ ...row, technique: 'thuy_1' }, blade).attack);

  // Luyện khí
  const boost = forgeBoost(1.5, ['dia_hoa_tinh', 'toi_linh']);
  const plan = planOf('kiem_hoa_5');
  same('luyenKhi.thoiGian', { phut: plan.minutes, soMe: 1, phamNghe: 7, yeuCau: plan.level, thongThao: 3 }, craftMs(config.forge, plan.minutes, 1, 7 - plan.level, 3));
  same('luyenKhi.thanhCong', { chance: plan.chance, khiSu: 7, yeuCau: plan.level, thongThao: 3, them: 1.5 * config.forge.oreChance + ITEMS.dia_hoa_tinh.aid.chance }, forgeChance(plan, 7, 3, boost));
  same('luyenKhi.phamChat', { quality: config.forge.quality[2], khiSu: 7, yeuCau: plan.level, thongThao: 3, tinhLuyen: 1.5 + ITEMS.toi_linh.aid.fine, pham: 2 }, forgeGrades(plan, 7, 3, boost)[2][1]);
  same('trangBi.sucChua', { nhan: pieceCapacity(geared, ring), tui: 0 }, capacityOf(geared));
  same('trangBi.nangCapLinhThach', { cap: 2, pham: 1 }, gearCost(ring).points);
  same('trangBi.nangCapHuyenThiet', { cap: 2, pham: 1 }, gearCost(ring).ore);
  same('trangBi.nangOLinhThach', { capO: 3 }, slotCost(3).points);
  same('trangBi.nangOHuyenThiet', { capO: 3 }, slotCost(3).ore);
  same('trangBi.suaChua', { doBenMat: GEAR_GRADES[1].durability - 70, pham: 1 }, repairCost(ring));

  // Lịch luyện, điểm danh
  same('lichLuyen.boTron', { flee: beast.flee, tocDanh: me.haste, khiVan: luckOf(row) }, fleeChance(row, 'tinhanh', NOW));
  const rest = 35 * 60_000;
  same('lichLuyen.hoiTinhLuc', { thoiGian: rest }, 50 - willOf({ will_used: 50, will_at: NOW - rest }, NOW).used);
  for (const streak of [1, 4, 99]) {
    same('diemDanh.caNhan', { chuoi: streak }, attendancePoints(streak));
    same('diemDanh.mayChu', { chuoi: streak }, serverBonus(streak));
  }

  // Công thức nằm trong store không có hàm riêng để so: vẫn phải tính được với hằng số đang dùng.
  const { moTa, chuThich, ...groups } = files['cong-thuc'];
  for (const [group, formulas] of Object.entries(groups)) {
    for (const [name, { bien }] of Object.entries(formulas)) {
      const id = `${group}.${name}`;
      if (!checked.has(id)) assert.ok(Number.isFinite(calc(id, Object.fromEntries(Object.keys(bien).map((key) => [key, 2])))), id);
    }
  }
});
