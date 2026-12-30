import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { openStore } from '../src/node/db.js';
import { ITEMS } from '../src/rules/items.js';
import { willOf } from '../src/rules/journey.js';
import { PHYSIQUES, physiqueBonus } from '../src/rules/physiques.js';
import { DEFAULT_ROOT, ROOTS, ROOT_GRADES, realmCost } from '../src/rules/realms.js';
import { applyChange, changesOf, costOf, fortuneChanges } from '../src/rules/roots.js';
import { SKILLS, fitsTechnique, skillExpOf, skillLevel } from '../src/rules/skills.js';
import { TECHNIQUES, bonusOf, elementsOf, expOf, levelOf } from '../src/rules/techniques.js';
import { DAY, G, MINUTE, NOW, U, give, make, offerFor } from './helpers.js';

test('Tẩy Tủy Đan không bán, đổi hệ và giữ số hệ, phẩm cấp', () => {
  const { store } = make();
  assert.equal(ITEMS.tay_tuy.price, undefined);
  give(store, U, 'tay_tuy', 5);
  for (let i = 0; i < 5; i += 1) {
    const { root, elements } = store.getCultivator(G, U);
    const { row } = store.useItem(G, U, 'tay_tuy', NOW);
    assert.deepEqual([row.root, row.root_grade], [root, 0]);
    assert.notEqual(row.elements, elements);
  }
});

