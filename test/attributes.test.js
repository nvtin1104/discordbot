import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { brewChance } from '../src/rules/alchemy.js';
import { ATTRIBUTE_THRESHOLDS, ATTRIBUTE_TRACKS, attributeBonus, attributeInfo, extraLootChance, maxAttributeBonus, reducedWillLoss } from '../src/rules/attributes.js';
import { fight, fighter } from '../src/rules/combat.js';
import { forgeChance, planOf } from '../src/rules/forge.js';
import { craftMs } from '../src/rules/furnace.js';
import { learnBonus } from '../src/rules/insight.js';
import { journeyCost, willOf } from '../src/rules/journey.js';
import { breakthroughLoss, speed, STATS } from '../src/rules/realms.js';
import { luckRate } from '../src/rules/renown.js';
import { G, U, NOW, make, put, stock } from './helpers.js';

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);

test('chỉ số phụ có cấp riêng, không tiêu điểm và tự mở đủ tám nội tại đúng mốc', () => {
  assert.deepEqual(Object.keys(ATTRIBUTE_TRACKS), Object.keys(STATS));
  for (const [key, track] of Object.entries(ATTRIBUTE_TRACKS)) {
    assert.equal(track.names.length, ATTRIBUTE_THRESHOLDS.length);
    assert.equal(track.passives.length, 2);
    for (const [rank, points] of ATTRIBUTE_THRESHOLDS.entries()) {
      const info = attributeInfo({ [key]: points }, key);
      assert.equal(info.level, rank + 1);
      assert.equal(info.points, points);
      assert.equal(info.next, ATTRIBUTE_THRESHOLDS[rank + 1] ?? null);
      if (rank) assert.equal(attributeInfo({ [key]: points - 1 }, key).level, rank);
      for (const passive of info.passives) {
        assert.equal(passive.unlocked, points >= passive.need);
        for (const effect of passive.effects) assert.equal(info.effects[effect] > 0, passive.unlocked);
      }
      for (const [effect, values] of Object.entries(track.effects)) {
        assert.equal(values.length, ATTRIBUTE_THRESHOLDS.length);
        assert.equal(attributeBonus({ [key]: points }, effect), values[rank]);
        assert.equal(maxAttributeBonus(effect), values.at(-1));
        assert.ok(values[rank] >= (values[rank - 1] ?? 0));
      }
    }
    assert.equal(attributeInfo({ [key]: 10000 }, key).level, 7);
  }
});

test('buff tốc độ, thuần thục, tinh lực, cơ duyên, HP và khiên thật sự được tính', () => {
  const { store } = make();
  const row = store.getCultivator(G, U);
  const strong = { ...row, ngo_tinh: 100, can_cot: 100, khi_van: 100, the_phach: 100, will_at: NOW, will_used: 10 };
  close(speed(strong, NOW, 'chat') / speed(row, NOW, 'chat'), (1 + 100 * config.stats.speed) * 1.15 * 1.03);
  close(speed(strong, NOW, 'voice') / speed(row, NOW, 'voice'), (1 + 100 * config.stats.speed) * 1.16 * 1.03);
  close(learnBonus(strong), 100 * config.stats.learn + 0.15);
  close(luckRate(strong) / luckRate(row), 1.2);
  close(extraLootChance(strong, 0.5), 0.58);
  assert.equal(journeyCost(strong), Math.round(config.journey.cost * 0.9));
  assert.equal(willOf(strong, NOW).max, willOf(row, NOW).max + 25);
  assert.equal(willOf(strong, NOW + config.journey.regenMs * 5).used, 4);
  assert.ok(breakthroughLoss(strong) < breakthroughLoss({ ...strong, the_phach: 9 }));
  assert.equal(reducedWillLoss(strong, 20), 16);
  const defended = fighter(strong, NOW);
  assert.equal(defended.powers.ward, 0.07);
  assert.ok(defended.hp > fighter(row, NOW).hp);
  const enemy = { hp: 100000, attack: 500, defense: 0, crit: 0, haste: 10000 };
  const bare = { ...defended, dodge: 0, powers: { ...defended.powers, ward: 0 } };
  const warded = { ...bare, powers: defended.powers };
  const before = fight(bare, enemy, () => 0.5).log[0];
  const after = fight(warded, enemy, () => 0.5).log[0];
  assert.equal(before.side, 1);
  assert.equal(after.side, 1);
  assert.ok(after.left[0] > before.left[0]);
});

