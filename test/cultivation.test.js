import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../src/config.js';
import { connect, openStore } from '../src/node/db.js';
import { commandData, createApi, createFeatures, settingsSubcommands } from '../src/features/index.js';
import { oddsText } from '../src/features/combat.js';
import { FORMULAS, brewChance } from '../src/rules/alchemy.js';
import { AIDS, BLUEPRINTS, RICH, aidBit, forgeGrades, planOf } from '../src/rules/forge.js';
import { WEAPONS, spiritSkill } from '../src/rules/weapons.js';
import { MEET, NPC } from '../src/rules/npc.js';
import { ITEMS, ORES, oreKeys, oreWeights } from '../src/rules/items.js';
import { LURES, SLOTS, capacityOf, gearCost, maxDurability } from '../src/rules/gear.js';
import { fight, fighter, monster } from '../src/rules/combat.js';
import { PHYSIQUES, physiqueBonus } from '../src/rules/physiques.js';
import { SKILLS, fitsTechnique, isPassive, skillAt, skillExpOf, skillLevel } from '../src/rules/skills.js';
import { split } from '../src/rules/share.js';
import { applyChange, changesOf, costOf, fortuneChanges } from '../src/rules/roots.js';
import { TECHNIQUES, bonusOf, elementsOf, expOf, levelOf } from '../src/rules/techniques.js';
import { DEFAULT_ROOT, PATHS, REALMS, ROOTS, ROOT_GRADES, breakthroughChance, costRate, pathsFrom, progressOf, quest as questOf, realmCost, realmName, tierCost, speed, tierFromQi } from '../src/rules/realms.js';
import { INSIGHT_PILLS, enlightened } from '../src/rules/insight.js';
import { MIND, RENOWN } from '../src/rules/renown.js';
import { rankWeights } from '../src/rules/powers.js';
import { willOf } from '../src/rules/journey.js';
import { TRIAL_KINDS, crowdRate, trialChance } from '../src/rules/events.js';
import { worldRate } from '../src/rules/world.js';

const G = 'g';
const U = 'u';
const NOW = Date.parse('2026-01-01T05:00:00Z');
const MINUTE = 60_000;
const DAY = 86_400_000;
const JOINED = NOW - 1000 * DAY;
MEET.chance = 0;
NPC.allies.max = 0;
config.personality.enabled = false; // xúc xắc ở đây tính theo người trung tính, tính cách có test riêng

/** Store với bộ sinh ngẫu nhiên điều khiển được. Mặc định 0,5: không nhặt được gì, đột phá đầu thành công. */
function make({ autoCheckIn = false } = {}) {
  const dice = { value: 0.5, next: [] };
  const db = new DatabaseSync(':memory:');
  const store = connect(db, () => dice.next.shift() ?? dice.value);
  const sent = [];
  const roles = [];
  const blocked = new Set();
  const api = createApi(async (method, path, body) => {
    if (blocked.has(path)) throw new Error('thiếu quyền');
    sent.push({ method, path, body: JSON.stringify(body) });
    return { id: `m${sent.length}` };
  });
  const features = createFeatures({ store, api, syncRoles: async (target) => void roles.push(target), sleep: async () => {}, autoCheckIn });
  let counter = 0;
  /** Coi như hôm nay đã nhận rất nhiều linh khí, để linh khí mất chỉ còn giới hạn theo cảnh giới. */
  const earn = (user = U) => db.prepare('UPDATE cultivators SET earned_today = 1e12 WHERE user_id = ?').run(user);
  /** Đặt cảnh giới, bỏ qua đột phá. */
  const ascend = (user, realm) => db.prepare('UPDATE cultivators SET realm = ?, truc_co = 1, kim_dan = 1 WHERE user_id = ?').run(realm, user);
  /** Mua đan dụ yêu và lắp vào ô, không làm đổi số linh thạch. */
  const charm = (user = U, item = 'phu_thuong', count = 1) => {
    store.adjust(G, user, ITEMS[item].price * count);
    assert.equal(store.buy(G, user, item, count), 'ok');
    assert.equal(store.loadLure(G, user, item).status, 'ok');
  };
  /** Dụ một yêu thú để đánh. */
  const hunt = (user = U, kind = 'thuong', at = NOW) => {
    charm(user, config.journey.kinds[kind].lure);
    return store.roam(G, user, at);
  };
  const act = async (user, type, data) => {
    counter += 1;
    const before = sent.length;
    const interaction = {
      id: `i${counter}`, application_id: 'app', token: 't', type, guild_id: G, channel_id: 'c',
      member: { user: { id: user, username: user }, permissions: '0', joined_at: new Date(JOINED).toISOString() }, data,
    };
    assert.equal(await features.handle(interaction, {}), true);
    return sent.slice(before).map(({ path, body }) => `${path} ${body}`).join('\n');
  };
  return {
    earn,
    ascend,
    store, db, features, sent, roles, dice, blocked, charm, hunt,
    run: (user, name, options = {}) =>
      act(user, 2, { name, options: Object.entries(options).map(([key, value]) => ({ name: key, value })) }),
    press: (user, customId, values) => act(user, 3, { custom_id: customId, values }),
    /** Nhắn tin đến khi đủ linh khí. */
    fill(user = U, extra = 0) {
      const person = store.getCultivator(G, user);
      store.adjust(G, user, 0);
      let guard = 0;
      while (store.getCultivator(G, user).qi < realmCost(person.realm, costRate(person)) + extra && guard < 100_000) {
        store.idle(G, user, 12.5 * 2 ** person.realm, NOW); // cảnh giới cao cần nhiều hơn, tăng để test chạy nhanh
        guard += 1;
      }
    },
    quest(user = U, count = config.breakthrough.messages, start = NOW) {
      for (let i = 0; i < count; i += 1) store.chat(G, user, start + i * MINUTE);
    },
    /** Đủ đan và Yêu Đan cho cảnh giới hiện tại. */
    supply(user = U) {
      const { realm } = store.getCultivator(G, user);
      store.adjust(G, user, ITEMS[REALMS[realm + 1].pill].price);
      store.buy(G, user, REALMS[realm + 1].pill, 1);
      dice.value = 0.2; // đánh trước, thắng yêu thú thường và luôn rơi Yêu Đan
      const need = questOf(realm);
      const fights = need.cores;
      for (let i = 0; i < fights; i += 1) {
        // Cảnh giới cao phải đánh nhiều, bán bớt để túi còn chỗ.
        if (realm && fights - i === need.cores) store.sellAll(G, user, 'yeu_dan');
        assert.equal(hunt(user, 'thuong', NOW + (realm * 100 + i) * DAY).win, true);
      }
      dice.value = 0.5;
    },
    /** Cho vật phẩm bằng cách thả cơ duyên rồi nhận, đan bán thì mua. */
    gather(items, user = U) {
      for (const [item, count] of Object.entries(items)) {
        for (let i = 0; i < count; i += 1) {
          if (ITEMS[item].price) {
            store.adjust(G, user, ITEMS[item].price);
            assert.equal(store.buy(G, user, item, 1), 'ok');
            continue;
          }
          const event = store.addEvent(G, 'c', { kind: 'drop', item }, NOW);
          store.joinEvent(event.id, G, user, NOW);
          store.settleEvents(event.expiresAt);
        }
      }
    },
    needs: (at = NOW, joined = JOINED) => store.requirements(G, U, at, joined),
    /** Mặc định là phẩm thấp nhất. */
    go: (path = Object.keys(pathsFrom(store.getCultivator(G, U).realm))[0], at = NOW) => store.breakthrough(G, U, path, at, JOINED),
  };
}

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
  assert.equal(enlightened({ ngo_tinh: 10 }, 100, () => 0.99), 100 + 1000 * config.stats.learn);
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

test('cơ sở dữ liệu cũ: ngộ tính đã cộng được trả lại thành tiềm năng, chỉ một lần', () => {
  const dir = mkdtempSync(join(tmpdir(), 'xianxia-'));
  const file = join(dir, 'bot.db');
  try {
    openStore(file).getCultivator(G, U);
    const old = new DatabaseSync(file);
    old.exec('UPDATE cultivators SET potential = 2, ngo_tinh = 6');
    for (const name of INSIGHT_PILLS) old.exec(`ALTER TABLE cultivators DROP COLUMN ${name}`);
    old.close();
    const first = openStore(file).getCultivator(G, U);
    assert.deepEqual([first.potential, first.ngo_tinh], [8, 0]);
    const now = new DatabaseSync(file);
    now.exec('UPDATE cultivators SET ngo_tinh = 3');
    now.close();
    const second = openStore(file).getCultivator(G, U);
    assert.deepEqual([second.potential, second.ngo_tinh], [8, 3]);
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Windows còn giữ file đang mở.
    }
  }
});