test('ai cũng bắt đầu bằng Tứ linh căn sơ cấp, dữ liệu cũ được đưa về mức này đúng một lần', () => {
  const { store } = make();
  const size = (row) => elementsOf(row.elements).length;
  for (const user of ['a', 'b', 'c']) {
    const row = store.getCultivator(G, user);
    assert.deepEqual([row.root, row.root_grade, size(row)], [DEFAULT_ROOT, 0, 4]);
  }
  const folder = mkdtempSync(join(tmpdir(), 'bot-'));
  const file = join(folder, 'bot.db');
  try {
    let old = openStore(file);
    old.getCultivator(G, 'thien');
    old.getCultivator(G, 'tu');
    old.close();
    const db = new DatabaseSync(file);
    db.exec("UPDATE cultivators SET root = 4, elements = 1, qi = 500 WHERE user_id = 'thien'");
    db.exec("UPDATE cultivators SET elements = 30 WHERE user_id = 'tu'");
    db.exec('ALTER TABLE cultivators DROP COLUMN root_grade');
    db.exec("INSERT INTO offers VALUES ('x', 'g', 'tu', 'root', '{}', 9e15)");
    db.close();
    old = openStore(file);
    const row = old.getCultivator(G, 'thien');
    assert.deepEqual([row.root, size(row), row.qi], [DEFAULT_ROOT, 4, 500]);
    assert.equal(old.getCultivator(G, 'tu').elements, 30);
    assert.deepEqual(old.offers(G, 'tu', NOW), []);
    old.close();
    const later = new DatabaseSync(file);
    later.exec("UPDATE cultivators SET root = 4, elements = 1 WHERE user_id = 'thien'");
    later.close();
    old = openStore(file);
    assert.equal(old.getCultivator(G, 'thien').root, 4);
    old.close();
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('mọi thay đổi linh căn đều cho kết quả hợp lệ', () => {
  for (let elements = 1; elements < 32; elements += 1) {
    const size = elementsOf(elements).length;
    for (let grade = 0; grade < ROOT_GRADES.length; grade += 1) {
      const row = { elements, root: 5 - size, root_grade: grade, technique: 'kim_1' };
      const changes = changesOf(row);
      assert.ok(changes.length <= 25 && fortuneChanges(row).length > 0);
      for (const change of changes) {
        const next = applyChange(row, change);
        assert.equal(elementsOf(next.elements).length, 5 - next.root);
        assert.ok(next.root >= 0 && next.root < ROOTS.length && ROOT_GRADES[next.root_grade]);
        assert.ok(costOf(row, change.split(':')[0]) > 0);
      }
      if (elements & 1) assert.ok(fortuneChanges(row).every(([change]) => applyChange(row, change).elements & 1));
    }
  }
  assert.equal(applyChange({ elements: 1, root: 4, root_grade: 0 }, 'tru:kim'), null);
  assert.equal(applyChange({ elements: 1, root: 4, root_grade: 1 }, 'nang:0'), null);
});

test('phương thuốc linh căn: phải học, đủ dị vật, hỏi lại trước khi luyện', async () => {
  const { store, run, press, dice } = make();
  const before = store.getCultivator(G, U);
  assert.match(await press(U, 'hoso:linhcan'), /Tứ linh căn sơ cấp.*Chưa học/);
  assert.equal(store.refineRoot(G, U, 'nang:0').status, 'recipe');
  dice.value = 0; // học lần lượt theo thứ tự
  give(store, U, 'dan_phuong', 4);
  assert.deepEqual(store.roots(G, U).recipes.sort(), ['bo', 'hoan', 'nang', 'tru']);
  give(store, U, 'dan_phuong');
  assert.equal(store.roots(G, U).items.thien_linh_qua, 1);
  dice.value = 0.5;
  assert.equal(store.refineRoot(G, U, 'nang:0').status, 'poor');
  give(store, U, 'thien_linh_qua', config.root.gradeCosts[0] - 1);
  give(store, U, 'yeu_dan', 2);
  assert.match(await press(U, 'hoso:linhcan'), /Nâng lên Trung cấp/);
  assert.match(await press(U, 'linhcan:pick', ['nang:0']), /linhcan:do:nang:0/);
  assert.equal(store.getCultivator(G, U).root_grade, 0);
  assert.match(await press(U, 'linhcan:do:nang:0'), /Tứ linh căn trung cấp/);
  assert.match(await press(U, 'linhcan:do:nang:0'), /đã thay đổi/);
  assert.deepEqual([store.roots(G, U).items.thien_linh_qua, store.roots(G, U).items.yeu_dan], [0, 1]);

  const [lost] = elementsOf(before.elements);
  give(store, U, 'hoa_linh_hoa', config.root.removeCosts[1]);
  assert.match(await press(U, `linhcan:do:tru:${lost}`), /Tam linh căn trung cấp/);
  assert.ok(!elementsOf(store.getCultivator(G, U).elements).includes(lost));
  assert.equal(store.refineRoot(G, U, 'constructor').status, 'none');
});

test('chỉ số: cộng đến khi hết điểm và làm tăng linh khí', async () => {
  const { store, fill, quest, supply, go, press } = make();
  assert.equal(store.raiseStat(G, U, 'can_cot'), false);
  supply();
  fill();
  quest();
  go();
  const before = store.idle(G, U, 1, NOW).amount;
  await press(U, 'stat:can_cot');
  assert.ok(store.idle(G, U, 1, NOW).amount > before);
  assert.equal(store.raiseStat(G, U, 'potential'), false); // chỉ nhận tên chỉ số
  await press(U, 'stat:can_cot');
  await press(U, 'stat:khi_van');
  assert.match(await press(U, 'stat:khi_van'), /đã hết điểm tiềm năng/);
});

test('linh căn, công pháp: hợp hệ mạnh hơn, không hợp được một nửa, thuần thục tăng tác dụng', async () => {
  const [kim, all, moc] = [1, 31, 2];
  assert.equal(bonusOf('kim_1', all, 0).attack, 8);
  assert.equal(bonusOf('kim_1', moc, 0).attack, 4);
  assert.ok(bonusOf('kim_1', kim, 0).attack > 8);
  assert.ok(bonusOf('kim_1', all, expOf(5)).attack > 8);
  assert.deepEqual([levelOf(0), levelOf(expOf(5)), levelOf(1e9)], [1, 5, 10]);

  const { store, press, run } = make();
  assert.match(await run(U, 'congphap'), /Dẫn Khí Quyết/);
  assert.match(await press(U, 'congphap:buy', ['thuy_1']), /Không đủ linh thạch/);
  store.adjust(G, U, 5000);
  assert.match(await press(U, 'congphap:buy', ['hong_mong']), /không bán/);
  assert.match(await press(U, 'congphap:equip', ['thuy_1']), /chưa học/);
  assert.match(await press(U, 'congphap:buy', ['thuy_1']), /Đã học/);
  assert.equal(store.buyTechnique(G, U, 'thuy_1'), 'known');
  const before = store.idle(G, U, 1, NOW).amount;
  assert.match(await press(U, 'congphap:equip', ['thuy_1']), /Đang chủ tu/);
  assert.match(await press(U, 'congphap:equip', ['dan_khi']), /Kinh mạch chưa ổn định/);
  assert.ok(store.idle(G, U, 1, NOW).amount > before);
  assert.equal(store.getCultivator(G, U).technique_exp, config.technique.voiceExp);
  assert.equal(store.equip(G, U, 'constructor', Date.now()).status, 'none');
  assert.equal(store.equip(G, U, 'dan_khi', Date.now() + config.technique.switchMs).status, 'ok');
  assert.equal(store.equip(G, U, 'thuy_1', Date.now() + 2 * config.technique.switchMs).status, 'ok');
  assert.match(await run(U, 'hoso'), /Thể chất.*Nhược Thủy Quyết/);
});

test('thể chất: ai cũng bắt đầu Phàm Thể, cộng hưởng theo linh căn và công pháp', () => {
  const { store } = make();
  for (const user of ['a', 'b', 'c']) assert.equal(store.getCultivator(G, user).physique, 'pham');
  const attack = (elements, technique, physique = 'kim_thanh') =>
    physiqueBonus({ elements, technique, physique }).attack.toFixed(1);
  assert.deepEqual([attack(2, 'dan_khi'), attack(1, 'dan_khi'), attack(1, 'kim_1')], ['5.6', '8.0', '10.4']);
  assert.equal(attack(2, 'dan_khi', 'hon_don'), attack(1, 'kim_1', 'hon_don'));
});

test('mọi công pháp kèm kỹ năng dùng được, cấp kỹ năng không vượt nửa cấp công pháp', () => {
  for (const [key, { skill }] of Object.entries(TECHNIQUES)) assert.ok(SKILLS[skill] && fitsTechnique(skill, key), key);
  assert.equal(skillLevel(1e9, 0), 1);
  assert.equal(skillLevel(1e9, expOf(5)), 3);
  assert.equal(skillLevel(1e9, 1e9), config.skill.maxLevel);
  assert.equal(skillLevel(skillExpOf(2) - 1, 1e9), 1);
});

test('kỹ năng: đúng hệ mới lắp được, đổi công pháp thì đổi bộ, ô mở theo cấp', async () => {
  const { store, run, press } = make();
  store.adjust(G, U, 20_000);
  assert.match(await run(U, 'kynang'), /Linh Khí Chưởng/);
  assert.equal(store.buyTechnique(G, U, 'kim_1'), 'ok');
  assert.equal(store.equipSkill(G, U, 1, 'kim_1'), 'element');
  assert.match(await press(U, 'kynang:slot:1', ['kim_1']), /khác hệ/);
  assert.equal(store.equip(G, U, 'kim_1', NOW).status, 'ok');
  assert.deepEqual(store.getCultivator(G, U).skills.map(({ key }) => key), ['kim_1']);
  assert.equal(store.equipSkill(G, U, 2, 'vo_1'), 'slot');
  assert.equal(store.equipSkill(G, U, 1, 'hoa_1'), 'none');
  assert.equal(store.buySkill(G, U, 'kim_3'), 'none');
  assert.match(await press(U, 'kynang:buy', ['kim_tam']), /Đã học/);
  assert.equal(store.buySkill(G, U, 'kim_tam'), 'known');
  assert.deepEqual(store.getCultivator(G, U).passives, ['kim_tam']);
  assert.equal(store.equipSkill(G, U, 1, 'kim_tam'), 'none');

  // Đủ cấp 4 thì mở ô thứ hai, lắp lại kỹ năng đang có thì hoán đổi.
  while (levelOf(store.getCultivator(G, U).technique_exp) < 4) store.idle(G, U, 1, NOW);
  assert.equal(store.equipSkill(G, U, 2, 'vo_1'), 'ok');
  assert.equal(store.equipSkill(G, U, 2, 'kim_1'), 'ok');
  assert.deepEqual(store.skills(G, U).slots, ['vo_1', 'kim_1']);
  assert.ok(store.skills(G, U).known.find(({ key }) => key === 'kim_1').exp > 0);

  // Về công pháp vô hệ: chỉ còn kỹ năng vô hệ, quay lại Kim thì bộ cũ vẫn còn.
  const later = NOW + config.technique.switchMs;
  assert.equal(store.equip(G, U, 'dan_khi', later).status, 'ok');
  assert.deepEqual(store.getCultivator(G, U).skills.map(({ key }) => key), ['vo_1']);
  assert.deepEqual(store.getCultivator(G, U).passives, []);
  assert.equal(store.equip(G, U, 'kim_1', later + config.technique.switchMs).status, 'ok');
  assert.deepEqual(store.getCultivator(G, U).skills.map(({ key }) => key), ['vo_1', 'kim_1']);
});

test('Ngọc Giản dạy kỹ năng phụ hoặc tuyệt kỹ, học trùng thành thuần thục', () => {
  const { store } = make();
  const drop = () => {
    const event = store.addEvent(G, 'c', { item: 'ngoc_gian' }, NOW);
    store.joinEvent(event.id, G, U, NOW);
    return store.settleEvents(event.expiresAt)[0].shares[0].items[0];
  };
  const first = drop();
  assert.equal(first.used, true);
  assert.ok(['sub', 'ultimate'].includes(SKILLS[first.skill.skill].type));
  assert.deepEqual(drop().skill, { skill: first.skill.skill, known: true });
  assert.equal(store.skills(G, U).known.find(({ key }) => key === first.skill.skill).exp, config.skill.bookExp);
});

test('học công pháp mới cùng hệ được kế thừa một nửa thuần thục', () => {
  const { store } = make();
  store.adjust(G, U, 5000);
  for (let i = 0; i < 100; i += 1) store.idle(G, U, 1, NOW);
  const { exp } = store.techniques(G, U).known[0];
  assert.ok(exp > 0);
  store.buyTechnique(G, U, 'tu_linh_quyet');
  store.buyTechnique(G, U, 'moc_1');
  const known = Object.fromEntries(store.techniques(G, U).known.map((one) => [one.key, one.exp]));
  assert.equal(known.tu_linh_quyet, Math.floor(exp / 2));
  assert.equal(known.moc_1, 0);
});

test('cơ duyên thể chất: chỉ chủ nhân chọn, đúng một lần, hết hạn thì thôi, giữ tối đa 3', async () => {
  const bot = make();
  const { store, press, run } = bot;
  const { offer } = offerFor(bot, 'a', Date.now());
  assert.equal(offer.kind, 'physique');
  assert.ok(PHYSIQUES[offer.value]);
  assert.match(await press('a', 'hoso:thechat'), new RegExp(`offer:yes:${offer.id}`));
  assert.match(await press('b', `offer:yes:${offer.id}`), /không dành cho bạn/);
  assert.equal(store.getCultivator(G, 'b').physique, 'pham');
  assert.match(await press('a', `offer:yes:${offer.id}`), /dung hợp thành công/);
  assert.equal(store.getCultivator(G, 'a').physique, offer.value);
  assert.match(await press('a', `offer:no:${offer.id}`), /đã được chọn/);
  assert.match(await run('a', 'hoso'), new RegExp(PHYSIQUES[offer.value].name));

  const { offer: refused, at } = offerFor(bot, 'c', NOW);
  assert.equal(store.answerOffer(refused.id, G, 'c', true, at + config.fortune.openMs).status, 'none');
  assert.equal(store.answerOffer(refused.id, G, 'c', false, at).status, 'ok');
  assert.equal(store.getCultivator(G, 'c').physique, 'pham');
  for (let i = 0; i < 5; i += 1) offerFor(bot, 'c', NOW + i * MINUTE);
  assert.equal(store.offers(G, 'c', NOW + 10 * MINUTE).length, config.fortune.maxOffers);
});

test('cơ duyên linh căn: chọn rồi mới đổi, luyện phương thuốc thì đề nghị cũ tan biến', () => {
  const bot = make();
  const { store, dice } = bot;
  const share = config.fortune.physiqueShare;
  config.fortune.physiqueShare = 0;
  try {
    const { offer } = offerFor(bot, U, NOW);
    assert.equal(offer.kind, 'root');
    assert.equal(store.getCultivator(G, U).root_grade, 0);
    const { row } = store.answerOffer(offer.id, G, U, true, NOW);
    assert.equal(row.root_grade, 1); // xúc xắc 0 ra thay đổi đầu tiên là nâng cấp
    offerFor(bot, U, NOW);
    assert.equal(store.offers(G, U, NOW).length, 1);
    dice.value = 0;
    give(store, U, 'dan_phuong', 4);
    give(store, U, 'thien_linh_qua', config.root.gradeCosts[1]);
    give(store, U, 'yeu_dan');
    dice.value = 0.5;
    assert.equal(store.refineRoot(G, U, 'nang:1').status, 'ok');
    assert.deepEqual(store.offers(G, U, NOW), []);
  } finally {
    config.fortune.physiqueShare = share;
  }
});

test('bảo hiểm: 30 cơ duyên không trúng thì lần sau chắc chắn trúng', () => {
  const { store, dice } = make();
  let finds = 0;
  let hit = 0;
  const { find } = config.fortune;
  config.fortune.find = -1; // chỉ còn bảo hiểm mới trúng được
  try {
    for (let i = 0; i < 40 && !hit; i += 1) {
      dice.value = 0; // luôn gặp cơ duyên
      const result = store.chat(G, U, NOW + i * DAY);
      if (!result?.find) continue;
      finds += 1;
      if (result.find.offer) hit = finds;
    }
  } finally {
    config.fortune.find = find;
  }
  assert.equal(hit, config.fortune.pity + 1);
  assert.equal(store.getCultivator(G, U).pity, 0);
});

test('Hoán Cốt Đan: Phàm Thể không dùng được, thể chất khác đổi trong cùng phẩm', async () => {
  const bot = make();
  const { store, press } = bot;
  store.adjust(G, 'a', 50_000);
  store.buy(G, 'a', 'hoan_cot', 2);
  assert.match(await press('a', 'bag:use', ['hoan_cot']), /không có thể chất khác/);
  const { offer, at } = offerFor(bot, 'a', NOW);
  store.answerOffer(offer.id, G, 'a', true, at);
  const { row } = store.useItem(G, 'a', 'hoan_cot', NOW);
  assert.notEqual(row.physique, offer.value);
  assert.equal(PHYSIQUES[row.physique].grade, PHYSIQUES[offer.value].grade);
});

test('bình cảnh: chuyển sang tu công pháp, tốn tinh lực, chừa lại một phần rồi tích trữ linh khí như thường', () => {
  const { store, db, fill } = make();
  const { will: cost, exp, reserve, qi } = config.technique.focus;
  const normal = store.idle(G, U, 1, NOW).amount;
  assert.equal(willOf(store.getCultivator(G, U), NOW).used, 0); // chưa viên mãn thì không tốn
  fill();
  const at = NOW + 10 * DAY;
  const before = store.getCultivator(G, U);
  const result = store.idle(G, U, 1, at);
  assert.deepEqual(result.comprehended, { technique: 'dan_khi', exp: exp * config.technique.voiceExp, ...(result.comprehended.level && { level: result.comprehended.level }) });
  assert.ok(Math.abs(result.amount - normal * qi) <= normal * 0.2); // vẫn tích trữ một phần cho Địa đạo, Thiên đạo
  assert.equal(store.getCultivator(G, U).technique_exp - before.technique_exp, (1 + exp) * config.technique.voiceExp);
  assert.equal(willOf(store.getCultivator(G, U), at).used, cost);

  // Đủ linh khí cho Thiên đạo rồi thì ngừng tích trữ.
  db.prepare('UPDATE cultivators SET qi = ?').run(realmCost(0) * 3);
  assert.equal(store.idle(G, U, 1, at).amount, 0);

  while (store.idle(G, U, 1, at).comprehended);
  assert.equal(willOf(store.getCultivator(G, U), at).now, reserve);
  assert.ok(store.idle(G, U, 1, at).amount > 0);

  // Công pháp chủ tu đại thành thì tu công pháp khác, đại thành hết thì thôi.
  store.adjust(G, U, 5000);
  store.buyTechnique(G, U, 'kim_1', at + DAY);
  db.prepare("UPDATE techniques SET exp = ? WHERE technique = 'dan_khi'").run(expOf(config.technique.maxLevel));
  assert.equal(store.idle(G, U, 1, at + 2 * DAY).comprehended.technique, 'kim_1');
  db.prepare('UPDATE techniques SET exp = ?').run(expOf(config.technique.maxLevel));
  assert.equal(store.idle(G, U, 1, at + 2 * DAY).comprehended, null);
});

test('học công pháp tốn tinh lực, thiếu thì không mua được', () => {
  const { store, db } = make();
  store.adjust(G, U, 5000);
  assert.equal(store.buyTechnique(G, U, 'kim_1', NOW), 'ok');
  const { learnWill } = config.technique;
  assert.equal(willOf(store.getCultivator(G, U), NOW).used, learnWill);
  const { max } = willOf(store.getCultivator(G, U), NOW);
  db.prepare('UPDATE cultivators SET will_used = ?').run(max - learnWill + 1);
  const { points } = store.getMember(G, U);
  assert.equal(store.buyTechnique(G, U, 'moc_1', NOW), 'will');
  assert.equal(store.getMember(G, U).points, points);
});

test('tinh lực tối đa tăng theo tầng và cảnh giới, đột phá không làm giảm', () => {
  const { will, willRealm, willTier } = config.journey;
  const max = (realm, tier) => willOf({ realm, best_tier: tier, will_used: 0, will_at: 0 }, NOW).max;
  assert.equal(max(0, 1), will);
  assert.equal(max(0, 2), will + willTier);
  assert.equal(max(1, 1), will + willRealm);
  assert.ok(max(1, 1) > max(0, 12));
});
