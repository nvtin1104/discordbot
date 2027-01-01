import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { fighter } from '../src/rules/combat.js';
import { INSIGHT_PILLS, enlightened } from '../src/rules/insight.js';
import { ITEMS } from '../src/rules/items.js';
import { rankWeights } from '../src/rules/powers.js';
import {
  PATHS,
  REALMS,
  breakthroughChance,
  costRate,
  progressOf,
  quest as questOf,
  realmCost,
  realmName,
  speed,
  tierCost,
  tierFromQi,
} from '../src/rules/realms.js';
import { MIND, RENOWN } from '../src/rules/renown.js';
import { DAY, G, NOW, U, give, make, withPeople } from './helpers.js';

test('tầng và viên mãn', () => {
  assert.deepEqual(tierFromQi(0, 0), { tier: 1, stage: 0, current: 0, needed: config.realm.baseQi, full: false, extra: 0 });
  assert.equal(tierFromQi(0, config.realm.baseQi).tier, 2);
  assert.equal(tierFromQi(0, realmCost(0) - 1).full, false);
  const quarter = config.realm.baseQi / 4;
  assert.deepEqual([quarter - 1, quarter, 2 * quarter, 3 * quarter].map((qi) => tierFromQi(0, qi).stage), [0, 1, 2, 3]);
  assert.equal(realmName(1, tierFromQi(1, tierCost(1, 1) * 1.6)), 'Trúc Cơ tầng 2 hậu kỳ');
  assert.equal(realmName(1, tierFromQi(1, realmCost(1))), 'Trúc Cơ đại viên mãn');
  assert.equal(tierFromQi(1, tierCost(1, 1), 1.3).tier, 1); // căn cơ cao thì mỗi tầng tốn hơn
  const over = tierFromQi(0, realmCost(0) + 7);
  assert.deepEqual([over.tier, over.full, over.extra], [12, true, 7]);
});

test('vượt nhiều tầng được thưởng đủ, máy chủ khác không ảnh hưởng', () => {
  const { store } = make();
  store.adjust(G, U, 1200);
  store.buy(G, U, 'boi_nguyen', 1);
  const { grant } = store.useItem(G, U, 'boi_nguyen', NOW);
  assert.equal(grant.after.tier, 2); // 100.000: vừa qua tầng 1
  store.adjust(G, U, 1200);
  store.buy(G, U, 'boi_nguyen', 1);
  const { grant: second } = store.useItem(G, U, 'boi_nguyen', NOW);
  assert.deepEqual([second.before.tier, second.after.tier, second.reward], [2, 2, 0]);
  assert.equal(store.getMember(G, U).points, config.realm.tierPoints);
  assert.equal(store.getCultivator('khac', U).qi, 0);
});

test('linh khí tin nhắn chờ đủ 60 giây', () => {
  const { store } = make();
  assert.ok(store.chat(G, U, NOW));
  assert.equal(store.chat(G, U, NOW + 59_999), null);
  assert.ok(store.chat(G, U, NOW + 60_000));
});

test('tích trữ khi viên mãn, đột phá xong phần dư đẩy lên nhiều tầng', () => {
  const { store, fill, quest, supply, go } = make();
  supply();
  fill(U, tierCost(1, 1) + tierCost(1, 2));
  quest();
  const { qi } = store.getCultivator(G, U);
  const { points } = store.getMember(G, U);
  const result = go();
  assert.equal(result.status, 'success');
  const after = store.getCultivator(G, U);
  assert.deepEqual([after.realm, after.qi, after.potential], [1, qi - realmCost(0), PATHS.truc_co.nhan.potential]);
  assert.ok(result.progress.tier >= 3);
  assert.equal(result.reward, 500 + (result.progress.tier - 1) * 2 * config.realm.tierPoints);
  assert.equal(store.getMember(G, U).points, points + result.reward);
  assert.equal(store.bag(G, U).some(({ item }) => item === 'truc_co'), false);
  for (const key of ['messages', 'minutes', 'talk', 'live']) assert.equal(after[`quest_${key}`], 0);
});