test('cơ sở dữ liệu cũ: tỉ thí đã đấu thành danh vọng và tâm tính, chỉ một lần', () => {
  const dir = mkdtempSync(join(tmpdir(), 'xianxia-'));
  const file = join(dir, 'bot.db');
  try {
    openStore(file).getCultivator(G, U);
    const old = new DatabaseSync(file);
    old.exec('UPDATE cultivators SET pk_wins = 4, pk_losses = 2, fails = 1');
    for (const name of ['danh_vong', 'tam_tinh']) old.exec(`ALTER TABLE cultivators DROP COLUMN ${name}`);
    old.close();
    for (let i = 0; i < 2; i += 1) {
      const person = openStore(file).getCultivator(G, U);
      assert.deepEqual([person.danh_vong, person.tam_tinh], [14, 25]);
    }
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Windows còn giữ file đang mở.
    }
  }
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

/** Dữ liệu có sẵn để sửa trực tiếp cảnh giới của người chơi. */
function withPeople(rows, check) {
  const dir = mkdtempSync(join(tmpdir(), 'bot-'));
  try {
    const path = join(dir, 'bot.db');
    openStore(path).close();
    const db = new DatabaseSync(path);
    for (const [id, changes] of Object.entries(rows)) {
      const row = { guild_id: G, user_id: id, root: DEFAULT_ROOT, ...changes };
      const names = Object.keys(row);
      db.prepare(`INSERT INTO cultivators (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`).run(...Object.values(row));
    }
    db.close();
    const store = openStore(path);
    try {
      check(store);
    } finally {
      store.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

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

test('thần thông bị động có tác dụng trong trận', () => {
  const body = { hp: 1000, attack: 100, defense: 50, crit: 0, haste: 100 };
  const run = (mine, theirs = {}, other = {}) => fight({ ...body, powers: mine }, { ...body, ...other, powers: theirs }, () => 0.5);
  const plain = run({}).log[0].damage;
  assert.ok(run({ pierce: 0.2 }).log[0].damage > plain);
  assert.equal(run({}, { ward: 0.5 }).log[0].left[1], 1000); // khiên đỡ hết đòn đầu
  assert.equal(run({}, { reflect: 0.1 }).log[0].reflected, Math.round(plain * 0.1));
  assert.ok(run({ lifesteal: 0.2 }).log.some(({ healed }) => healed > 0));
  assert.ok(run({ execute: 0.5 }).log.some(({ side, damage }) => side === 0 && damage > plain));
  const weak = run({}, { revive: 0.3 }, { hp: 50 });
  assert.equal(weak.log.filter(({ revived }) => revived).length, 1);
  assert.equal(weak.log.find(({ revived }) => revived).revived, 15);
  assert.equal(weak.win, true);
});

test('linh lực: cạn thì tự dùng đan, hết đan thì chỉ đánh thường', () => {
  const body = { hp: 1e6, attack: 100, defense: 50, crit: 0, haste: 100 };
  const caster = { ...body, energy: 50, skills: [{ name: 'Lớn', power: 2, cooldown: 1, cost: 45 }, { name: 'Nhỏ', power: 1.5, cooldown: 1, cost: 20 }] };
  const mine = (log) => log.filter(({ side }) => side === 0);
  const bare = fight(caster, body, () => 0.5);
  const turns = mine(bare.log);
  assert.equal(turns[0].skill, 'Lớn');
  assert.ok(turns[1].skill === null && turns[1].tired);
  assert.ok(turns.some(({ skill }) => skill === 'Nhỏ')); // hồi dần, kỹ năng rẻ tung lại trước
  assert.ok(turns.every(({ energy }) => energy[0] >= 0 && energy[0] <= 50));
  assert.deepEqual(bare.used, [[], []]);
  const fed = fight({ ...caster, pills: [{ item: 'hoi_linh_p2', energy: 60 }, { item: 'hoi_linh', energy: 60 }] }, body, () => 0.5);
  assert.deepEqual(fed.used, [['hoi_linh_p2', 'hoi_linh'], []]);
  assert.deepEqual(mine(fed.log).slice(1, 3).map(({ pill, skill }) => [pill, skill]), [['hoi_linh_p2', 'Lớn'], ['hoi_linh', 'Lớn']]);
  assert.ok(mine(fed.log)[3].tired);
  assert.equal(fight({ ...body, energy: 10, pills: [{ item: 'hoi_linh', energy: 60 }] }, body, () => 0.5).used[0].length, 0); // không có kỹ năng thì không phí đan
});

test('né đòn tránh sát thương và hiệu ứng, giảm thương bớt sát thương', () => {
  const body = { hp: 10_000, attack: 100, defense: 50, crit: 0 };
  const skills = [{ name: 'Thử', power: 1, cooldown: 1, burn: 0.1, slow: 0.2 }];
  const [first] = fight({ ...body, skills }, { ...body, dodge: 1 }, () => 0.5).log;
  assert.deepEqual([first.dodged, first.damage, first.burn, first.slow, first.left[1]], [true, 0, false, 0, 10_000]);
  const plain = fight(body, body, () => 0.5).log[0].damage;
  assert.equal(fight(body, { ...body, guard: 0.3 }, () => 0.5).log[0].damage, Math.round((100 * 100 * 0.7) / 150));
  assert.ok(plain > 60);
  const { store } = make();
  const person = store.getCultivator(G, U);
  const lucky = fighter({ ...person, khi_van: 999, can_cot: 999 }, NOW);
  assert.deepEqual([lucky.dodge, lucky.guard], [config.combat.maxDodge, config.combat.maxDamageGuard]);
});

test('tỉ thí trừ đúng số Hồi Linh Đan đã dùng, tối đa mỗi trận', () => {
  const { store } = make();
  store.adjust(G, 'a', 10_000);
  store.buyTechnique(G, 'a', 'tu_linh_quyet');
  assert.equal(store.buy(G, 'a', 'hoi_linh', 10), 'ok');
  const count = () => store.bag(G, 'a').find(({ item }) => item === 'hoi_linh')?.count ?? 0;
  for (let i = 0; i < 20; i += 1) {
    const before = count();
    const { used, first } = store.spar(G, 'a', 'b', NOW + i * DAY);
    assert.equal(first.pills.length, Math.min(before, config.combat.maxPills));
    assert.ok(used[0].length <= first.pills.length);
    assert.equal(count(), before - used[0].length);
  }
});

test('đan 9 phẩm: linh khí theo phẩm và cảnh giới, đan tăng tốc phẩm cao thay phẩm thấp', () => {
  const { store, ascend } = make();
  const db = (item, count = 1, user = U) => give(store, user, item, count);
  db('tu_khi_p9');
  assert.equal(store.useItem(G, U, 'tu_khi_p9', NOW).grant.amount, 30_000); // Luyện Khí chỉ hấp thu tới phẩm 3
  assert.equal(store.useItem(G, U, 'tu_khi', NOW).status, 'none'); // mỗi phẩm một loại riêng
  for (const item of ['an_than', 'an_than_p5', 'an_than_p5']) db(item);
  const voice = () => store.idle(G, U, 1, NOW).amount;
  const plain = voice();
  store.useItem(G, U, 'an_than', NOW);
  assert.equal(voice(), plain * 2);
  assert.equal(store.useItem(G, U, 'an_than_p5', NOW).until, NOW + 2 * 60 * MINUTE); // tính lại từ đầu
  assert.equal(voice(), Math.round(plain * 2.25)); // như phẩm 3
  assert.equal(store.useItem(G, U, 'an_than_p5', NOW).until, NOW + 4 * 60 * MINUTE); // cùng phẩm thì nối tiếp
  db('an_than');
  assert.equal(store.useItem(G, U, 'an_than', NOW).status, 'active');
  db('pha_chuong_p9');
  store.useItem(G, U, 'pha_chuong_p9', NOW);
  const row = store.getCultivator(G, U);
  assert.ok(Math.abs(breakthroughChance({ ...row, fails: 0, khi_van: 0, boost: 9 }, 'nhan') - breakthroughChance({ ...row, fails: 0, khi_van: 0, boost: 0 }, 'nhan')) > 0.09);
  assert.equal(row.boost, 9);
  // Cảnh giới cao: phẩm 9 đủ tác dụng, phẩm 1 chỉ còn 40%.
  ascend(U, 12);
  db('tu_khi_p9');
  db('tu_khi');
  assert.equal(store.useItem(G, U, 'tu_khi_p9', NOW).grant.amount, Math.round(60_000 * 1.5 ** 12));
  assert.equal(store.useItem(G, U, 'tu_khi', NOW).grant.amount, Math.round(8000 * 1.5 ** 12));
});

test('đan chiến đấu: tăng chỉ số có hạn, mỗi lúc một loại; Hồi Huyết Đan tự dùng khi sắp gục', () => {
  const { store } = make();
  const give1 = (item) => give(store, U, item, 1);
  const me = (at = NOW) => fighter(store.getCultivator(G, U), at);
  const before = me();
  for (const item of ['kim_than_p9', 'kim_than', 'huyen_bo']) give1(item);
  assert.equal(store.useItem(G, U, 'kim_than_p9', NOW).status, 'ok');
  assert.ok(Math.abs(me().guard - before.guard - 0.045) < 1e-9);
  assert.equal(store.useItem(G, U, 'kim_than', NOW).status, 'active');
  assert.equal(store.useItem(G, U, 'huyen_bo', NOW).status, 'active');
  assert.deepEqual(me(NOW + 60 * MINUTE), before);
  assert.equal(store.useItem(G, U, 'huyen_bo', NOW + 60 * MINUTE).status, 'ok');
  assert.ok(me(NOW + 60 * MINUTE).dodge > before.dodge);

  const body = { hp: 1000, attack: 100, defense: 50, crit: 0 };
  const { log, used } = fight({ ...body, heals: [{ item: 'hoi_huyet_p5', heal: 0.16 }] }, body, () => 0.5);
  const cures = log.filter(({ cure }) => cure);
  assert.deepEqual([cures.length, cures[0].side, cures[0].cured, used], [1, 0, 160, [['hoi_huyet_p5'], []]]);
});

/** Người chơi có sẵn đan phương, thông thạo và kinh nghiệm đan sư. */
function alchemist({ store, db }, formulas, exp = 0) {
    store.getCultivator(G, U);
  db.prepare('UPDATE cultivators SET alchemy_exp = ? WHERE user_id = ?').run(exp, U);
  for (const [key, used] of Object.entries(formulas)) db.prepare('INSERT INTO formulas VALUES (?, ?, ?, ?)').run(G, U, key, used);
}

/** Khai lò rồi mở lò ngay khi đủ giờ, trả về kết quả luyện. `dice` là xúc xắc lúc mở lò. */
function brewed({ store, dice }, recipe, count, rolls) {
  const { status, endsAt } = store.brew(G, U, recipe, count, NOW);
  assert.equal(status, 'ok');
  assert.deepEqual(store.finishCrafts(endsAt - 1), []);
  dice.next = [...rolls];
  const [{ result }] = store.finishCrafts(endsAt);
  dice.next = [];
  return result;
}

test('luyện đan: cần đan phương, phẩm đan sư, nguyên liệu và tinh lực, mỗi mẻ cố định', async () => {
  const bot = make();
  const { store, db, run, press } = bot;
  assert.equal(store.brew(G, U, 'tu_khi', 1, NOW).status, 'items'); // ai cũng biết sẵn
  for (const key of ['constructor', 'tu_linh']) assert.equal(store.brew(G, U, key, 1, NOW).status, 'none');
  for (const count of [0, 6, 1.5, NaN]) assert.equal(store.brew(G, U, 'tu_khi', count, NOW).status, 'none');
  store.adjust(G, U, 100_000);
  store.buy(G, U, 'linh_thao', 30);
  const { points } = store.getMember(G, U);
  const will = () => willOf(store.getCultivator(G, U), NOW).now;
  const good = brewed(bot, 'tu_khi', 1, [0, 0]); // thành công, phẩm thấp nhất
  assert.deepEqual([good.made, good.bonus, good.exp], [{ tu_khi: 1 }, 0, 1]);
  assert.deepEqual([store.getMember(G, U).points, will()], [points, 100 - 3]);
  const mixed = brewed(bot, 'tu_khi', 2, [0.99, 0, 0.99]); // hỏng một mẻ, mẻ sau vượt một phẩm
  assert.deepEqual([mixed.made, mixed.failed, mixed.exp, will()], [{ tu_khi_p2: 1 }, 1, 2, 100 - 9]);
  assert.deepEqual(Object.fromEntries(store.bag(G, U).map(({ item, count }) => [item, count])), { tu_khi: 1, tu_khi_p2: 1, linh_thao: 24 });
  assert.equal(store.formulas(G, U).known.find(({ key }) => key === 'tu_khi').exp, 3); // hỏng cũng quen tay
  assert.match(await run(U, 'luyendan'), /Đan sư phẩm 1\/9.*Tụ Khí Đan.*Sơ học 3\/5/);
  assert.match(await press(U, 'luyendan:pick:0', ['hoi_linh']), /Đã khai lò luyện \*\*1 mẻ .*luyendan:go:hoi_linh:5.*lo:ask:/);
  assert.match(await press(U, 'luyendan:pick:0', ['hoi_linh']), /Lò đang luyện món khác/);
  assert.match(await press(U, 'luyendan:go:hoi_linh:99:0'), /chưa biết đan phương/);
  for (const key of ['constructor', 'tu_linh']) assert.match(await press(U, 'luyendan:pick:0', [key]), /chưa biết đan phương/);
  db.exec('DELETE FROM furnaces');
  db.prepare('UPDATE cultivators SET will_used = 99, will_at = ?').run(NOW);
  assert.equal(store.brew(G, U, 'tu_khi', 1, NOW).status, 'will');
});

test('phẩm đan sư và thông thạo: mở đan hiếm, dễ thành công và thêm viên', () => {
  const bot = make();
  const { store, db } = bot;
  alchemist({ store, db }, { truc_co: 70 });
  store.adjust(G, U, 100_000);
  store.buy(G, U, 'linh_thao', 6);
  db.exec("INSERT INTO inventory VALUES ('g', 'u', 'huyet_sam', 2), ('g', 'u', 'bang_tam', 2)");
  assert.equal(store.brew(G, U, 'truc_co', 1, NOW).status, 'level');
  db.prepare('UPDATE cultivators SET alchemy_exp = ?').run(config.alchemy.levelExp[2]); // phẩm 3, yêu cầu 2
  assert.ok(Math.abs(brewChance('truc_co', 3, 5) - (0.7 + 0.03 + 4 * 0.04)) < 1e-9);
  const lucky = brewed(bot, 'truc_co', 1, [0.88, 0.42]); // chỉ thành công nhờ tay nghề, và ra thêm 1 viên
  assert.deepEqual([lucky.made, lucky.bonus], [{ truc_co: 2 }, 1]);
  assert.deepEqual(brewed(bot, 'truc_co', 1, [0.88, 0.44]).made, { truc_co: 1 });
});

test('tự luyện đan khi tu luyện: đủ đồ mới luyện, đủ dùng thì thôi, chừa đồ đột phá, tắt được', async () => {
  const { store, db, dice, features, sent, press } = make();
  const auto = (value = 0) => {
    dice.next = [value];
    const result = store.autoBrew(G, U, 'chat', NOW);
    dice.next = [0, 0];
    if (result) store.finishCrafts(result.endsAt);
    dice.next = [];
    return result;
  };
  assert.equal(auto(), null); // chưa có nguyên liệu
  alchemist({ store, db }, { pha_chuong: 0, ket_dan: 0, truc_co: 0 }, config.alchemy.levelExp[3]);
  store.adjust(G, U, 100_000);
  store.buy(G, U, 'linh_thao', 30);
  assert.equal(auto(), null); // phàm thể phải tự bật
  await press(U, 'luyendan:auto:on:0');
  assert.equal(auto(config.alchemy.autoChance.chat), null); // chưa tới lượt
  assert.equal(auto().recipe, 'hoi_linh'); // đan hồi linh lực và Tụ Khí Đan cùng độ hiếm
  assert.equal(auto().recipe, 'tu_khi');
  db.exec("INSERT INTO inventory VALUES ('g', 'u', 'tu_chi', 9), ('g', 'u', 'dia_mach', 9), ('g', 'u', 'huyet_sam', 9), ('g', 'u', 'bang_tam', 9)");
  assert.equal(auto().recipe, 'truc_co'); // loại hiếm hơn được xét trước, Kết Kim Đan chưa cần tới
  assert.notEqual(auto().recipe, 'truc_co'); // đã có một viên
  const { cores } = questOf(0);
  db.prepare("INSERT INTO inventory VALUES ('g', 'u', 'yeu_dan', ?)").run(cores);
  assert.notEqual(auto()?.recipe, 'pha_chuong'); // Yêu Đan để dành đột phá
  db.prepare("UPDATE inventory SET count = ? WHERE item = 'yeu_dan'").run(cores + 1);
  assert.equal(auto().recipe, 'pha_chuong');

  assert.match(await press(U, 'luyendan:auto:off:0'), /Tắt tự luyện|Bật tự luyện/);
  assert.equal(auto(), null);
  await press(U, 'luyendan:auto:on:0');
  const real = store.autoBrew;
  store.autoBrew = (guild, user, source, at) => {
    dice.next = [0];
    const result = real(guild, user, source, at);
    dice.next = [];
    return result;
  };
  await features.chatted(G, U, 'c', NOW);
  assert.match(sent.map(({ body }) => body).join('\n'), /ngồi xuống khai lò luyện/);
});

test('canh lò: không có linh khí và không đi lịch luyện, thể chất đặc biệt thì có, dập lò mất nguyên liệu', async () => {
  const { store, db, press, features, sent, dice } = make();
  store.adjust(G, U, 10_000);
  store.buy(G, U, 'linh_thao', 10);
  const { endsAt } = store.brew(G, U, 'tu_khi', 1, NOW, 'c');
  assert.equal(endsAt, NOW + FORMULAS.tu_khi.minutes * MINUTE);
  assert.equal(store.nextDeadline(), endsAt);
  assert.equal(store.brew(G, U, 'hoi_linh', 1, NOW).status, 'busy');
  const qi = () => store.getCultivator(G, U).qi;
  const before = qi();
  const exp = store.getCultivator(G, U).technique_exp;
  store.chat(G, U, NOW + 1);
  store.idle(G, U, 1, NOW + 1);
  assert.deepEqual([qi(), store.getCultivator(G, U).technique_exp], [before, exp]);
  dice.next = [0];
  assert.equal(store.wander(G, U, 'chat', NOW + 1), null);
  dice.next = [];
  for (const [physique, free] of [['thien_cong', false], ['duoc_vuong', true], ['hon_don', true]]) {
    db.prepare('UPDATE cultivators SET physique = ?').run(physique);
    const now = qi();
    store.idle(G, U, 1, NOW + 2);
    assert.equal(qi() > now, free, physique);
  }
  db.exec("UPDATE cultivators SET physique = 'pham'");
  store.idle(G, U, 1, endsAt); // hết giờ là tu luyện lại được ngay
  assert.ok(qi() > before);
  dice.next = [0, 0];
  await features.tick(endsAt);
  assert.match(sent.at(-1).body, /Ra lò/);
  assert.equal(sent.at(-1).path, '/channels/c/messages');

  assert.equal(store.brew(G, U, 'tu_khi', 1, Date.now()).status, 'ok');
  const started = store.furnace(G, U).started_at;
  assert.match(await press(U, 'lo:off:123'), /đã luyện xong hoặc đã dập/);
  assert.match(await press(U, `lo:ask:${started}`), /mất hết nguyên liệu/);
  assert.match(await press(U, `lo:off:${started}`), /Đã dập lò/);
  assert.equal(store.furnace(G, U), null);
  assert.equal(store.bag(G, U).find(({ item }) => item === 'linh_thao').count, 6);
});

test('đan phương: nhận là tự học, nhận trùng thì thêm thông thạo, người luyện đan từ trước không mất', () => {
  const { store, dice } = make();
  store.getCultivator(G, U);
  dice.value = 0;
  dice.next = [0.1]; // đan phương vô chủ
  const first = store.roam(G, U, NOW);
  assert.deepEqual([first.event, first.learned.known], ['recipe', false]);
  const known = () => store.formulas(G, U).known;
  assert.equal(known().length, config.alchemy.start.length + 1);
  const rare = Object.keys(FORMULAS).filter((key) => FORMULAS[key].rarity === 'pham');
  for (let i = 1; known().length < rare.length; i += 1) {
    dice.next = [0.1];
    store.roam(G, U, NOW + i * DAY);
  }
  dice.next = [0.1];
  const again = store.roam(G, U, NOW + 50 * DAY);
  assert.equal(again.learned.known, true);
  assert.equal(known().find(({ key }) => key === again.learned.formula).exp, config.alchemy.readExp);

  const folder = mkdtempSync(join(tmpdir(), 'dan-'));
  const file = join(folder, 'bot.db');
  try {
    openStore(file).close();
    const old = new DatabaseSync(file);
    old.exec("DROP TABLE formulas; INSERT INTO cultivators (guild_id, user_id, root, alchemy_exp) VALUES ('g', 'cu', 3, 12), ('g', 'moi', 3, 0)");
    old.close();
    const next = openStore(file);
    assert.equal(next.formulas(G, 'cu').known.length, 13);
    assert.equal(next.formulas(G, 'moi').known.length, config.alchemy.start.length);
    next.close();
  } finally {
    rmSync(folder, { recursive: true });
  }
});

test('công pháp đặc biệt chỉ luyện được bằng đan', async () => {
  const { store, db, press, run, dice } = make();
  db.exec("INSERT INTO inventory VALUES ('g', 'u', 'canh_kim', 20), ('g', 'u', 'ngo_phap', 1)");
  assert.match(await press(U, 'bag:use', ['canh_kim']), /luyện thành công pháp đặc biệt.*Thái Bạch Kiếm Điển/);
  assert.match(await press(U, 'bag:use', ['canh_kim']), /thêm 300 thuần thục/);
  assert.match(await run(U, 'thiendao'), /Thái Bạch Kiếm Điển/);
  while (store.useItem(G, U, 'canh_kim', NOW).status === 'ok');
  assert.match(await press(U, 'bag:use', ['canh_kim']), /đã đại thành/);
  assert.match(await press(U, 'bag:use', ['ngo_phap']), /thêm \*\*100\*\* thuần thục/);
  for (let i = 0; i < 50; i += 1) {
    dice.value = i / 50;
    give(store, U, 'bi_tich');
  }
  assert.deepEqual(store.techniques(G, U).known.map(({ key }) => key).filter((key) => TECHNIQUES[key].special), ['kim_4']);
});

test('thương nhân: chỉ người gặp mua được, mua một lần', async () => {
  const { store, press, dice, sent, features } = make();
  store.getCultivator(G, U);
  const real = store.wander;
  store.wander = (guild, user, source, at) => {
    dice.next = [0, 0.15, 0.65, 0]; // đi, gặp thương nhân bán Băng Tâm Thảo, giá thấp nhất
    return real(guild, user, source, at);
  };
  await features.chatted(G, U, 'c', Date.now());
  const [, id] = sent.map(({ body }) => body?.match(/thuongnhan:([\w-]+)/)).find(Boolean);
  assert.match(await press('khac', `thuongnhan:${id}`), /không phải của bạn/);
  store.adjust(G, U, -1_000_000);
  assert.match(await press(U, `thuongnhan:${id}`), /Không đủ linh thạch/);
  store.adjust(G, U, 1000);
  assert.match(await press(U, `thuongnhan:${id}`), /đã mua/);
  assert.equal(store.getMember(G, U).points, 1000 - 700 * config.trade.minRate);
  assert.deepEqual(store.bag(G, U).filter(({ item }) => item === 'bang_tam'), [{ item: 'bang_tam', count: 6 }]);
  assert.match(await press(U, `thuongnhan:${id}`), /không phải của bạn/);
});

test('đấu giá: giữ linh thạch, trả lại người bị vượt giá, hết giờ thì giao hàng', async () => {
  const { store, press, dice, sent, features, run } = make();
  store.setOption(G, 'heaven_channel', 'troi');
  const start = Date.now();
  const real = store.wander;
  store.wander = (guild, user, source, at) => {
    dice.next = [0, 0.185, 0.57]; // đi, gặp đấu giá Cửu Thiên Tiên Thảo
    return real(guild, user, source, at);
  };
  await features.chatted(G, U, 'c', start);
  const [, id, low] = sent.map(({ body }) => body?.match(/daugia:([\w-]+):(\d+)/)).find(Boolean);
  assert.equal(Number(low), 5000 * config.trade.startRate);
  assert.ok(sent.some(({ path, body }) => path === '/channels/troi/messages' && /Phiên đấu giá/.test(body)));
  assert.ok(store.nextDeadline() <= start + config.trade.auctionMs);
  for (const [who, points] of [['a', 10_000], ['b', 10_000], ['c', 0]]) store.adjust(G, who, points);
  const points = (who) => store.getMember(G, who).points;
  const poor = points('c');
  assert.match(await press('a', `daugia:${id}:${low}`), /<@a>/);
  assert.equal(points('a'), 7500);
  assert.match(await press('a', `daugia:${id}:9000`), /cao nhất rồi/);
  for (const amount of ['2600', '-5', 'x', '9999.5']) assert.match(await press('b', `daugia:${id}:${amount}`), /trả cao hơn/);
  assert.match(await press('c', `daugia:${id}:3000`), /Không đủ linh thạch/);
  assert.equal(points('c'), poor);
  await press('b', `daugia:${id}:3000`);
  assert.deepEqual([points('a'), points('b')], [10_000, 7000]);
  // Trả giá sát giờ thì phiên kéo dài.
  const late = start + config.trade.auctionMs - 1000;
  assert.equal(store.bid(id, G, 'a', 4000, late).auction.expires_at, late + config.trade.lateMs);
  // Mỗi máy chủ một phiên: gặp phiên khác lúc này thì thành thương nhân.
  store.getCultivator(G, 'b');
  dice.next = [0.185];
  assert.equal(store.roam(G, 'b', start).event, 'merchant');
  dice.next = [];
  await features.tick(late + config.trade.lateMs + 1);
  assert.deepEqual([points('a'), points('b')], [6000, 10_000]);
  assert.deepEqual(store.bag(G, 'a'), [{ item: 'tien_thao', count: 2 }]);
  assert.match(sent.at(-1).body, /<@a>.*thắng đấu giá/);
  assert.match(await press('b', `daugia:${id}:9000`), /đã kết thúc/);
  assert.match(await run('b', 'thiendao'), /thắng đấu giá.*trả \*\*3\.000/);
  await features.tick(late + 10 * DAY);
  assert.equal(points('a'), 6000);
});

test('nhật ký Thiên Đạo: lọc theo người, chia trang, dọn dòng cũ, đăng vào kênh riêng', async () => {
  const { store, press, run, features, sent, dice } = make();
  const { size, page } = config.chronicle;
  for (let i = 0; i < size + 100; i += 1) store.record(G, i % 2 ? U : 'khac', `chuyện ${i};`, NOW + i);
  store.record('g2', U, 'chuyện máy chủ khác', NOW);
  assert.equal(store.chronicle(G, null, 0).rows.length, page);
  assert.ok(store.chronicle(G, null, Math.floor((size - 1) / page)).rows.length > 0);
  assert.equal(store.chronicle(G, null, 60).rows.length, 0);
  const all = await run(U, 'thiendao');
  assert.match(all, new RegExp(`chuyện ${size + 99};.*chuyện ${size + 98};`));
  assert.doesNotMatch(all, /máy chủ khác/);
  assert.doesNotMatch(await press(U, 'thiendao:me:0:x'), new RegExp(`chuyện ${size + 98};`));
  assert.match(await press(U, 'thiendao:all:1:old'), /Trang 2/);
  for (const bad of ['-1', 'x', '1.5']) assert.match(await press(U, `thiendao:all:${bad}`), /Trang 1/);

  store.setOption(G, 'heaven_channel', 'troi');
  const real = store.wander;
  store.wander = (guild, user, source, at) => {
    dice.next = [0, 0.2];
    return real(guild, user, source, at);
  };
  await features.chatted(G, U, 'c', NOW);
  assert.deepEqual(sent.filter(({ body }) => body?.includes('Lịch luyện')).map(({ path }) => path), ['/channels/troi/messages']);
  assert.match(await run(U, 'thiendao'), /🧭/);
});

test('túi đồ đầy mọi loại đan vẫn trong giới hạn của Discord', async () => {
  const { store, run, press, sent } = make();
  store.bag = () => Object.keys(ITEMS).map((item) => ({ item, count: 99 }));
  await run(U, 'tuido');
  const { data } = JSON.parse(sent.at(-1).body);
  assert.ok(data.embeds[0].description.length <= 4096 && data.components.length <= 5);
  const menus = data.components.map(({ components: [menu] }) => menu).filter(({ options }) => options);
  assert.equal(new Set(menus.map(({ custom_id: id }) => id)).size, menus.length);
  for (const action of ['bag:more', 'bag:drop']) {
    await press(U, action);
    const { data: view } = JSON.parse(sent.at(-1).body);
    assert.ok(view.components.length <= 5);
    menus.push(...view.components.map(({ components: [menu] }) => menu).filter(({ options }) => options));
  }
  for (const { options } of menus) {
    assert.ok(options.length <= 25);
    for (const { label, description } of options) assert.ok(label.length <= 100 && description.length <= 100);
  }
  const person = store.getCultivator(G, U);
  store.formulas = () => ({ row: { ...person, alchemy_exp: 900 }, known: Object.keys(FORMULAS).map((key) => ({ key, exp: 34, mastery: 3 })) });
  let shown = 0;
  for (let page = 0; page < 6; page += 1) {
    await press(U, `luyendan:page:${page}`);
    const { data: view } = JSON.parse(sent.at(-1).body);
    const { description } = view.embeds[0];
    assert.ok(description.length < 4096 && /dược liệu gặp khi lịch luyện/.test(description));
    shown += view.components[0].components[0].options.length;
  }
  assert.equal(shown, Object.keys(FORMULAS).length);
});

test('cửa hàng: mọi món đều có trong menu, mỗi menu không quá 25', async () => {
  const { run, press, store, sent } = make();
  await run(U, 'cuahang');
  const { data } = JSON.parse(sent.at(-1).body);
  const menus = data.components.map(({ components: [first] }) => first.options).filter(Boolean);
  assert.ok(menus.length === 2 && menus.every((options) => options.length <= 25));
  const sold = Object.keys(ITEMS).filter((key) => ITEMS[key].price);
  assert.deepEqual(menus.flat().map(({ value }) => value).sort(), sold.sort());
  assert.ok(data.embeds[0].description.length <= 4096);
  store.adjust(G, U, 60);
  assert.match(await press(U, 'shop:pick', ['hoi_linh']), /Đã mua/);
});

test('/dotpha hiện đủ 9 phẩm trong giới hạn của Discord, /hoso hiện thần thông', async () => {
  const { run, press, fill, supply, go, quest, dice, sent } = make();
  supply();
  fill();
  quest();
  dice.next = [0];
  assert.equal(go('nhan').status, 'success');
  assert.match(await run(U, 'dotpha'), /Phẩm 9.*Cửu Khiếu Kim Liên 0\/2/s);
  const { data } = JSON.parse(sent.at(-1).body);
  assert.deepEqual(data.components.map(({ components }) => components.length), [5, 4]);
  assert.ok(data.embeds[0].description.length <= 4096, String(data.embeds[0].description.length));
  assert.match(await run(U, 'hoso'), /Nhân đạo Trúc Cơ.*Thần thông/s);
  assert.match(await press(U, 'hoso:chiso'), /(bị động|tăng chỉ số): /);
  assert.match(await press(U, 'hoso:canhgioi'), /Kim Đan có 9 phẩm/);
});

test('đan tăng tốc: đúng nguồn, cộng dồn thời gian, có giới hạn, hết hạn thì thôi', () => {
  const { store } = make();
  store.adjust(G, U, 100_000);
  const voice = (at) => store.idle(G, U, 1, at).amount;
  const chat = (at) => store.chat(G, U, at).amount;
  const [plainVoice, plainChat] = [voice(NOW), chat(NOW)];
  store.buy(G, U, 'an_than', 10);
  store.buy(G, U, 'tu_linh', 1);
  const first = store.useItem(G, U, 'an_than', NOW);
  assert.equal(voice(NOW + MINUTE), plainVoice * 2);
  assert.equal(chat(NOW + MINUTE), plainChat);
  assert.equal(store.useItem(G, U, 'an_than', NOW).until, first.until + 2 * 60 * MINUTE);
  let used = 2;
  while (store.useItem(G, U, 'an_than', NOW).status === 'ok') used += 1;
  assert.equal(used, 6);
  assert.equal(store.bag(G, U).find(({ item }) => item === 'an_than').count, 4); // bị từ chối thì không mất đan
  store.useItem(G, U, 'tu_linh', NOW);
  assert.equal(voice(NOW + 2 * MINUTE), plainVoice * 2.5);
  assert.equal(chat(NOW + 2 * MINUTE), Math.round(plainChat * 1.5));
  assert.equal(voice(NOW + DAY), plainVoice);
});

test('lịch luyện: tốn tinh lực, hết thì phải nghỉ hoặc dùng Hồi Lực Đan', () => {
  const { store, dice } = make();
  const { will, cost, regenMs, pillsPerDay } = config.journey;
  dice.value = 0.2; // luôn nhặt được linh thạch
  for (let i = 0; i < will / cost; i += 1) assert.equal(store.roam(G, U, NOW).event, 'stones');
  assert.equal(store.roam(G, U, NOW), null);
  assert.equal(store.roam(G, U, NOW + cost * regenMs - 1), null);
  assert.equal(store.roam(G, U, NOW + cost * regenMs).will.now, 0);
  store.adjust(G, U, 5000);
  store.buy(G, U, 'hoi_luc', 5);
  const at = NOW + cost * regenMs;
  assert.equal(store.useItem(G, U, 'hoi_luc', at).status, 'ok');
  assert.equal(willOf(store.getCultivator(G, U), at).now, 50);
  assert.equal(store.useItem(G, U, 'hoi_luc', at).status, 'ok');
  assert.equal(store.useItem(G, U, 'hoi_luc', at).status, 'useless'); // đang đầy
  store.roam(G, U, at);
  assert.equal(store.useItem(G, U, 'hoi_luc', at).status, 'ok');
  store.roam(G, U, at);
  assert.equal(pillsPerDay, 3);
  assert.equal(store.useItem(G, U, 'hoi_luc', at).status, 'limit');
  assert.equal(willOf(store.getCultivator(G, U), at + 90 * DAY).now, will);
});

test('lịch luyện tự diễn ra khi chat hoặc treo voice, vẫn tốn tinh lực, không còn lệnh', async () => {
  const { store, features, sent, dice, press } = make();
  const { chance, cost, will } = config.journey;
  const now = () => willOf(store.getCultivator(G, U), NOW).now;
  assert.ok(!commandData.some(({ name }) => name === 'lichluyen'));
  store.getCultivator(G, U);
  assert.equal(store.wander(G, U, 'chat', NOW), null); // xúc xắc 0,5: không đi
  assert.equal(now(), will);
  dice.next = [chance.chat - 0.01, 0.2];
  assert.equal(store.wander(G, U, 'chat', NOW).event, 'stones');
  assert.equal(now(), will - cost);
  dice.next = [chance.voice, 0.2];
  assert.equal(store.wander(G, U, 'voice', NOW), null);

  store.setChannel(G, 'bot');
  const real = store.wander;
  const sources = [];
  store.wander = (guild, user, source, at) => {
    sources.push(source);
    dice.next = [0, 0.2];
    return real(guild, user, source, at);
  };
  const trips = () => sent.filter(({ body }) => body?.includes('Lịch luyện')).map(({ path }) => path);
  await features.chatted(G, U, 'c', NOW);
  await features.chatted(G, U, 'c', NOW + 1); // tin không được tính linh khí thì không đi
  await features.idled(G, [{ id: U, rate: 1 }], NOW);
  assert.deepEqual(sources, ['chat', 'voice']);
  assert.deepEqual(trips(), ['/channels/c/messages', '/channels/bot/messages']);
  assert.match(sent.find(({ body }) => body?.includes('Lịch luyện')).body, /linh thạch.*Tinh lực.*tốn 10/);
  assert.match(await press(U, `lich:go:${U}`), /tự diễn ra/);
});

test('gặp yêu thú: đủ sức thì tự đánh, không thì tự trốn, trốn hụt thì bị đánh trước', () => {
  const { store, dice } = make();
  store.getCultivator(G, U);
  dice.value = 0.2;
  dice.next = [0.7]; // gặp yêu thú thường
  const { points } = store.getMember(G, U);
  const won = store.roam(G, U, NOW);
  assert.deepEqual([won.event, won.kind, won.win, won.caught], ['beast', 'thuong', true, undefined]);
  assert.ok(store.getMember(G, U).points > points);
  dice.next = [0.7, 0.99, 0.2]; // Yêu Vương, trốn thoát
  const fled = store.roam(G, U, NOW);
  assert.deepEqual([fled.kind, fled.fled, fled.win], ['boss', true, undefined]);
  dice.next = [0.7, 0.99, 0.99]; // trốn không thoát
  const caught = store.roam(G, U, NOW);
  assert.deepEqual([caught.kind, caught.caught, caught.win], ['boss', true, false]);
});

test('lịch luyện thua không mất đồ, chỉ mất thêm tinh lực và mòn trang bị', async () => {
  const { store, dice, features, sent, charm } = make();
  const { cost, lostWill, gearWearLost } = config.journey;
  store.adjust(G, U, 100_000);
  for (const item of ['truc_co', 'ho_than']) store.buy(G, U, item, 1);
  store.buyGear(G, U, 'mu');
  store.chat(G, U, NOW);
  dice.next = [0.9]; // tập kích
  dice.value = 0.2;
  assert.equal(store.roam(G, U, NOW).event, 'ambush');
  charm(U, 'phu_boss', 2);

  dice.value = 0.05; // thua chắc Yêu Vương, và đủ thấp để tự đi khi chat
  const state = () => {
    const { worn, loose } = store.gear(G, U);
    return { bag: store.bag(G, U).map(({ item, count }) => [item, count]), worn: worn.map(({ id }) => id), loose: loose.length, points: store.getMember(G, U).points };
  };
  const before = state();
  const armor = () => store.gear(G, U).worn.find(({ slot }) => slot === 'ao').durability;
  const [durability, used] = [armor(), store.getCultivator(G, U).will_used];
  assert.equal(store.roam(G, U, NOW).win, false); // Yêu Vương
  assert.deepEqual(state(), before);
  assert.equal(store.getCultivator(G, U).will_used, used + cost + lostWill);
  assert.equal(armor(), durability - gearWearLost);

  await features.chatted(G, U, 'c', NOW + MINUTE);
  assert.match(sent.at(-1).body, /Thất bại.*mất thêm 15 tinh lực/);
});

test('bị đánh trước chỉ chậm một lượt, vẫn thắng được yêu thú thường', () => {
  const store = openStore(':memory:');
  const person = fighter(store.getCultivator(G, U), NOW);
  let wins = 0;
  for (let i = 0; i < 500; i += 1) {
    const enemy = monster(store.getCultivator(G, U), 'thuong', Math.random);
    enemy.attack *= config.journey.ambushAttack;
    wins += fight({ ...person, delay: 1 }, enemy, Math.random).win ? 1 : 0;
  }
  assert.ok(wins > 450, String(wins));
});

test('đan dụ yêu phải lắp vào ô mới dùng được, gọi đúng loại', async () => {
  const { store, press, dice, hunt } = make();
  store.adjust(G, U, 5000);
  store.buy(G, U, 'phu_tinhanh', 8);
  assert.match(await press(U, 'gear:wear', ['lure:phu_tinhanh']), /Đã lắp 5/);
  assert.equal(store.loadLure(G, U, 'phu_tinhanh').status, 'full');
  assert.equal(store.gear(G, U).used, 3); // đan đã lắp không chiếm chỗ
  assert.equal(store.roam(G, U, NOW).kind, 'tinhanh');
  assert.equal(store.getCultivator(G, U).lure_count, 4);
  store.buy(G, U, 'phu_thuong', 2);
  assert.equal(store.loadLure(G, U, 'phu_thuong').count, 2); // đổi loại thì loại cũ về túi
  assert.equal(store.bag(G, U).find(({ item }) => item === 'phu_tinhanh').count, 7);
  assert.equal(LURES[store.getCultivator(G, U).lure], 'phu_thuong');
  assert.equal(store.loadLure(G, U, 'truc_co').status, 'none');
  dice.value = 0.2;
  assert.equal(hunt('khac').win, true);
});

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
  assert.equal(store.buy(G, U, 'phu_thuong', 41), 'full');
  assert.equal(store.buy(G, U, 'phu_thuong', 40), 'ok');
  assert.match(await press(U, 'shop:more:phu_thuong:1'), /Túi không đủ chỗ/);
  assert.equal(store.buyGear(G, U, 'mu').status, 'full');
  assert.equal(store.takeOff(G, U, 'nhan').status, 'full');
  assert.equal(capacityOf(store.getCultivator(G, U)), 40);
  give(store, U, 'dia_mach');
  assert.ok(!store.bag(G, U).some(({ item }) => item === 'dia_mach'));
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

/** Cho đủ nguyên liệu luyện một món. */
function stock(db, target) {
  for (const [item, count] of Object.entries(planOf(target).items)) {
    db.prepare('INSERT INTO inventory VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET count = excluded.count').run(G, U, item, count);
  }
}

test('luyện khí: cần khí phổ, phẩm, nguyên liệu; ra đồ đúng món, hỏng thì mất nguyên liệu', async () => {
  const { store, db, dice, run, press, features, sent } = make();
  const go = (target, at = NOW) => store.forge(G, U, target, at, 'c').status;
  for (const bad of ['constructor', 'ao@9', 'ao@x', 'ao@', 'ao@01', 'kiem', undefined]) assert.equal(go(bad), 'none');
  assert.equal(go('dao_kim_0'), 'none'); // chưa có khí phổ
  assert.equal(go('kiem_kim_0'), 'items');
  assert.equal(go('kiem_kim_9'), 'level');
  stock(db, 'kiem_kim_0');
  const { endsAt } = store.forge(G, U, 'kiem_kim_0', NOW, 'c');
  assert.equal(endsAt, NOW + planOf('kiem_kim_0').minutes * MINUTE);
  assert.deepEqual([store.bag(G, U), willOf(store.getCultivator(G, U), NOW).now], [[], 95]);
  assert.equal(store.brew(G, U, 'tu_khi', 1, NOW).status, 'busy'); // chung một lò
  dice.next = [0, 0.7]; // thành công, Hoàng phẩm
  await features.tick(endsAt);
  assert.match(sent.at(-1).body, /Bạch Kim|Tinh Cương Kiếm.*Pháp khí Hoàng phẩm/);
  const [sword] = store.gear(G, U).loose;
  assert.deepEqual([sword.model, sword.grade, sword.spirit, store.getCultivator(G, U).forge_exp], ['kiem_kim_0', 1, 0, planOf('kiem_kim_0').exp]);
  const before = fighter(store.getCultivator(G, U), NOW);
  assert.equal(store.wearGear(G, U, sword.id).status, 'ok');
  const after = fighter(store.getCultivator(G, U), NOW);
  assert.ok(after.attack > before.attack && after.crit > before.crit);

  stock(db, 'ao@0');
  const next = store.forge(G, U, 'ao@0', endsAt).endsAt;
  dice.next = [0.99]; // hỏng
  assert.equal(store.finishCrafts(next)[0].result.piece, null);
  assert.deepEqual([store.bag(G, U), store.gear(G, U).loose.length], [[], 0]);

  assert.match(await run(U, 'luyenkhi'), /Luyện khí sư phẩm 1\/9.*Phàm Thiết Kiếm.*luyenkhi:go:kiem:0:vo/);
  assert.match(await press(U, 'luyenkhi:he:kiem:5:vo', ['hoa']), /Phần Tâm Kiếm.*Pháp bảo.*Sinh linh tính/);
  assert.match(await press(U, 'luyenkhi:loai:kiem:12:vo', ['ao']), /Vải Thô Y/); // cảnh giới không hợp thì về phẩm đầu
  assert.match(await press(U, 'luyenkhi:loai:kiem:0:vo', ['dd_hien_vien']), /Hiên Viên Kiếm.*độc bản.*Thánh Đạo Kiếm Ý.*Chưa có khí phổ/);
  assert.match(await press(U, 'luyenkhi:go:dao:0:vo'), /chưa có khí phổ/);
  for (const bad of ['luyenkhi:go:x:99:y', 'luyenkhi:page:99', 'luyenkhi:page:-1', 'luyenkhi:go']) await press(U, bad);
});

/** Đặt số vật phẩm trong túi. */
function put(db, items) {
  for (const [item, count] of Object.entries(items)) {
    db.prepare('INSERT INTO inventory VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET count = excluded.count').run(G, U, item, count);
  }
}
const bagged = (store) => Object.fromEntries(store.bag(G, U).map(({ item, count }) => [item, count]));

test('khoáng phẩm chất và phụ trợ: chọn khoáng nào dùng trước, dễ thành, đồ ra lò có cấp', async () => {
  const { store, db, dice, press } = make();
  store.getCultivator(G, U);
  put(db, { huyen_thiet: 6, tinh_thiet: 2, tinh_thiet_q2: 2, tinh_thiet_q4: 3, thach_kim: 1, thach_kim_q4: 1, than_hanh: 1 });
  assert.equal(store.forge(G, U, 'kiem_kim_0', NOW, 'c', aidBit('ho_lo_phu')).status, 'aid');
  assert.match(await press(U, 'luyenkhi:he:kiem:0:vo:0', ['kim']), /7\/3 .*Dùng khoáng phẩm thấp trước/);
  const page = await press(U, 'luyenkhi:phu:kiem:0:kim:0', ['cao', 'than_hanh']);
  assert.match(page, /phẩm cao trước: \+9% thành công, tinh luyện 3, -30% thời gian/);
  const picks = RICH | aidBit('than_hanh');
  assert.ok(page.includes(`luyenkhi:go:kiem:0:kim:${picks}`));
  const { endsAt } = store.forge(G, U, 'kiem_kim_0', NOW, 'c', picks);
  assert.equal(endsAt, NOW + Math.round(planOf('kiem_kim_0').minutes * 0.7 * MINUTE));
  assert.deepEqual(bagged(store), { huyen_thiet: 3, tinh_thiet: 2, tinh_thiet_q2: 2, thach_kim: 1 });
  dice.next = [0.93, 0.99]; // 85% thì hỏng, khoáng cực phẩm thành 94%
  const [{ result }] = store.finishCrafts(endsAt);
  assert.equal(result.piece.level, 3);
  assert.equal(store.gear(G, U).loose[0].level, 3);

  // Mặc định dùng phẩm thấp trước. Hộ Lô Phù giữ lại 70% khi hỏng, đúng phẩm đã bỏ vào.
  put(db, { ho_lo_phu: 1 });
  const next = store.forge(G, U, 'kiem_kim_0', endsAt, 'c', aidBit('ho_lo_phu')).endsAt;
  assert.deepEqual(bagged(store), { tinh_thiet_q2: 1 });
  dice.next = [0.99];
  assert.deepEqual(store.finishCrafts(next)[0].result.back, { huyen_thiet: 2, tinh_thiet: 1, tinh_thiet_q2: 1, thach_kim: 1 });
  assert.deepEqual(bagged(store), { huyen_thiet: 2, tinh_thiet: 1, tinh_thiet_q2: 2, thach_kim: 1 });
  const cuc = (edge) => oreWeights(edge)[3][1] / oreWeights(edge).reduce((sum, [, weight]) => sum + weight, 0);
  assert.ok(cuc(12) > cuc(0) * 2);
});

test('luyện đồ dùng, trận bàn và Phích Lịch Châu', async () => {
  const { store, db, dice, features, sent, press, run, hunt } = make();
  store.getCultivator(G, U);
  assert.equal(store.forge(G, U, 'dia_hoa_tinh', NOW, 'c').status, 'none');
  db.prepare("INSERT INTO blueprints VALUES (?, ?, 'dia_hoa_tinh', 0)").run(G, U);
  put(db, planOf('dia_hoa_tinh').items);
  const { endsAt } = store.forge(G, U, 'dia_hoa_tinh', NOW, 'c');
  assert.match(await press(U, 'luyenkhi:loai:kiem:12:hoa:0', ['dia_hoa_tinh']), /Lò đang luyện.*Địa Hỏa Tinh ×2.*mỗi lần luyện/);
  dice.next = [0];
  await features.tick(endsAt);
  assert.match(sent.at(-1).body, /Ra lò \*\*🔥 Địa Hỏa Tinh ×2/);
  assert.deepEqual(bagged(store), { dia_hoa_tinh: 2 });

  put(db, { tran_tu_linh: 1, tran_sat: 1, phich_lich: 1 });
  const chat = (at) => store.idle(G, U, 1, at).amount;
  const plain = chat(NOW);
  const now = Date.now();
  assert.match(await press(U, 'bag:use', ['tran_tu_linh']), /Đã dùng .*Tụ Linh Trận Bàn/);
  assert.match(await press(U, 'bag:use', ['tran_sat']), /Đang có trận pháp vận hành/);
  assert.equal(chat(now + MINUTE), Math.round(plain * 1.3));
  assert.match(await run(U, 'hoso'), /Tụ Linh Trận Bàn hết/);
  const later = now + 5 * 3_600_000;
  assert.equal(chat(later), plain);
  const before = fighter(store.getCultivator(G, U), later).attack;
  assert.equal(store.useItem(G, U, 'tran_sat', later).status, 'ok');
  assert.ok(fighter(store.getCultivator(G, U), later).attack > before);

  assert.equal(hunt(U, 'thuong').bombed, false);
  assert.equal(hunt(U, 'tinhanh', NOW + DAY).bombed, true);
  assert.equal(bagged(store).phich_lich, undefined);
});

test('kho khoáng: bán theo phẩm, phân giải nhiều món, không động tới đồ đang mặc', async () => {
  const { store, db, press, run, sent } = make();
  const worn = store.gear(G, U).worn[0].id;
  put(db, { tinh_kim_q3: 2 });
  assert.match(await run(U, 'tuido'), /Khoáng thạch ×\*\*2/);
  const { points } = store.getMember(G, U);
  assert.match(await press(U, 'luyenkhi:ban:0', ['tinh_kim_q3']), /Đã bán 2 .*Thái Ất Tinh Kim thượng phẩm/);
  assert.equal(store.getMember(G, U).points, points + 2 * 4 * ITEMS.tinh_kim.sell);
  await press(U, 'luyenkhi:ban:0', ['yeu_dan']);

  const add = (slot, grade, level, model) =>
    db.prepare('INSERT INTO gear (guild_id, user_id, slot, grade, level, durability, model) VALUES (?, ?, ?, ?, ?, 9, ?) RETURNING id').get(G, U, slot, grade, level, model).id;
  const ids = [add('mu', 0, 2, null), add('vu_khi', 1, 0, 'kiem_loi_5')].map(String);
  assert.match(await press(U, 'luyenkhi:tan', [...ids, String(worn), '999']), /Đã phân giải.*Nón Lá \+2.*Lôi Đình Kiếm/);
  // Nón: 3 x 0,4 + (1 + 2) x 0,5 = 3. Kiếm hạng Pháp bảo: 8 x 0,4 = 3.
  assert.equal(bagged(store).huyen_thiet, 6);
  const count = (base) => oreKeys(base).reduce((sum, key) => sum + (bagged(store)[key] ?? 0), 0);
  assert.deepEqual(['tinh_thiet', 'huyen_ngoc', 'thach_loi', 'long_lan'].map(count), [1, 1, 1, 0]);
  assert.deepEqual([store.gear(G, U).loose.length, store.gear(G, U).worn.length], [0, 2]);
  assert.match(await press(U, 'luyenkhi:tan', ids), /Không còn món này/);

  for (let i = 0; i < 30; i += 1) add('ao', 0, 0, null);
  store.bag = () => Object.keys(ITEMS).map((item) => ({ item, count: 9999 }));
  await press(U, 'luyenkhi:kho');
  const { data } = JSON.parse(sent.at(-1).body);
  assert.ok(data.components.length <= 5 && data.embeds[0].description.length < 4096);
  const menus = data.components.map(({ components: [first] }) => first.options).filter(Boolean);
  assert.ok(menus.every((options) => options.length <= 25));
  assert.equal(menus.slice(0, 3).flat().length, ORES.length * 4);
  await press(U, 'luyenkhi:ve');
});

test('lò đang cháy của bản trước vẫn mở được sau khi thêm cột', () => {
  const folder = mkdtempSync(join(tmpdir(), 'lo-'));
  const file = join(folder, 'bot.db');
  try {
    openStore(file).close();
    const old = new DatabaseSync(file);
    old.exec(`ALTER TABLE furnaces DROP COLUMN extra;
      INSERT INTO furnaces VALUES ('g', 'u', 'khi', 'ao@0', 1, 'c', 0, 1)`);
    old.close();
    const next = openStore(file);
    assert.equal(next.finishCrafts(NOW)[0].result.exp > 0, true);
    next.close();
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('trang luyện khí: mọi khí phổ nằm trong giới hạn của Discord', async () => {
  const { store, press, sent } = make();
  const person = store.getCultivator(G, U);
  store.bag = () => Object.keys(ITEMS).map((item) => ({ item, count: 9999 }));
  const picks = AIDS.reduce((sum, key) => sum | aidBit(key), RICH);
  store.blueprints = () => ({ row: { ...person, forge_exp: 900 }, known: new Map(BLUEPRINTS.map((key) => [key, 34])) });
  for (const key of BLUEPRINTS) {
    await press(U, `luyenkhi:loai:kiem:12:loi:${picks}`, [key]);
    const { data } = JSON.parse(sent.at(-1).body);
    assert.ok(data.components.length <= 5 && data.embeds[0].description.length < 4096, key);
    assert.doesNotMatch(data.embeds[0].description, /undefined|NaN/);
    const ids = data.components.flatMap(({ components }) => components.map(({ custom_id: id }) => id));
    assert.equal(new Set(ids).size, ids.length);
    for (const { components: [menu] } of data.components) {
      for (const { label, description } of menu.options ?? []) assert.ok(label.length <= 100 && description.length <= 100);
      assert.ok((menu.options?.length ?? 0) <= 25);
    }
  }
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

test('độ khó yêu thú: thường dễ, tinh anh ngang sức, boss khó', () => {
  const rate = (kind) => {
    const store = openStore(':memory:');
    const { lure } = config.journey.kinds[kind];
    let wins = 0;
    for (let i = 0; i < 800; i += 1) {
      store.adjust(G, `u${i}`, ITEMS[lure].price);
      store.buy(G, `u${i}`, lure, 1);
      store.loadLure(G, `u${i}`, lure);
      wins += store.roam(G, `u${i}`, NOW).win ? 1 : 0;
    }
    return wins / 800;
  };
  const [normal, elite, boss] = ['thuong', 'tinhanh', 'boss'].map(rate);
  assert.ok(normal > 0.95 && elite > 0.25 && elite < 0.8 && boss < 0.1, JSON.stringify({ normal, elite, boss }));
  const strong = { hp: 5000, attack: 500, defense: 400, crit: 0 };
  assert.equal(fight(strong, { hp: 500, attack: 60, defense: 40, crit: 0 }, () => 0.9).win, true);
});

test('tỉ thí: chỉ người được mời nhận, mỗi cặp tính một trận mỗi ngày', async () => {
  const { store, run, press, sent } = make();
  const invite = async (from, to) => /pk:yes:([\w:]+)/.exec(await run(from, 'tithi', { doithu: to }))[1];
  assert.match(await run('a', 'tithi', { doithu: 'a' }), /thành viên khác/);
  const id = await invite('a', 'b');
  assert.match(await press('c', `pk:yes:${id}`), /không dành cho bạn/);
  assert.match(await press('a', `pk:yes:${id}`), /không dành cho bạn/);
  await press('b', `pk:yes:${id}`);
  await new Promise((resolve) => void setTimeout(resolve, 20)); // trận đấu chiếu nền
  const shown = sent.filter(({ method }) => method === 'PATCH').map(({ body }) => body);
  assert.ok(shown.length >= 2 && shown.length <= config.pk.frames + 1);
  const turns = shown.join('').match(/\*\*(\d+)\.\*\*/g).map((text) => Number(/\d+/.exec(text)[0]));
  assert.deepEqual(turns, turns.map((_, index) => index + 1)); // đủ mọi lượt, đúng thứ tự
  assert.match(shown.at(-1), /chiến thắng.*3 danh vọng/);
  assert.ok(shown.slice(0, -1).every((body) => !body.includes('chiến thắng')));
  const winner = store.getCultivator(G, 'a').pk_wins ? 'a' : 'b';
  assert.match(shown.at(-1), new RegExp(`<@${winner}> chiến thắng`));
  assert.match(await press('b', `pk:yes:${id}`), /vừa tỉ thí xong/);
  const scores = () => ['a', 'b'].map((user) => store.getCultivator(G, user).danh_vong).sort();
  assert.deepEqual(scores(), [1, 3]);
  assert.deepEqual(['a', 'b'].map((user) => store.getCultivator(G, user).tam_tinh).sort(), [1, 3]);
  assert.equal(store.spar(G, 'b', 'a', Date.now() + config.pk.waitMs).counted, false); // đổi chiều vẫn là một cặp
  assert.deepEqual(scores(), [1, 3]);
  assert.equal(store.spar(G, 'a', 'b', Date.now() + 2 * DAY).counted, true);
  assert.match(await press('b', `pk:no:${await invite('a', 'b')}`), /đã từ chối/);
  assert.match(await press('b', 'pk:yes:a:b:1'), /hết hạn/);
});

test('tỉ thí: không thưởng linh thạch, chỉ tăng thuần thục; đặt cược thì người thắng lấy hết', async () => {
  const { store, run, press } = make();
  const points = () => ['a', 'b'].map((user) => store.getMember(G, user).points);
  const exp = () => ['a', 'b'].map((user) => store.getCultivator(G, user).technique_exp).sort((x, y) => x - y);
  store.spar(G, 'a', 'b', NOW);
  assert.deepEqual(points(), [0, 0]);
  assert.deepEqual(exp(), [config.pk.loseExp, config.pk.winExp]);

  // Người mời thiếu linh thạch, rồi người nhận thiếu: không ai mất gì.
  assert.match(await run('a', 'tithi', { doithu: 'b', cuoc: 100 }), /không đủ/);
  store.adjust(G, 'a', 150);
  const text = await run('a', 'tithi', { doithu: 'b', cuoc: 100 });
  assert.match(text, /Mỗi bên cược \*\*100 linh thạch/);
  assert.match(text, /Tỉ lệ thắng ước tính: <@a> \*\*khoảng \d+%\*\*, <@b> \*\*khoảng \d+%/);
  assert.doesNotMatch(await run('a', 'tithi', { doithu: 'b' }), /Tỉ lệ thắng/);
  const [, id] = /pk:yes:([\w:]+)/.exec(text);
  assert.match(await press('b', `pk:yes:${id}`), /<@b> không đủ/);
  assert.deepEqual(points(), [150, 0]);
  store.adjust(G, 'b', 100);
  const winsBefore = store.getCultivator(G, 'a').pk_wins;
  await press('b', `pk:yes:${id}`);
  const won = store.getCultivator(G, 'a').pk_wins > winsBefore;
  assert.deepEqual(points(), won ? [250, 0] : [50, 200]);

  // Cược vẫn tính khi trận đó không còn tăng điểm.
  const total = points();
  store.adjust(G, 'a', 10);
  store.adjust(G, 'b', 10);
  const again = store.spar(G, 'a', 'b', Date.now() + config.pk.waitMs, 10);
  assert.equal(again.counted, false);
  assert.deepEqual(points(), total.map((value, index) => value + 10 + (again.win === (index === 0) ? 10 : -10)));
});

test('tỉ thí: tỉ lệ thắng ước tính theo sức mạnh, không tốn đan', () => {
  const { store, ascend } = make();
  for (const user of ['a', 'b', 'manh']) store.idle(G, user, 1, NOW);
  ascend('manh', 3);
  store.adjust(G, 'a', 1000);
  store.buy(G, 'a', 'hoi_linh', 1);
  const bag = store.bag(G, 'a');
  const even = store.sparOdds(G, 'a', 'b', NOW);
  assert.ok(even > 0.25 && even < 0.85, String(even));
  assert.equal(store.sparOdds(G, 'manh', 'a', NOW), 1);
  assert.deepEqual(store.bag(G, 'a'), bag);
  assert.deepEqual([0, 0.02, 0.5, 0.74, 0.99, 1].map(oddsText), ['dưới 5%', 'dưới 5%', 'khoảng 50%', 'khoảng 75%', 'trên 95%', 'trên 95%']);
});

test('tỉ thí: mỗi người chỉ được thưởng vài trận mỗi ngày', () => {
  const { store } = make();
  const { perDay, waitMs } = config.pk;
  const stats = () => {
    const { danh_vong: fame, tam_tinh: mind } = store.getCultivator(G, U);
    return [fame, mind, store.getMember(G, U).points];
  };
  for (let i = 0; i < perDay; i += 1) assert.equal(store.spar(G, U, `ban${i}`, NOW + i * waitMs).paid[0], true);
  const before = stats();
  const extra = store.spar(G, U, 'moi', NOW + perDay * waitMs);
  assert.deepEqual([extra.counted, extra.paid], [true, [false, true]]); // đối thủ còn lượt thì vẫn được thưởng
  assert.deepEqual(stats(), before);
  assert.ok(store.getCultivator(G, 'moi').danh_vong > 0);
  assert.equal(store.spar(G, U, 'moi', NOW + DAY).paid[0], true);
});

test('đan tăng linh khí có giới hạn mỗi ngày, mua cần đủ linh thạch', () => {
  const { store } = make();
  assert.equal(store.buy(G, U, 'tu_khi', 1), 'poor');
  store.adjust(G, U, 3000);
  assert.equal(store.buy(G, U, 'tu_khi', 11), 'poor');
  assert.equal(store.buy(G, U, 'tu_khi', 10), 'ok');
  for (let i = 0; i < config.pillsPerDay; i += 1) assert.equal(store.useItem(G, U, 'tu_khi', NOW).status, 'ok');
  assert.equal(store.useItem(G, U, 'tu_khi', NOW).status, 'limit');
  assert.equal(store.bag(G, U)[0].count, 10 - config.pillsPerDay);
  assert.equal(store.useItem(G, U, 'tu_khi', NOW + 86_400_000).status, 'ok');
  assert.equal(store.useItem(G, U, 'truc_co', NOW).status, 'none');
});

/** Cho một vật phẩm không bán, qua cơ duyên một người nhận. */
function give(store, user, item, count = 1) {
  for (let i = 0; i < count; i += 1) {
    const event = store.addEvent(G, 'c', { item }, NOW);
    store.joinEvent(event.id, G, user, NOW);
    store.settleEvents(event.expiresAt);
  }
}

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

test('nhặt cơ duyên khi chat, tối đa mỗi ngày', () => {
  const { store, dice } = make();
  dice.value = 0;
  let found = 0;
  for (let i = 0; i < 20; i += 1) if (store.chat(G, U, NOW + i * MINUTE).find) found += 1;
  assert.equal(found, config.find.perDay);
  assert.ok(store.bag(G, U).length > 0);
  assert.ok(store.chat(G, U, NOW + 86_400_000).find);
});

test('cơ duyên chung: thả ở kênh đang chat, người đang hoạt động tự tham gia, không ai vào thì tan', async (t) => {
  const { weight } = config.drop;
  config.drop.weight = 1e9; // chắc chắn ra cơ duyên
  t.after(() => void (config.drop.weight = weight));
  const { store, features, sent, press } = make();
  store.setChannel(G, 'bot');
  for (const name of ['next_heaven', 'next_npc']) store.setOption(G, name, NOW + 10_000 * DAY); // chỉ thử sự kiện nhóm
  await features.chatted(G, U, 'chat', NOW); // chỉ hẹn giờ
  assert.equal(sent.length, 0);
  const later = Date.now() + config.world.maxWaitMs;
  await features.chatted(G, U, 'chat', later);
  const [message] = sent;
  assert.equal(message.path, '/channels/chat/messages');
  const customId = /drop:join:[\w-]+/.exec(message.body)[0];
  assert.match(message.body, /Đã tham gia \(1\): <@u>/);
  assert.match(await press(U, customId), /đã tham gia rồi/i);
  assert.match(await press('a', customId), /Đã tham gia \(2\): <@u>, <@a>/);
  assert.match(await press('a', customId), /đã tham gia rồi/);
  assert.match(await press('b', customId), /Đã tham gia \(3\)/);
  assert.equal(store.getMember(G, 'a').points, 0); // chưa hết giờ thì chưa chia
  const end = features.nextDeadline();
  await features.tick(end - 1);
  assert.equal(store.getMember(G, 'a').points, 0);
  await features.tick(end);
  assert.deepEqual([sent.at(-1).method, sent.at(-1).path], ['PATCH', '/channels/chat/messages/m1']);
  assert.match(sent.at(-1).body, /chia theo khí vận/);
  const sum = () => [U, 'a', 'b'].reduce((all, user) => all + store.getMember(G, user).points, 0);
  const total = sum();
  assert.equal(total, 300); // xúc xắc 0,5 giữa 100 và 500
  await features.tick(end + 1);
  assert.equal(sum(), total);
  assert.match(await press('c', customId), /đã kết thúc/);

  await features.idled(G, [{ id: U, rate: 1 }], later + config.world.maxWaitMs); // treo voice thì thả ở kênh bot
  await features.tick(features.nextDeadline());
  assert.match(sent.at(-1).path, /^\/channels\/bot\/messages\/m/);
  assert.match(sent.at(-1).body, /<@u>: \*\*300\*\*/);

  const empty = store.addEvent(G, 'bot', { points: 100 }, later + 10 * config.world.maxWaitMs);
  await features.tick(empty.expiresAt);
  assert.match(sent.at(-1).body, /tan biến/);
  assert.equal(features.nextDeadline(), Infinity);
});

test('nhặt đồ báo ở kênh đang chat, lên tầng báo ở kênh bot, chat cấm gửi thì chuyển về kênh bot', async () => {
  const { store, features, sent, dice, blocked } = make();
  store.setChannel(G, 'bot');
  store.getCultivator(G, U);
  store.setOption(G, 'next_drop', NOW + 1000 * DAY); // không để sự kiện nhóm chen vào
  const lucky = () => { dice.next = [0.5, 0, 0.9]; }; // nhặt được linh thạch
  lucky();
  await features.chatted(G, U, 'chat', NOW);
  assert.deepEqual(sent.map(({ path }) => path), ['/channels/chat/messages']);
  assert.match(sent[0].body, /gặp cơ duyên/);
  blocked.add('/channels/chat/messages');
  lucky();
  await features.chatted(G, U, 'chat', NOW + MINUTE);
  assert.equal(sent.at(-1).path, '/channels/bot/messages');
  sent.length = 0;
  for (let i = 2; sent.length === 0 && i < 1000; i += 1) await features.chatted(G, U, 'chat', NOW + i * MINUTE);
  assert.equal(sent[0].path, '/channels/bot/messages');
  assert.match(sent[0].body, /Luyện Khí tầng 4/);
});

test('có kênh thông báo: sự kiện và lên tầng báo ở đó, đồ nhặt được vẫn ở kênh đang chat', async () => {
  const { store, features, sent, dice, blocked } = make();
  store.setChannel(G, 'bot');
  store.setOption(G, 'notice_channel', 'thien-dao');
  store.getCultivator(G, U);
  await features.chatted(G, U, 'chat', NOW); // chỉ hẹn giờ
  const later = Date.now() + config.world.maxWaitMs;
  await features.chatted(G, U, 'chat', later);
  assert.equal(sent[0].path, '/channels/thien-dao/messages');
  assert.match(sent[0].body, /drop:join/);
  await features.tick(features.nextDeadline());
  assert.match(sent.at(-1).path, /^\/channels\/thien-dao\/messages\/m/);

  store.setOption(G, 'next_drop', later + 1000 * DAY);
  dice.next = [0.5, 0, 0.5];
  await features.chatted(G, U, 'chat', later + MINUTE);
  assert.equal(sent.at(-1).path, '/channels/chat/messages');
  sent.length = 0;
  for (let i = 2; sent.length === 0 && i < 1000; i += 1) await features.chatted(G, U, 'chat', later + i * MINUTE);
  assert.equal(sent[0].path, '/channels/thien-dao/messages');
  assert.match(sent[0].body, /Luyện Khí tầng 4/);

  blocked.add('/channels/thien-dao/messages'); // không gửi được thì về kênh bot
  sent.length = 0;
  for (let i = 1000; sent.length === 0 && i < 9000; i += 1) await features.chatted(G, U, 'chat', later + i * MINUTE);
  assert.equal(sent[0].path, '/channels/bot/messages');
});

test('lệnh: cửa hàng, túi đồ, đột phá, báo tin và gán role', async () => {
  const { store, fill, quest, supply, run, press, roles } = make();
  assert.match(await run(U, 'cuahang'), /Trúc Cơ Đan/);
  assert.match(await press(U, 'shop:buy', ['truc_co']), /Không đủ linh thạch/);
  assert.match(await press(U, 'shop:buy', ['yeu_dan']), /không bán/);
  assert.match(await press(U, 'shop:buy', ['constructor']), /không bán/);
  store.adjust(G, U, 5000);
  assert.match(await press(U, 'shop:more:tu_khi:5'), /Đã mua \*\*5 /);
  assert.match(await press(U, 'shop:more:tu_khi:-5'), /không bán/);
  assert.match(await press(U, 'shop:buy', ['truc_co']), /Đã mua/);
  assert.match(await press(U, 'bag:use', ['tu_khi']), /20\.000 linh khí/);
  assert.doesNotMatch(await run(U, 'dotpha'), /"disabled":false/);
  assert.match(await press(U, 'dotpha:go:nhan'), /chưa đủ điều kiện/);
  supply();
  fill();
  quest();
  assert.match(await run(U, 'dotpha'), /"disabled":false/);
  const done = await press(U, 'dotpha:go:nhan');
  assert.match(done, /Thành công/);
  assert.match(done, /channels\/c\/messages.*Thiên địa dị tượng/);
  assert.equal(roles.at(-1).realm, 1);
  assert.match(await run(U, 'hoso'), /Trúc Cơ tầng/);
  assert.match(await run(U, 'top', { loai: 'canhgioi' }), /<@u>: Trúc Cơ/);
  assert.match(await run(U, 'top', { loai: 'linhthach' }), /linh thạch/);
  assert.match(await press(U, 'hoso:canhgioi'), /👉 \*\*Trúc Cơ/);
  assert.match(await press(U, 'hoso:chiso'), /còn lại: \*\*3\*\*/);
});

test('bán vật phẩm nhặt được và đan thừa, vứt đồ thì hỏi lại', async () => {
  const { store, press, dice } = make();
  // 0: nhặt được; 0: ra vật phẩm; 0,8 rơi vào nhóm linh thảo
  store.getCultivator(G, U);
  dice.next = [0.5, 0, 0, 0, 0.7];
  const { find } = store.chat(G, U, NOW);
  assert.deepEqual(find.items.map(({ item }) => item), ['linh_thao']);
  assert.match(await press(U, 'bag:sell', ['linh_thao']), /được \*\*80 linh thạch/);
  assert.match(await press(U, 'bag:sell', ['linh_thao']), /không còn món này/);
  store.adjust(G, U, 500);
  store.buy(G, U, 'truc_co', 1);
  assert.match(await press(U, 'bag:sell', ['truc_co']), /được \*\*50 linh thạch/);
  assert.equal(store.bag(G, U).length, 0);

  store.adjust(G, U, 2000);
  store.buy(G, U, 'pha_chuong', 2);
  const { points } = store.getMember(G, U);
  assert.match(await press(U, 'bag:drop'), /bag:pick/);
  assert.match(await press(U, 'bag:pick', ['pha_chuong']), /Vứt hết \*\*2 .*bag:toss:pha_chuong/);
  assert.equal(store.bag(G, U)[0].count, 2); // chưa xác nhận thì còn nguyên
  assert.match(await press(U, 'bag:toss:pha_chuong'), /Đã vứt 2/);
  assert.deepEqual([store.bag(G, U).length, store.getMember(G, U).points], [0, points]);
  assert.match(await press(U, 'bag:toss:pha_chuong'), /không còn món này/);
  assert.match(await press(U, 'bag:back'), /Túi trống/);
});

test('mọi món nằm được trong túi đều bán được, đan phẩm cao được giá hơn', () => {
  for (const [key, { auto, sell, price }] of Object.entries(ITEMS)) {
    assert.ok(sell > 0 || auto, key);
    if (price && sell) assert.ok(sell < price, key);
  }
  assert.ok(ITEMS.pha_chuong_p9.sell > ITEMS.pha_chuong.sell);
});

test('tự điểm danh lần đầu trong ngày khi chat, treo voice, vào máy chủ hoặc dùng bot, không còn lệnh', async () => {
  const { store, features, sent, run, press, roles } = make({ autoCheckIn: true });
  store.setOption(G, 'next_drop', NOW + 1000 * DAY);
  store.setChannel(G, 'bot');
  assert.ok(!commandData.some(({ name }) => name === 'diemdanh'));
  const news = () => sent.filter(({ body }) => body?.includes('tự động điểm danh'));
  await features.chatted(G, U, 'c', NOW);
  assert.match(news()[0].body, /<@u> tự động điểm danh, nhận \*\*100 linh thạch\*\* và \*\*[\d.]+ linh khí/);
  assert.equal(news()[0].path, '/channels/c/messages');
  assert.equal(roles.length, 1);
  await features.chatted(G, U, 'c', NOW + MINUTE);
  await features.idled(G, [{ id: U, rate: 1 }], NOW + 2 * MINUTE);
  assert.equal(news().length, 1); // mỗi ngày một lần
  await features.idled(G, [{ id: U, rate: 1 }], NOW + DAY);
  assert.equal(store.getMember(G, U).streak, 2);
  assert.equal(news()[1].path, '/channels/bot/messages');

  await features.joined(G, 'Test', { id: 'moi' }, NOW);
  await features.joined(G, 'Test', { id: 'may', bot: true }, NOW);
  assert.deepEqual(['moi', 'may'].map((id) => store.getMember(G, id).streak), [1, 0]);

  // Dùng lệnh hoặc nút: được trả lời trước, số linh thạch đã gồm điểm danh.
  assert.match(await run('lenh', 'top', { loai: 'linhthach' }), /callback.*<@lenh>: 1\d\d linh thạch.*tự động điểm danh/s);
  assert.match(await press('nut', 'hoso:chiso'), /tự động điểm danh/);
  assert.doesNotMatch(await press('nut', 'hoso:chiso'), /tự động điểm danh/);
});

test('mở dữ liệu của bản cũ: giữ linh thạch và chuỗi, tu luyện từ đầu', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bot-'));
  try {
    const path = join(dir, 'bot.db');
    const old = new DatabaseSync(path);
    old.exec(`
      CREATE TABLE members (guild_id TEXT NOT NULL, user_id TEXT NOT NULL, xp INTEGER NOT NULL DEFAULT 0,
        points INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0), streak INTEGER NOT NULL DEFAULT 0,
        last_day TEXT NOT NULL DEFAULT '', last_message_at INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (guild_id, user_id));
      INSERT INTO members VALUES ('g', 'u', 99999, 1234, 9, '2026-01-01', 0);
    `);
    old.close();
    const store = openStore(path);
    assert.deepEqual({ ...store.getMember(G, U) }, { points: 1234, streak: 9, last_day: '2026-01-01' });
    const person = store.getCultivator(G, U);
    assert.deepEqual([person.realm, person.qi, person.best_tier], [0, 0, 1]);
    store.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('bảng tu luyện của bản trước được thêm cột mới, giữ tu vi', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bot-'));
  try {
    const path = join(dir, 'bot.db');
    openStore(path).close();
    const old = new DatabaseSync(path);
    const columns = old.prepare("SELECT name FROM pragma_table_info('cultivators')").all().map(({ name }) => name);
    for (const name of columns.slice(columns.indexOf('finds_today') + 1)) old.exec(`ALTER TABLE cultivators DROP COLUMN ${name}`);
    old.exec("INSERT INTO cultivators (guild_id, user_id, realm, qi, root) VALUES ('g', 'u', 2, 777, 1)");
    const oldTier = (tier) => Math.round(50_000 * config.realm.growth ** 3 * (1 + config.realm.tierStep * (tier - 1)));
    const oldFull = Array.from({ length: 12 }, (_, index) => oldTier(index + 1)).reduce((sum, cost) => sum + cost, 0);
    const insert = old.prepare("INSERT INTO cultivators (guild_id, user_id, realm, qi, root) VALUES ('g', ?, 3, ?, 1)");
    for (const [name, qi] of [['full', oldFull], ['edge', oldTier(1)], ['zero', 0]]) insert.run(name, qi);
    old.close();
    const store = openStore(path);
    const person = store.getCultivator(G, U);
    assert.deepEqual([person.realm, person.dao_hp, person.quest_pk, person.root, person.technique], [2, 0, 0, 1, 'dan_khi']);
    assert.ok(person.qi >= 777 * config.realm.oldQiRate && person.qi < 777 * config.realm.oldQiRate + 30);
    assert.ok(person.elements && person.physique);
    // Viên mãn và đầu tầng theo thang cũ vẫn giữ nguyên.
    assert.equal(tierFromQi(3, store.getCultivator(G, 'full').qi).full, true);
    assert.equal(tierFromQi(3, store.getCultivator(G, 'edge').qi).tier, 2);
    assert.equal(store.getCultivator(G, 'zero').qi, 0);
    store.close();
    const again = openStore(path); // mở lần nữa không thêm cột trùng, không nhân linh khí lần nữa
    assert.equal(again.getCultivator(G, U).qi, person.qi);
    again.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('dữ liệu lệnh nằm trong giới hạn của Discord', () => {
  const names = commandData.map(({ name }) => name);
  assert.equal(new Set(names).size, names.length);
  const check = ({ name, description, options = [], choices = [] }) => {
    assert.match(name, /^[a-z0-9-]{1,32}$/);
    assert.ok(description.length <= 100, description);
    assert.ok(choices.length <= 25 && options.length <= 25);
    for (const choice of choices) assert.ok(choice.name.length <= 100);
    const optional = options.findIndex((item) => !item.required);
    if (optional >= 0) assert.ok(options.slice(optional).every((item) => !item.required));
    options.forEach(check);
  };
  [...commandData, ...settingsSubcommands].forEach(check);
});

test('chia thưởng: tổng luôn khớp, trọng số cao được nhiều hơn', () => {
  assert.deepEqual(split(100, [1, 1, 1]).reduce((sum, part) => sum + part), 100);
  assert.deepEqual(split(1, [1, 5]), [0, 1]);
  const parts = split(997, [1, 2, 3.7]);
  assert.equal(parts.reduce((sum, part) => sum + part), 997);
  assert.ok(parts[0] < parts[1] && parts[1] < parts[2]);
  assert.ok(split(5, [1000, 1]).every((part) => part >= 1));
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

test('khắc hệ gây thêm sát thương, kỹ năng tung ra theo hồi chiêu', () => {
  const body = { hp: 1000, attack: 60, defense: 40, crit: 0 };
  const hit = (from, to) => fight({ ...body, element: from }, { ...body, element: to }, () => 0.2).log[0].damage;
  assert.ok(hit('kim', 'moc') > hit('kim', 'hoa'));
  const { log } = fight({ ...body, skills: [{ name: 'Thử', power: 2, cooldown: 3 }] }, body, () => 0.2);
  const mine = log.filter(({ side }) => side === 0);
  assert.deepEqual(mine.slice(0, 6).map(({ skill }) => skill), [null, null, 'Thử', null, null, 'Thử']);
});

test('vật phẩm tự dùng khi nhận: Linh Khí Châu, Bí Tịch, Thanh Tâm Đan', async () => {
  const { store, features, dice, press } = make();
  const drop = async (item, user = U) => {
    const event = store.addEvent(G, 'c', { item }, Date.now());
    store.joinEvent(event.id, G, user, Date.now());
    return store.settleEvents(event.expiresAt)[0].shares[0].items[0];
  };
  assert.equal((await drop('linh_chau')).grant.amount, 30_000);
  const { learned } = await drop('bi_tich');
  assert.ok(TECHNIQUES[learned.technique] && !learned.known);
  assert.equal((await drop('bi_tich')).learned.known, true); // cùng xúc xắc nên trùng, thành thuần thục
  assert.equal(store.techniques(G, U).known.find(({ key }) => key === learned.technique).exp, config.technique.bookExp);
  assert.equal((await drop('thanh_tam')).used, false);
  assert.match(await press(U, 'bag:use', ['thanh_tam']), /không có trạng thái xấu/);
  assert.deepEqual(store.bag(G, U).map(({ item }) => item), ['thanh_tam']);
  dice.next = [];
  assert.equal(features.nextDeadline(), Infinity);
});

test('kiếp nạn: miễn cho người mới, có giới hạn mỗi ngày, Hộ Thân Phù chặn được, Thanh Tâm Đan giải', () => {
  const { store, dice, fill, earn } = make();
  // xúc xắc của một tin nhắn: linh khí, cơ duyên, kiếp nạn, loại, mức mất
  const chat = (at, ...next) => {
    dice.next = [0.5, 0.9, 0, ...next];
    const result = store.chat(G, U, at);
    dice.next = [];
    return result;
  };
  store.getCultivator(G, U);
  assert.equal(chat(NOW).woe, null);
  fill();
  const full = store.getCultivator(G, U).qi;
  store.adjust(G, U, 5000);
  store.buy(G, U, 'ho_than', 1);
  assert.deepEqual(chat(NOW + MINUTE, 0).woe, { kind: 'tau_hoa', blocked: true });
  const hit = chat(NOW + 2 * MINUTE, 0, 0.99);
  assert.ok(hit.woe.lost > realmCost(0) * 0.029);
  assert.equal(hit.after.full, false);
  const row = store.getCultivator(G, U);
  assert.deepEqual([row.realm, row.qi < full], [0, true]);
  assert.ok(chat(NOW + 3 * MINUTE, 0.5).woe.until > NOW); // tâm ma
  const weak = store.getCultivator(G, U);
  assert.ok(fighter(weak, NOW).attack < fighter({ ...weak, debuff_combat: 0 }, NOW).attack);
  assert.equal(chat(NOW + 4 * MINUTE, 0.5).woe.kind, 'tam_ma');
  assert.equal(chat(NOW + 5 * MINUTE, 0, 0.99).woe, null); // đủ 4 lần trong ngày
  const slow = store.idle(G, U, 1, NOW + 5 * MINUTE).amount;
  store.buy(G, U, 'thanh_tam', 1);
  assert.equal(store.useItem(G, U, 'thanh_tam', NOW + 5 * MINUTE).status, 'ok');
  assert.ok(store.idle(G, U, 1, NOW + 5 * MINUTE).amount > slow);
  // Hôm nay mới nhận một tin nhắn thì chỉ mất theo phần đã nhận.
  const first = chat(NOW + DAY, 0, 0.99);
  assert.ok(first.woe.lost > 0);
  assert.equal(first.woe.lost, Math.round(first.amount * config.woe.maxLostEarned));
  earn();
  assert.ok(chat(NOW + DAY + MINUTE, 0, 0.99).woe.lost > realmCost(0) * 0.029);
  const { lost } = chat(NOW + DAY + 2 * MINUTE, 0, 0.99).woe;
  assert.ok(lost < realmCost(0) * 0.029); // chạm giới hạn 5% mỗi ngày
  assert.equal(store.getCultivator(G, U).lost_today, Math.round(realmCost(0) * config.woe.maxLostShare));
});

test('bí cảnh: người mạnh được nhiều hơn, tổng khớp, càng đông thưởng càng cao', () => {
  const { store, dice, fill, supply, quest, go } = make();
  supply();
  fill();
  quest();
  go(); // U lên Trúc Cơ
  const event = store.addEvent(G, 'c', { kind: 'secretRealm' }, NOW + DAY);
  const before = store.getMember(G, U).points;
  for (const user of [U, 'v', 'v']) store.joinEvent(event.id, G, user, NOW + DAY);
  dice.value = 0.9;
  const [result] = store.settleEvents(event.expiresAt);
  assert.ok([0.5, 1, 1.5].includes(result.rate));
  assert.equal(result.shares.reduce((sum, { points }) => sum + points, 0), Math.round(event.points * result.rate * crowdRate(2)));
  assert.ok(result.shares[0].points > result.shares[1].points);
  assert.equal(store.getMember(G, U).points, before + result.shares[0].points + result.shares[0].grant.reward);
  assert.deepEqual(store.settleEvents(event.expiresAt), []);

  const alone = store.addEvent(G, 'c', { kind: 'secretRealm' }, NOW + 2 * DAY);
  store.joinEvent(alone.id, G, 'v', NOW + 2 * DAY);
  const crowded = store.addEvent(G, 'c', { kind: 'secretRealm' }, NOW + 2 * DAY);
  for (let i = 0; i < 6; i += 1) store.joinEvent(crowded.id, G, `x${i}`, NOW + 2 * DAY);
  dice.value = 0.5;
  const rates = Object.fromEntries(store.settleEvents(NOW + 3 * DAY).map(({ event: { id }, rate }) => [id, rate]));
  assert.equal(rates[crowded.id], 1.5);
  assert.ok(rates[alone.id] < 1.5);
});

test('yêu thú tập kích: người đang hoạt động tự ra đánh, thắng chia Yêu Đan, thua thì mất linh khí', async () => {
  const { store, features, sent, fill, dice, earn } = make();
  fill();
  const at = NOW + DAY;
  store.idle(G, U, 1, at);
  earn();
  const raid = () => store.addEvent(G, 'c', { kind: 'raid' }, at);
  const qi = () => store.getCultivator(G, U).qi;
  let before = qi();
  const lost = raid();
  assert.deepEqual(lost.members, [U]);
  store.setEventMessage(lost.id, 'c', 'm9');
  dice.value = 0; // nhóm phát huy kém nhất
  await features.tick(lost.expiresAt);
  dice.value = 0.5;
  assert.match(sent.at(-1).body, /Thất thủ.*<@u>: mất/);
  const gain = speed(store.getCultivator(G, U), at) * worldRate(store.getWorld(G).level);
  assert.equal(before - qi(), Math.round(Math.round(lost.qi * config.raid.lostShare) * gain));

  const won = raid();
  for (const user of [U, 'a', 'b', 'c']) store.joinEvent(won.id, G, user, at);
  before = qi();
  const [result] = store.settleEvents(won.expiresAt);
  assert.equal(result.win, true);
  assert.equal(result.shares.flatMap(({ items }) => items).length, 2);
  assert.ok(qi() > before);
  assert.equal(store.getCultivator(G, U).realm, 0);
});

test('cơ duyên khi chat: người gặp nhận trọn linh thạch, không chia cho người đang hoạt động', async () => {
  const { store, features, sent, dice } = make();
  for (const user of ['a', 'b']) store.idle(G, user, 1, NOW - MINUTE);
  store.getCultivator(G, U);
  dice.next = [0.5, 0, 0.9, 0.5];
  await features.chatted(G, U, 'chat', NOW);
  const { points } = store.getMember(G, U);
  assert.ok(points >= config.find.minPoints && points <= config.find.maxPoints);
  for (const user of ['a', 'b']) assert.equal(store.getMember(G, user).points, 0);
  const { body } = sent.find((message) => /gặp cơ duyên/.test(message.body));
  assert.match(body, new RegExp(`<@u> gặp cơ duyên, nhặt được \\*\\*${points} linh thạch`));
  assert.doesNotMatch(body, /chia/);
});

test('tốc đánh cho đúng tỉ lệ số đòn, cộng thêm có giới hạn', () => {
  const body = { hp: 1e6, attack: 1, defense: 1, crit: 0 };
  const { log } = fight({ ...body, haste: 120 }, body, () => 0.5);
  const count = (side) => log.filter((turn) => turn.side === side).length;
  assert.ok(Math.abs(count(0) / count(1) - 1.2) < 0.06, `${count(0)}/${count(1)}`);

  const { store } = make();
  const person = store.getCultivator(G, U);
  assert.equal(fighter(person, NOW).haste, 100);
  assert.equal(Math.round(fighter({ ...person, physique: 'loi_dinh' }, NOW).haste), 110);
  assert.ok(fighter({ ...person, passives: Array(40).fill('hoa_tam') }, NOW).haste <= 100 + config.combat.maxHaste);
});

test('hiệu ứng kỹ năng: xuyên thủ, hồi máu, khiên, làm chậm, thiêu đốt cộng dồn', () => {
  const body = { hp: 10_000, attack: 100, defense: 100, crit: 0 };
  const cast = (effect, other = body) => fight({ ...body, skills: [{ name: 'Thử', power: 1, cooldown: 1, ...effect }] }, other, () => 0.5).log;
  assert.ok(cast({ pierce: 0.5 })[0].damage > cast({})[0].damage);
  assert.ok(cast({ heal: 0.001 }).some(({ healed }) => healed === 10));
  const shielded = cast({ shield: 0.001 });
  assert.equal(shielded[1].left[0], 10_000 - (shielded[1].damage - 10));
  const turns = (log) => log.filter(({ side }) => side === 1).length;
  assert.ok(turns(cast({ slow: 0.5 })) < turns(cast({})));
  const burns = cast({ burn: 0.1 }).filter(({ side }) => side === 1).map(({ burned }) => burned);
  assert.deepEqual(burns.slice(0, 4), [10, 20, 30, 30]);
  const last = cast({ burn: 5 }, { ...body, hp: 200 }).at(-1);
  assert.deepEqual([last.damage, last.left[1]], [0, 0]);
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

/** Đặt sẵn cơ duyên cho một người bằng cách vượt bí cảnh, với xúc xắc luôn trúng. */
function offerFor({ store, dice }, user, now) {
  dice.value = 0;
  const event = store.addEvent(G, 'c', { kind: 'secretRealm' }, now);
  store.joinEvent(event.id, G, user, now);
  const { offer } = store.settleEvents(event.expiresAt)[0].shares[0];
  dice.value = 0.5;
  return { offer, at: event.expiresAt };
}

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

test('cân bằng: mọi cặp hệ thắng nhau trong khoảng 40-60%', () => {
  let seed = 7;
  const random = () => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed / 2_147_483_647;
  };
  const { store } = make();
  const person = store.getCultivator(G, U);
  const kits = Object.fromEntries(
    ['kim', 'moc', 'thuy', 'hoa', 'tho', null].map((element) => {
      const keys = Object.keys(SKILLS).filter((key) => SKILLS[key].element === element);
      const pickType = (type) => keys.filter((key) => SKILLS[key].type === type).at(-1);
      return [element ?? 'vo', { main: [pickType('main')], full: ['main', 'sub', 'ultimate'].map(pickType), passives: keys.filter(isPassive) }];
    }),
  );
  const build = (kit, full) => ({
    ...fighter({ ...person, passives: full ? kit.passives : [] }, NOW),
    element: null, // khắc hệ được đo riêng
    skills: (full ? kit.full : kit.main).map((key) => skillAt(key, 1)),
  });
  for (const full of [false, true]) {
    for (const [a, first] of Object.entries(kits)) {
      for (const [b, second] of Object.entries(kits)) {
        if (a >= b) continue;
        let wins = 0;
        for (let i = 0; i < 3000; i += 1) wins += Number(fight(build(first, full), build(second, full), random).win);
        const rate = wins / 3000;
        assert.ok(rate > 0.39 && rate < 0.61, `${a} - ${b} (${full ? 'đủ bộ' : 'chính'}): ${rate}`);
      }
    }
  }
});

test('sự kiện: ai hoạt động trong lúc mở cũng được tính, người đã nghỉ thì không', () => {
  const { store } = make();
  store.idle(G, 'truoc', 1, NOW - MINUTE);
  store.idle(G, 'nghi', 1, NOW - config.world.activeMs - MINUTE);
  const event = store.addEvent(G, 'c', { points: 300 }, NOW);
  assert.deepEqual(event.members, ['truoc']);
  store.idle(G, 'sau', 1, NOW + MINUTE);
  const [{ shares }] = store.settleEvents(event.expiresAt);
  assert.deepEqual(shares.map(({ userId }) => userId), ['truoc', 'sau']);
});

test('động phủ, thí luyện: mỗi người tự thử, thất bại mất ít linh khí, người mới được miễn', async () => {
  const { store, features, sent, fill, dice, earn } = make();
  fill();
  const at = NOW + DAY;
  store.idle(G, U, 1, at);
  store.idle(G, 'moi', 1, at);
  earn();
  for (const kind of ['cave', 'trial']) {
    const event = store.addEvent(G, 'c', { kind }, at);
    const qi = store.getCultivator(G, U).qi;
    dice.value = 0.99;
    const [{ shares, fails }] = store.settleEvents(event.expiresAt);
    dice.value = 0.5;
    assert.deepEqual(shares, []);
    assert.deepEqual(new Map(fails.map(({ userId, lost }) => [userId, lost])), new Map([[U, qi - store.getCultivator(G, U).qi], ['moi', 0]]));
    assert.ok(qi > store.getCultivator(G, U).qi);
  }
  const cave = store.addEvent(G, 'c', { kind: 'cave' }, at);
  store.setEventMessage(cave.id, 'c', 'm9');
  await features.tick(cave.expiresAt);
  const result = sent.find(({ method }) => method === 'PATCH').body;
  assert.match(result, /\*\*2\*\* người thành công/);
  assert.match(result, /✅ <@u>: \*\*100\*\* linh thạch, 1 /);

  const trial = store.addEvent(G, 'c', { kind: 'trial' }, at);
  dice.value = 0;
  const won = store.settleEvents(trial.expiresAt)[0].shares.find(({ userId }) => userId === U);
  assert.ok(won.qi > 0 && won.points > 0);
  assert.ok(Object.hasOwn(config.trial.loot, won.items[0].item));
});

test('sự kiện nhóm: linh khí tăng theo tốc độ và cảnh giới người nhận', () => {
  const { store, dice, ascend } = make();
  const at = NOW + DAY;
  for (const user of [U, 'cao']) store.idle(G, user, 1, at);
  ascend('cao', 4);
  for (const kind of ['mentor', 'trial', 'secretRealm', 'raid']) {
    const event = store.addEvent(G, 'c', { kind }, at);
    dice.value = kind === 'raid' || kind === 'secretRealm' ? 0.5 : 0;
    const [{ shares }] = store.settleEvents(event.expiresAt);
    dice.value = 0.5;
    // Phần gốc sau khi bỏ hệ số: thử thách thì ai cũng như nhau, chia nhóm thì tổng bằng linh khí của sự kiện.
    const parts = shares.map(({ userId, qi }) => {
      const person = store.getCultivator(G, userId);
      return qi / speed(person, at) / worldRate(store.getWorld(G).level) / config.world.realmQi ** person.realm;
    });
    assert.equal(parts.length, 2, kind);
    const near = (value, wanted) => assert.ok(Math.abs(value - wanted) < 2, `${kind}: ${value} ${wanted}`);
    if (kind === 'mentor' || kind === 'trial') parts.forEach((part) => near(part, event.qi));
    else near(parts[0] + parts[1], event.qi * crowdRate(2));
  }
});

test('sự kiện nhóm: độ khó tính theo nhóm lúc kết thúc, người vào sau không làm chắc thắng', () => {
  const { store, dice } = make();
  store.idle(G, U, 1, NOW);
  const event = store.addEvent(G, 'c', { kind: 'raid' }, NOW);
  const { event: joined, members } = store.joinEvent(event.id, G, 'v', NOW);
  assert.equal(members.length, 2);
  assert.ok(joined.power > event.power * 1.5);
  dice.value = 0; // nhóm phát huy kém nhất
  assert.equal(store.settleEvents(event.expiresAt)[0].win, false);
});

test('sự kiện nhóm: càng đông thì quỹ càng lớn nhưng không vượt số người', () => {
  assert.equal(crowdRate(0), 1);
  assert.equal(crowdRate(1), 1);
  for (const count of [2, 5, 20]) assert.ok(crowdRate(count) > crowdRate(count - 1) && crowdRate(count) < count);
});

test('sự kiện nhóm: chốt muộn không tính người chỉ hoạt động sau khi đã đóng', () => {
  const { store } = make();
  store.idle(G, 'trong', 1, NOW);
  const event = store.addEvent(G, 'c', { points: 300 }, NOW);
  store.idle(G, 'trong', 1, event.expiresAt + MINUTE); // hoạt động lại vẫn giữ chỗ
  store.idle(G, 'sau', 1, event.expiresAt + MINUTE);
  const [{ shares }] = store.settleEvents(event.expiresAt + 2 * MINUTE);
  assert.deepEqual(shares.map(({ userId }) => userId), ['trong']);
});

test('thua tập kích: không mất linh khí thì không tốn Hộ Thân Phù', () => {
  const { store, db, dice, fill, earn } = make();
  fill();
  const count = () => db.prepare("SELECT count FROM inventory WHERE user_id = ? AND item = 'ho_than'").get(U).count;
  db.prepare("INSERT INTO inventory (guild_id, user_id, item, count) VALUES (?, ?, 'ho_than', 1)").run(G, U);
  const lose = () => {
    const event = store.addEvent(G, 'c', { kind: 'raid' }, NOW);
    store.joinEvent(event.id, G, U, NOW);
    dice.value = 0;
    const [{ victims }] = store.settleEvents(event.expiresAt);
    dice.value = 0.5;
    return victims.find(({ userId }) => userId === U);
  };
  db.prepare('UPDATE cultivators SET earned_today = 0 WHERE user_id = ?').run(U);
  assert.deepEqual(lose(), { userId: U, lost: 0 });
  assert.equal(count(), 1);
  earn();
  assert.deepEqual(lose(), { userId: U, lost: 0, blocked: true });
  assert.equal(count(), 0);
});

test('tỉ lệ thành công tăng theo chỉ số và có giới hạn', () => {
  const { store } = make();
  const person = store.getCultivator(G, U);
  for (const kind of TRIAL_KINDS) {
    const { chance, stat, statChance, maxChance } = config[kind];
    const base = trialChance({ ...person, [stat]: 0 }, kind);
    assert.equal(base, chance);
    assert.ok(Math.abs(trialChance({ ...person, [stat]: 5 }, kind) - chance - 5 * statChance) < 1e-9);
    assert.equal(trialChance({ ...person, [stat]: 1000 }, kind), maxChance);
  }
});

/** Cho một người vượt qua sự kiện `kind`, trả về đề nghị nhận được. */
function pass({ store, dice }, kind, user, now) {
  const event = store.addEvent(G, 'c', { kind }, now);
  store.joinEvent(event.id, G, user, now);
  dice.value = 0;
  const [result] = store.settleEvents(event.expiresAt);
  dice.value = 0.5;
  return result.shares.find(({ userId }) => userId === user).offer;
}

test('truyền thừa: chọn một trong ba công pháp, hết giờ thì tự nhận cái đầu', async () => {
  const bot = make();
  const { store, press, features, sent } = bot;
  store.setChannel(G, 'bot');
  const knows = (user, key) => store.techniques(G, user).known.some((one) => one.key === key);
  const offer = pass(bot, 'legacy', 'a', Date.now());
  assert.equal(new Set(offer.value).size, 3);
  assert.match(await press('a', 'hoso:thechat'), new RegExp(`offer:yes:${offer.id}:2`));
  assert.match(await press('b', `offer:yes:${offer.id}:1`), /không dành cho bạn/);
  assert.match(await press('a', `offer:yes:${offer.id}:9`), /đã được chọn/);
  assert.match(await press('a', `offer:yes:${offer.id}:1`), /lĩnh ngộ công pháp/);
  assert.deepEqual(offer.value.map((key) => knows('a', key)), [false, true, false]);
  assert.match(await press('a', `offer:yes:${offer.id}:0`), /đã được chọn/);

  const late = pass(bot, 'legacy', 'b', NOW);
  pass(bot, 'body', 'c', NOW + 3 * DAY); // dọn đề nghị cũ không được làm mất truyền thừa
  assert.equal(features.nextDeadline(), late.expires_at);
  await features.tick(late.expires_at);
  assert.ok(knows('b', late.value[0]));
  assert.match(sent.at(-1).body, /<@b> chưa chọn truyền thừa nên tự động lĩnh ngộ/);
  assert.equal(features.nextDeadline(), Infinity);
});

test('tẩy thể: chọn một trong ba thể chất hoặc giữ cũ', async () => {
  const bot = make();
  const { store, press } = bot;
  const offer = pass(bot, 'body', 'a', Date.now());
  assert.equal(new Set(offer.value).size, 3);
  assert.match(await press('a', 'hoso:thechat'), /giữ thể chất cũ/);
  assert.match(await press('a', `offer:yes:${offer.id}:2`), /dung hợp thành công/);
  assert.equal(store.getCultivator(G, 'a').physique, offer.value[2]);
  const refused = pass(bot, 'body', 'b', Date.now());
  assert.match(await press('b', `offer:no:${refused.id}`), /từ bỏ/);
  assert.equal(store.getCultivator(G, 'b').physique, 'pham');
});

test('trang thể chất không vượt giới hạn hàng nút của Discord khi có nhiều cơ duyên', async () => {
  const bot = make();
  for (const kind of ['legacy', 'legacy', 'legacy', 'body', 'body', 'body']) pass(bot, kind, 'a', Date.now());
  const page = await bot.press('a', 'hoso:thechat');
  const { data } = JSON.parse(page.slice(page.indexOf('{')));
  assert.equal(data.components.length, 5);
});

test('có kênh Thiên Đạo: sự kiện, lên tầng và log đều ở đó, kênh bot không bị bot tự đăng gì', async () => {
  const { store, features, sent, blocked, run } = make();
  store.setChannel(G, 'dong-phu');
  store.setOption(G, 'notice_channel', 'cu');
  store.setOption(G, 'heaven_channel', 'troi');
  store.getCultivator(G, U);
  for (let i = 0; i < 600; i += 1) {
    await features.chatted(G, U, 'dong-phu', NOW + i * MINUTE);
    await features.tick(NOW + i * MINUTE);
  }
  const all = sent.map(({ body }) => body).join('\n');
  assert.match(all, /drop:join/);
  assert.match(all, /Luyện Khí tầng 4/);
  assert.deepEqual([...new Set(sent.map(({ path }) => path.split('/')[2]))], ['troi']);
  assert.match(await run(U, 'taixiu', { cua: 'tai', cuoc: 10 }), /^\/interactions\//); // game trả lời ngay tại chỗ gọi lệnh

  blocked.add('/channels/troi/messages'); // không gửi được vào Thiên Đạo thì không mất tin
  sent.length = 0;
  store.setOption(G, 'next_drop', NOW);
  await features.chatted(G, U, 'chat', Date.now() + DAY);
  assert.ok(sent.some(({ path, body }) => path === '/channels/cu/messages' && body.includes('join')));
});

test('cơ duyên riêng: nhặt nhiều vật phẩm một lần, gặp đại năng được linh khí', async () => {
  const { store, features, sent, dice } = make();
  store.getCultivator(G, U);
  dice.next = [0.5, 0, 0, 0.99, 0.7, 0.7, 0.7]; // linh khí, gặp, vật phẩm, 3 món
  await features.chatted(G, U, 'c', NOW);
  assert.equal(store.bag(G, U).reduce((sum, { count }) => sum + count, 0), 3);
  assert.match(sent.find(({ body }) => /gặp cơ duyên/.test(body)).body, /(Linh Thảo.*){3}/);

  const { qi } = store.getCultivator(G, U);
  dice.next = [0.5, 0, 0.5, 0];
  const result = store.chat(G, U, NOW + MINUTE);
  assert.equal(result.find.master, config.masters[0].name);
  assert.equal(store.getCultivator(G, U).qi, qi + result.amount + result.find.grant.amount);
  assert.ok(result.find.grant.amount >= config.masters[0].qi);
});

test('vận rủi: bị cướp linh thạch, bị đánh, bị sét đánh, Hộ Thân Phù đều chặn được', async () => {
  const { store, features, sent, dice, fill, earn } = make();
  fill();
  store.settleWorlds(NOW); // phát thưởng cấp thế giới trước, để không lẫn vào số linh thạch
  store.adjust(G, U, 1000 - store.getMember(G, U).points);
  const chat = async (at, kind) => {
    const kinds = Object.entries(config.woe.kinds);
    const index = kinds.findIndex(([key]) => key === kind);
    const total = kinds.reduce((sum, [, weight]) => sum + weight, 0);
    dice.next = [0.5, 0.9, 0, (kinds.slice(0, index).reduce((sum, [, weight]) => sum + weight, 0) + 1) / total];
    await features.chatted(G, U, 'c', at);
    dice.next = [];
    return sent.map(({ body }) => body).join('\n');
  };
  const day = NOW + DAY;
  assert.match(await chat(day, 'cuop'), /cướp mất \*\*50\*\* linh thạch/);
  assert.equal(store.getMember(G, U).points, 950);

  const armor = () => store.gear(G, U).worn.find(({ slot }) => slot === 'ao').durability;
  const [worn, will] = [armor(), willOf(store.getCultivator(G, U), day).now];
  assert.match(await chat(day + MINUTE, 'bi_danh'), /bị đánh một trận, mất \*\*15\*\* tinh lực/);
  assert.equal(armor(), worn - config.woe.wear);
  assert.ok(willOf(store.getCultivator(G, U), day + MINUTE).now <= will - config.woe.beatenWill);

  earn();
  const { lost_today: before } = store.getCultivator(G, U);
  assert.match(await chat(day + 2 * MINUTE, 'set_danh'), /sét đánh trúng/);
  assert.equal(store.getCultivator(G, U).lost_today - before, Math.round(realmCost(0) * config.woe.strikeShare));

  store.buy(G, U, 'ho_than', 1);
  const { points } = store.getMember(G, U);
  assert.match(await chat(day + 3 * MINUTE, 'cuop'), /bình an vô sự/);
  assert.equal(store.getMember(G, U).points, points);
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

test('đại năng giảng đạo: ngộ ra được linh khí, không ngộ thì không mất gì', () => {
  const { store, dice } = make();
  store.idle(G, U, 1, NOW);
  const run = (value) => {
    const event = store.addEvent(G, 'c', { kind: 'mentor' }, NOW);
    dice.value = value;
    const [result] = store.settleEvents(event.expiresAt);
    dice.value = 0.5;
    return result;
  };
  const { qi } = store.getCultivator(G, U);
  assert.deepEqual(run(0.99).fails, [{ userId: U, lost: 0 }]);
  assert.equal(store.getCultivator(G, U).qi, qi);
  const [share] = run(0).shares;
  assert.ok(share.qi >= config.mentor.minQi);
  assert.equal(store.getCultivator(G, U).qi, qi + share.qi);
});