test('tự luyện đan: roll ngoài xác suất gốc thành công nhờ nội tại, không bỏ qua chế độ tắt', () => {
  const { store, db, dice } = make();
  store.getCultivator(G, U);
  put(db, { linh_thao: 30 });
  store.setAutoBrew(G, U, true);
  const roll = config.alchemy.autoChance.chat * 1.1;
  dice.value = roll;
  assert.equal(store.autoBrew(G, U, 'chat', NOW, 'c'), null);
  db.prepare('UPDATE cultivators SET ngo_tinh = 100').run();
  store.setAutoBrew(G, U, false);
  assert.equal(store.autoBrew(G, U, 'chat', NOW, 'c'), null);
  store.setAutoBrew(G, U, true);
  const craft = store.autoBrew(G, U, 'chat', NOW, 'c');
  assert.ok(craft);
  const base = brewChance(craft.recipe, 1, 1);
  const boosted = brewChance(craft.recipe, 1, 1, 0.05);
  assert.ok(boosted > base);
  dice.next = [(boosted + base) / 2, 0.5];
  assert.equal(store.finishCrafts(craft.endsAt)[0].result.failed, 0);
});

test('nội tại Ngộ tính giảm thời gian và tăng thành công luyện khí', () => {
  const { store, db, dice } = make();
  store.getCultivator(G, U);
  db.prepare('UPDATE cultivators SET ngo_tinh = 100').run();
  const target = 'kiem_kim_0';
  const plan = planOf(target);
  stock(db, target);
  const craft = store.forge(G, U, target, NOW, 'c');
  assert.equal(craft.status, 'ok');
  assert.equal(craft.endsAt - NOW, craftMs(config.forge, plan.minutes, 1, 0, 1, 0.08));
  const base = forgeChance(plan, 1, 1);
  const boosted = forgeChance(plan, 1, 1, undefined, 0.05);
  dice.next = [(boosted + base) / 2, 0.5];
  assert.ok(store.finishCrafts(craft.endsAt)[0].result.piece);
});

test('lịch luyện tự động mở rộng xác suất, dùng ít tinh lực hơn sau mốc Căn cốt', () => {
  const { store, db, dice } = make();
  store.getCultivator(G, U);
  const roll = config.journey.chance.chat * 1.1;
  dice.value = roll;
  assert.equal(store.wander(G, U, 'chat', NOW), null);
  db.prepare('UPDATE cultivators SET can_cot = 100').run();
  const outcomes = config.journey.outcomes;
  try {
    config.journey.outcomes = { calm: 1, merchant: 0 };
    const trip = store.wander(G, U, 'chat', NOW);
    assert.equal(trip.event, 'calm');
    assert.equal(trip.will.used, journeyCost(store.getCultivator(G, U)));
    assert.ok(trip.will.used < config.journey.cost);
  } finally { config.journey.outcomes = outcomes; }
});

test('hồ sơ có trang nội tại xem riêng, cập nhật tức thì sau khi tăng chỉ số', async () => {
  const { store, db, run, press } = make();
  store.getCultivator(G, U);
  db.prepare('UPDATE cultivators SET can_cot = 99, potential = 1').run();
  assert.match(await run(U, 'hoso'), /hoso:phuchiso/);
  assert.match(await press(U, 'hoso:phuchiso'), /Căn cốt · Cấp 4\/7/);
  assert.equal(store.raiseStat(G, U, 'can_cot'), true);
  const page = await press(U, 'hoso:phuchiso');
  assert.match(page, /Căn cốt · Cấp 5\/7/);
  assert.match(page, /✅ \*\*Địa Mạch Thần Hành\*\*/);
  assert.match(page, /"flags":64/);
  assert.equal(store.getCultivator(G, U).can_cot, 100);
});