test('thiếu từng yêu cầu thì không đột phá được', () => {
  const { store, fill, quest, supply, needs, go } = make();
  quest(U, 120, NOW - DAY); // nhắn trước khi viên mãn thì không tính
  assert.equal(store.getCultivator(G, U).quest_messages, 0);
  fill();
  assert.equal(needs().progress.full, true);
  quest();
  assert.deepEqual([needs().activities, needs().paths.nhan.ready, go().status], [1, false, 'blocked']);
  supply();
  assert.equal(needs().paths.nhan.ready, true);
  assert.equal(needs(NOW, NOW - 0.5 * DAY).paths.nhan.ready, false); // mới vào máy chủ
  assert.equal(needs(NOW, null).paths.nhan.ready, false);
  assert.equal(go('constructor').status, 'blocked');
  assert.equal(go('').status, 'blocked');
  assert.equal(go().status, 'success');
});

test('linh khí nhắn tin và voice tăng theo cảnh giới', () => {
  const { store, dice, ascend } = make();
  dice.value = 0.5;
  store.idle(G, 'cao', 1, NOW);
  ascend('cao', 4);
  const person = store.getCultivator(G, 'cao');
  const rate = config.activity.realmQi ** 4;
  assert.equal(store.idle(G, 'cao', 1, NOW).amount, Math.round(config.voice.qiPerMinute * speed(person, NOW, 'voice') * rate));
  const base = store.chat(G, 'cao', NOW).amount / speed(person, NOW, 'chat') / rate;
  assert.ok(base > config.message.minQi - 1 && base < config.message.maxQi + 1);
});

test('treo voice một mình hoặc tắt tiếng được linh khí cả ngày', () => {
  const { store, dice } = make();
  dice.value = 0.99;
  for (let i = 0; i < 1440; i += 1) assert.ok(store.idle(G, U, config.voice.idleRate, NOW).amount > 0);
});

test('đột phá không cần tỉ thí, thành công được danh vọng, thất bại được tâm tính', () => {
  const { store, fill, quest, supply, needs, go, dice } = make();
  supply();
  fill();
  quest();
  assert.ok(!('pk' in needs().need));
  dice.next = [0.999];
  const failed = go();
  assert.deepEqual([failed.status, failed.mind], ['fail', config.mind.breakthrough]);
  assert.ok(store.getCultivator(G, U).tam_tinh >= config.mind.breakthrough);

  const other = make();
  other.supply();
  other.fill();
  other.quest();
  const before = other.store.getCultivator(G, U).danh_vong;
  assert.equal(other.go().status, 'success');
  assert.equal(other.store.getCultivator(G, U).danh_vong - before, config.renown.breakthrough);
});

test('danh vọng giảm giá mọi nơi mua hàng', async () => {
  const { store, db, run } = make();
  store.getCultivator(G, U);
  const { points: fame, discount } = RENOWN.levels.at(-1);
  db.prepare('UPDATE cultivators SET danh_vong = ? WHERE user_id = ?').run(fame, U);
  const cheap = (price) => Math.ceil(price * (1 - discount / 100));
  const spent = (act) => {
    store.adjust(G, U, 10_000);
    const { points } = store.getMember(G, U);
    act();
    return points - store.getMember(G, U).points;
  };
  assert.equal(spent(() => assert.equal(store.buy(G, U, 'truc_co', 2), 'ok')), cheap(ITEMS.truc_co.price) * 2);
  assert.equal(spent(() => assert.equal(store.buyGear(G, U, 'giay').status, 'ok')), cheap(config.gear.price));
  assert.equal(spent(() => assert.equal(store.buyTechnique(G, U, 'kim_1', NOW), 'ok')), cheap(config.technique.price));
  assert.match(await run(U, 'cuahang'), new RegExp(`đã giảm \\*\\*${discount}%`));
  assert.match(await run(U, 'hoso'), /Vạn Cổ Lưu Danh.*Phàm Tâm/);
});

test('tâm tính tăng tỉ lệ đột phá và tốc độ tu luyện, ngộ tính tăng thuần thục', () => {
  const { store } = make();
  const row = store.getCultivator(G, U);
  const { points, speed: bonus, chance } = MIND.levels.at(-1);
  assert.ok(Math.abs(speed({ ...row, tam_tinh: points }, NOW) / speed(row, NOW) - (1 + bonus / 100)) < 1e-9);
  assert.ok(Math.abs(breakthroughChance({ ...row, tam_tinh: points }, 'nhan') - breakthroughChance(row, 'nhan') - chance / 100) < 1e-9);
  assert.equal(enlightened({ tam_tinh: points, ngo_tinh: 0 }, 7, () => assert.fail('không cần xúc xắc')), 7);
  assert.equal(enlightened({ ngo_tinh: 10 }, 100, () => 0.99), 100 + 1000 * config.stats.learn + 3); // +3% cấp Khai Khiếu
  assert.deepEqual([0, 0.99].map((dice) => enlightened({ ngo_tinh: 10 }, 1, () => dice)), [2, 1]);
});

