import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { attendancePoints, serverBonus } from '../src/attendance.js';
import { BEASTS, fight, fighter, monster, powerOf } from '../src/combat.js';
import { config } from '../src/config.js';
import { openStore } from '../src/db.js';
import { GEAR_GRADES, LURES, SLOTS, STARTER, capacityOf, gearCost, pieceBonus, pieceCapacity, repairCost, slotCost } from '../src/gear.js';
import { ITEMS, isItem } from '../src/items.js';
import { fleeChance, willOf } from '../src/journeyStore.js';
import { PHYSIQUES, luckOf, physiqueBonus } from '../src/physiques.js';
import { PATHS, REALMS, ROOTS, ROOT_GRADES, breakthroughChance, breakthroughLoss, quest, realmCost, speed, tierCost } from '../src/realms.js';
import { RECIPES } from '../src/roots.js';
import { SKILLS, SKILL_TYPES, skillAt, skillExpOf, skillLevel } from '../src/skills.js';
import { WORLD_LEVELS } from '../src/world.js';
import { ELEMENTS, GRADES, TECHNIQUES, bonusOf, expOf, fitOf } from '../src/techniques.js';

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
  for (const [slot, { names }] of Object.entries(SLOTS)) assert.equal(names.length, GEAR_GRADES.length, slot);
  assert.deepEqual([WORLD_LEVELS[0].qi, WORLD_LEVELS[0].speed], [0, 0]);
  for (const [index, { name, qi, speed: rate, items }] of WORLD_LEVELS.entries()) {
    for (const item of Object.keys(items)) assert.ok(isItem(item), `${name}: ${item}`);
    if (index) assert.ok(qi > WORLD_LEVELS[index - 1].qi && rate > WORLD_LEVELS[index - 1].speed, name);
  }
  assert.equal(files['chien-dau'].monsters.length, REALMS.length);
  assert.equal(config.breakthrough.days.length, REALMS.length - 1);
  assert.equal(config.breakthrough.activities.length, REALMS.length - 1);
  assert.equal(ROOTS.length, Object.keys(ELEMENTS).length);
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
    realm: 2, qi: tierCost(2, 1) + tierCost(2, 2), root: 3, root_grade: 1, elements: 0b11000, physique: 'hoa_thanh', technique: 'hoa_1',
    technique_exp: expOf(4), ngo_tinh: 3, can_cot: 4, khi_van: 5, the_phach: 6, dao_speed: 12, dao_hp: 25, dao_attack: 15, dao_defense: 7,
    fails: 2, boost: 0, guard: 0, debuff_speed: 0, debuff_combat: 0, passives: [], skills: [],
  });
  const technique = bonusOf('hoa_1', row.elements, row.technique_exp);
  const physique = physiqueBonus(row);

  // Tu luyện
  same('tuLuyen.linhKhiTang', { canhGioi: 3, tang: 5 }, tierCost(3, 5));
  const pace = {
    canhGioi: 2, linhCan: ROOTS[3].speed, phamLinhCan: ROOT_GRADES[1].speed, daoTam: 12,
    congPhap: technique.speed, theChat: physique.speed, chiSo: 3, dan: 0, tauHoa: 1,
  };
  same('tuLuyen.tocDo', pace, speed(row, NOW, 'chat'));
  same(
    'tuLuyen.tocDo',
    { ...pace, chiSo: 4, dan: ITEMS.tu_linh.use.rate, tauHoa: config.woe.speed },
    speed({ ...row, buff_all: NOW + 1, debuff_speed: NOW + 1 }, NOW, 'voice'),
  );

  // Đột phá
  const chance = { canhGioi: 2, capDotPha: PATHS.dia.chance, thatBai: 2, khiVan: 5, phaChuong: 0 };
  same('dotPha.tiLe', chance, breakthroughChance(row, 'dia'));
  same('dotPha.tiLe', { ...chance, phaChuong: ITEMS.pha_chuong.chance }, breakthroughChance({ ...row, boost: 1 }, 'dia'));
  const loss = { linhKhiCanhGioi: realmCost(2), thePhach: 6, hoMach: 1 };
  same('dotPha.linhKhiMat', loss, breakthroughLoss(row));
  same('dotPha.linhKhiMat', { ...loss, hoMach: ITEMS.ho_mach.keep }, breakthroughLoss({ ...row, guard: 1 }));
  const { messages, messagesStep } = config.breakthrough;
  same('dotPha.yeuCau', { goc: messages, canhGioi: 2, buoc: messagesStep }, quest(2).messages);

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
  const heSoCanhGioi = calc('chienDau.heSoCanhGioi', { canhGioi: 2, tang: 3 });
  checked.add('chienDau.heSoCanhGioi');
  const me = fighter(row, NOW);
  const stat = { heSoCanhGioi, tamMa: 1 };
  same('chienDau.chiSo', { ...stat, goc: config.combat.hp, diem: 6, congThem: 25 + technique.hp + physique.hp + worn('hp') }, me.hp);
  const attack = { ...stat, goc: config.combat.attack, diem: 3, congThem: 15 + technique.attack + physique.attack + worn('attack') };
  same('chienDau.chiSo', attack, me.attack);
  same('chienDau.chiSo', { ...attack, tamMa: config.woe.combat }, fighter({ ...row, debuff_combat: NOW + 1 }, NOW).attack);
  same('chienDau.chiMang', { khiVan: 5, congThem: physique.crit }, me.crit);
  same('chienDau.tocDanh', { congThem: physique.haste + worn('haste') }, me.haste);
  same('chienDau.chienLuc', { cong: me.attack, thu: me.defense, hp: me.hp, tocDanh: me.haste }, powerOf(me));
  const beast = config.journey.kinds.tinhanh;
  same('chienDau.yeuThu', { goc: config.combat.attack, heSoCanhGioi, power: beast.power }, monster(row, 'tinhanh', () => 0).attack);
  // Người đầu dùng kỹ năng khắc hệ, người sau chỉ đánh thường. random 0,5 thì không dao động và không chí mạng.
  const first = { hp: 9999, attack: 100, defense: 40, crit: 0, haste: 200, element: 'hoa', skills: [{ name: 'A', cooldown: 1, power: 1.4, pierce: 0.4 }] };
  const second = { hp: 9999, attack: 90, defense: 55, crit: 1, element: 'kim' };
  const { log } = fight(first, second, () => 0.5);
  const hit = { cong: 100, thu: 55, daoDong: 1, chiMang: 1, kyNang: 1.4, khacHe: config.combat.counter, xuyenThu: 0.4 };
  same('chienDau.satThuong', hit, log.find(({ side }) => side === 0).damage);
  const back = { cong: 90, thu: 40, daoDong: 1, chiMang: config.combat.critDamage, kyNang: 1, khacHe: 1, xuyenThu: 0 };
  same('chienDau.satThuong', back, log.find(({ side }) => side === 1).damage);

  // Trang bị
  const ring = { slot: 'nhan', grade: 1, level: 2, durability: 70 };
  const geared = { ...row, slot_nhan: 3, gear: [ring] };
  const size = calc('trangBi.tacDung', { goc: SLOTS.nhan.capacity, pham: GEAR_GRADES[1].capacity, cap: 2, capO: 3 });
  assert.equal(pieceCapacity(geared, ring), Math.round(size));
  const robe = { slot: 'ao', grade: 2, level: 1, durability: 9 };
  same('trangBi.tacDung', { goc: SLOTS.ao.bonus.hp, pham: GEAR_GRADES[2].rate, cap: 1, capO: 0 }, pieceBonus({ ...row, slot_ao: 0 }, robe).hp);
  same('trangBi.sucChua', { nhan: pieceCapacity(geared, ring), tui: 0 }, capacityOf(geared));
  same('trangBi.nangCapLinhThach', { cap: 2, pham: 1 }, gearCost(ring).points);
  same('trangBi.nangCapHuyenThiet', { cap: 2, pham: 1 }, gearCost(ring).ore);
  same('trangBi.nangOLinhThach', { capO: 3 }, slotCost(3).points);
  same('trangBi.nangOHuyenThiet', { capO: 3 }, slotCost(3).ore);
  same('trangBi.suaChua', { doBenMat: GEAR_GRADES[1].durability - 70, pham: 1 }, repairCost(ring));

  // Lịch luyện, điểm danh
  same('lichLuyen.boTron', { flee: beast.flee, tocDanh: me.haste, khiVan: luckOf(row) }, fleeChance(row, 'tinhanh', NOW));
  const rest = 35 * 60_000;
  same('lichLuyen.hoiNghiLuc', { thoiGian: rest }, 50 - willOf({ will_used: 50, will_at: NOW - rest }, NOW).used);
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