test('đan ngộ tính: gặp loại vừa cảnh giới, có giới hạn cả đời, không cộng được bằng tiềm năng', async () => {
  const { store, db, dice, press, run, ascend } = make();
  const row = () => store.getCultivator(G, U);
  const total = (table) => Object.values(table).reduce((sum, weight) => sum + weight, 0);
  /** Xúc xắc để trúng mục ngộ tính, là mục cuối bảng. */
  const last = (table) => 1 - table.insight / total(table) / 2;
  row();
  store.adjust(G, U, 0);
  db.prepare('UPDATE cultivators SET potential = 5').run();
  assert.equal(store.raiseStat(G, U, 'ngo_tinh'), false);
  assert.doesNotMatch(await run(U, 'hoso'), /stat:ngo_tinh/);

  const trip = (at) => {
    dice.next = [last(config.journey.outcomes)];
    return store.roam(G, U, at);
  };
  const [low, mid] = INSIGHT_PILLS;
  const { limit, insight } = ITEMS[low].use;
  for (let i = 0; i < limit; i += 1) {
    const { event, loot } = trip(NOW + i * DAY);
    assert.deepEqual([event, loot[0].item, loot[0].left], ['insight', low, false]);
  }
  assert.equal(trip(NOW + 10 * DAY).event, 'calm'); // trong túi đã đủ dùng cả đời
  for (let i = 1; i <= limit; i += 1) assert.match(await press(U, 'bag:use', [low]), new RegExp(`ngộ tính lên \\*\\*${i * insight}\\*\\*`));
  give(store, U, low, 1);
  assert.equal(store.useItem(G, U, low, NOW).status, 'full');
  give(store, U, mid, 1);
  assert.match(await press(U, 'bag:use', [mid]), /cần cảnh giới \*\*Kim Đan/);
  assert.equal(row().ngo_tinh, limit * insight);
  ascend(U, ITEMS[mid].use.realm);
  assert.equal(store.useItem(G, U, mid, NOW).status, 'ok');
  assert.equal(row().ngo_tinh, limit * insight + ITEMS[mid].use.insight);
  assert.equal(trip(NOW + 20 * DAY).loot[0].item, mid);
  // Cơ duyên riêng cũng ra được.
  dice.next = [0.5, 0.5, 0, last(config.find.outcomes)]; // linh khí, phần lẻ thuần thục, gặp cơ duyên, loại cơ duyên
  assert.equal(store.chat(G, U, NOW + 30 * DAY).find.items[0].item, mid);
});

test('mỗi loại hoạt động đều dùng được, tính riêng nói chuyện và live', () => {
  const b = config.breakthrough;
  for (const [flags, count, key] of [[{}, b.minutes, 'minutes'], [{ talk: true }, b.talk, 'talk'], [{ live: true }, b.live, 'live']]) {
    const { store, fill, needs } = make();
    fill();
    const before = needs().has[key];
    for (let i = before; i < count - 1; i += 1) store.idle(G, U, 0.5, NOW, flags);
    assert.equal(needs().activities, 0, key);
    store.idle(G, U, 0.5, NOW, flags);
    assert.equal(needs().activities, 1, key);
  }
});

test('Địa đạo và Thiên đạo cần nhiều hơn, cộng chỉ số vĩnh viễn nhiều hơn', () => {
  const { gather, store, fill, quest, supply, needs, go, dice } = make();
  supply();
  fill();
  quest();
  assert.deepEqual(Object.values(needs().paths).map(({ ready }) => ready), [true, false, false]);
  fill(U, Math.round(realmCost(0) * 0.5) + 1);
  assert.equal(needs().paths.dia.ready, false); // đủ linh khí nhưng thiếu thiên tài địa bảo
  gather(PATHS.truc_co.dia.items);
  assert.deepEqual(Object.values(needs().paths).map(({ ready }) => ready), [true, true, false]);
  assert.equal(needs().activities, 1);
  fill(U, Math.round(realmCost(0) * 1.2) + 1); // treo voice để đủ linh khí nên xong thêm một hoạt động
  assert.equal(needs().activities, 2);
  assert.equal(needs().paths.thien.ready, false);
  gather({ dia_mach: 1, thien_tinh: 1, ngung_nguyen: 1 });
  const { paths } = needs();
  assert.equal(paths.thien.ready, true);
  assert.ok(paths.nhan.chance > paths.dia.chance && paths.dia.chance > paths.thien.chance);
  const before = store.getCultivator(G, U);
  dice.next = [0];
  assert.equal(go('thien').status, 'success');
  const after = store.getCultivator(G, U);
  assert.equal(after.qi, before.qi - paths.thien.qi);
  assert.equal(store.bag(G, U).some(({ item }) => Object.hasOwn(PATHS.truc_co.thien.items, item)), false);
  assert.deepEqual([after.truc_co, after.dao_speed, after.dao_hp, after.potential], [3, 12, 25, 8]);
  assert.ok(fighter(after).hp > fighter({ ...after, dao_hp: PATHS.truc_co.nhan.hp }).hp);
});

test('thất bại: mất đan và linh khí, giữ Yêu Đan, chờ rồi thử lại với tỉ lệ cao hơn', () => {
  const { store, fill, quest, supply, needs, go, dice } = make();
  supply();
  fill();
  quest();
  store.adjust(G, U, 5000);
  store.buy(G, U, 'truc_co', 1);
  store.buy(G, U, 'ho_mach', 2);
  store.buy(G, U, 'pha_chuong', 1);
  assert.equal(store.useItem(G, U, 'ho_mach', NOW).status, 'ok');
  assert.equal(store.useItem(G, U, 'ho_mach', NOW).status, 'active');
  const start = store.getCultivator(G, U);
  const { cores } = needs().has;
  dice.next = [0.9];
  const failed = go();
  assert.equal(failed.status, 'fail');
  assert.equal(failed.lost, Math.round(realmCost(0) * config.breakthrough.loss * 0.5));
  const row = store.getCultivator(G, U);
  assert.deepEqual([row.realm, row.qi, row.fails, row.guard], [0, start.qi - failed.lost, 1, 0]);
  assert.ok(Math.abs(breakthroughChance(row, 'nhan') - 0.75) < 1e-9);
  assert.deepEqual([needs().has.pill, needs().has.cores], [1, cores]);
  const { points } = store.getMember(G, U);
  fill();
  assert.equal(store.getMember(G, U).points, points); // lên lại tầng cũ không được thưởng nữa
  assert.equal(go('nhan', NOW + 1000).status, 'blocked');
  store.useItem(G, U, 'pha_chuong', NOW);
  dice.next = [0.89]; // 70% + 5% + 15% = 90%
  assert.equal(go('nhan', NOW + config.breakthrough.waitMs).status, 'success');
});

test('đi hết 13 cảnh giới', () => {
  const { store, fill, supply, needs, go, dice } = make();
  for (let realm = 0; realm < REALMS.length - 1; realm += 1) {
    supply();
    fill();
    const need = questOf(realm);
    const flags = { talk: true, live: true };
    for (let i = 0; i < need.minutes; i += 1) store.idle(G, U, 0.5, NOW, flags);
    dice.next = [0];
    assert.equal(go().status, 'success', REALMS[realm].name);
  }
  const last = store.getCultivator(G, U);
  assert.equal(last.realm, REALMS.length - 1);
  assert.deepEqual([last.truc_co, last.kim_dan], [1, 1]);
  assert.equal(new Set(last.powers.map(({ key }) => key)).size, REALMS.length - 1); // mỗi lần một thần thông, không trùng
  assert.equal(needs().max, true);
  assert.equal(go().status, 'blocked');
});

test('Kim Đan 9 phẩm: cần đủ bảo vật, thất bại giữ thiên tài địa bảo, căn cơ cộng dồn về sau', () => {
  const { store, fill, supply, gather, needs, go, dice } = make();
  const active = () => {
    for (let i = 0; i < questOf(1).minutes; i += 1) store.idle(G, U, 0.5, NOW, { talk: true, live: true });
  };
  supply();
  fill();
  active();
  dice.next = [0];
  assert.equal(go('nhan').status, 'success');
  supply();
  fill(U, realmCost(1) * 2);
  active();
  assert.deepEqual(Object.keys(needs().paths), ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9']);
  assert.deepEqual([needs().paths.p1.ready, needs().paths.p9.ready], [true, false]);
  const { items } = PATHS.kim_dan.p9;
  gather(items);
  assert.equal(needs().paths.p9.ready, true);
  const count = (item) => store.bag(G, U).find((slot) => slot.item === item)?.count ?? 0;
  dice.next = [0.99];
  assert.equal(go('p9').status, 'fail');
  assert.deepEqual([count('ngung_nguyen'), count('ket_dan'), count('dia_mach'), count('cuu_khieu')], [0, 0, items.dia_mach, items.cuu_khieu]);

  const later = NOW + config.breakthrough.waitMs;
  gather({ ket_dan: 1, ngung_nguyen: items.ngung_nguyen });
  fill(U, realmCost(1) * 2);
  const before = store.getCultivator(G, U);
  dice.next = [0];
  const result = go('p9', later);
  assert.equal(result.status, 'success');
  const after = store.getCultivator(G, U);
  assert.deepEqual([after.kim_dan, count('dia_mach'), count('cuu_khieu')], [9, 0, 0]);
  assert.equal(after.dao_speed, before.dao_speed + PATHS.kim_dan.p9.speed);
  assert.equal(after.qi, before.qi - realmCost(1) * PATHS.kim_dan.p9.qi);
  assert.deepEqual(after.powers.map(({ realm }) => realm), [1, 2]);
  assert.deepEqual({ ...after.powers[1] }, result.power);
  assert.ok(result.power.rank >= 1);
  // Về sau: mỗi tầng tốn hơn, lần đột phá thường được nhiều hơn.
  assert.equal(costRate(after), 1 + PATHS.kim_dan.p9.cost);
  assert.deepEqual(Object.keys(needs().paths), ['thuong']);
  assert.equal(needs().paths.thuong.gain.hp, PATHS.thuong.thuong.hp * 2);
});

test('người đột phá từ bản trước được suy ra căn cơ, giữ nguyên tầng và nhận bù thần thông', () => {
  const full = realmCost(3);
  withPeople(
    {
      thien: { realm: 3, qi: tierCost(3, 1) + tierCost(3, 2) + 5, dao_thien: 2, dao_nhan: 1, dao_hp: 55 },
      dia: { realm: 1, qi: 0, dao_dia: 1 },
      full: { realm: 3, qi: full, dao_thien: 3 },
      moi: { realm: 0, qi: 10 },
    },
    (store) => {
      const thien = store.getCultivator(G, 'thien');
      assert.deepEqual([thien.truc_co, thien.kim_dan, thien.dao_hp, progressOf(thien).tier], [3, 7, 55, 3]);
      assert.deepEqual(thien.powers.map(({ realm }) => realm), [1, 2, 3]);
      const again = store.getCultivator(G, 'thien');
      assert.deepEqual([again.qi, again.powers.map(({ key }) => key)], [thien.qi, thien.powers.map(({ key }) => key)]);
      const dia = store.getCultivator(G, 'dia');
      assert.deepEqual([dia.truc_co, dia.kim_dan, dia.qi], [2, 0, 0]);
      assert.equal(progressOf(store.getCultivator(G, 'full')).full, true);
      const moi = store.getCultivator(G, 'moi');
      assert.deepEqual([moi.truc_co, moi.qi, moi.powers], [0, 10, []]);
    },
  );
});

test('phẩm giai thần thông: điểm đột phá cao thì mạnh hơn', () => {
  const average = (score) => {
    const weights = rankWeights(score);
    return weights.reduce((sum, [rank, weight]) => sum + rank * weight, 0) / weights.reduce((sum, [, weight]) => sum + weight, 0);
  };
  assert.ok(average(0) < average(0.5) && average(0.5) < average(1));
  assert.equal(rankWeights(0).at(-1)[1], 0); // phẩm thấp nhất không ra Thần giai
  for (const [, weight] of rankWeights(1)) assert.ok(weight >= 0);
});
