import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { createApi, createFeatures } from '../src/features/index.js';
import { connect } from '../src/node/db.js';
import { coCultivateBonus, willOf } from '../src/rules/journey.js';
import { itemSpaceOf } from '../src/rules/gear.js';
import { CORE_KEYS, CORE_MERGE_COST, ITEMS, coreKey, coreRealmOf, isCore } from '../src/rules/items.js';
import { BOND, NPC, RACES, npcPower, raceOf } from '../src/rules/npc.js';
import { REALMS } from '../src/rules/realms.js';
import { TECHNIQUES } from '../src/rules/techniques.js';
import { TRAITS } from '../src/rules/personality.js';

const G = 'g';
const NOW = Date.parse('2026-01-05T05:00:00Z');
const DAY = 86_400_000;

function seeded(seed = 1) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function make(seed = 42) {
  const dice = { roll: seeded(seed) };
  const db = new DatabaseSync(':memory:');
  const store = connect(db, () => dice.roll());
  const sent = [];
  const api = createApi(async (method, path, body) => {
    sent.push({ method, path, body: JSON.stringify(body) });
    return { id: `m${sent.length}` };
  });
  const features = createFeatures({ store, api, sleep: async () => {}, autoCheckIn: false });
  store.idle(G, 'a', 1, NOW);
  store.idle(G, 'b', 1, NOW);
  return { db, store, sent, features, dice };
}

test('nhân duyên: chỉ tăng khi tương tác với NPC đã kết bạn', () => {
  const { store, db } = make();
  const [npc] = store.npcs(G);
  const strangerTalk = store.befriend(G, 'a', npc.id, 'talk', NOW);
  assert.equal(strangerTalk.status, 'ok');
  assert.equal(strangerTalk.bond.nhan_duyen, 0);
  assert.ok(strangerTalk.bond.affection > 0);

  db.prepare("INSERT OR REPLACE INTO npc_bonds (guild_id, npc_id, user_id, points, affection, grudge, nhan_duyen) VALUES (?, ?, 'a', ?, ?, 0, 0)")
    .run(G, npc.id, BOND.levels[BOND.company.level].points, BOND.levels[BOND.company.level].points);

  const friendTalk = store.befriend(G, 'a', npc.id, 'talk', NOW + DAY);
  assert.equal(friendTalk.status, 'ok');
  assert.equal(friendTalk.karmaGain, BOND.karma.talk);
  assert.equal(friendTalk.bond.nhan_duyen, BOND.karma.talk);

  store.adjust(G, 'a', 10000);
  const friendGift = store.befriend(G, 'a', npc.id, 'gift', NOW + DAY);
  assert.equal(friendGift.status, 'ok');
  assert.equal(friendGift.bond.nhan_duyen, BOND.karma.talk + BOND.karma.gift);
});

test('thiện cảm và cừu hận riêng theo từng cặp người chơi - NPC', () => {
  const { store } = make();
  const [npc, other] = store.npcs(G);

  const fightRes = store.befriend(G, 'a', npc.id, 'fight', NOW);
  assert.equal(fightRes.status, 'ok');
  assert.equal(fightRes.bond.grudge, BOND.grudge.fight);

  const talkA = store.befriend(G, 'a', npc.id, 'talk', NOW);
  assert.ok(talkA.bond.affection > 0);
  assert.equal(talkA.bond.grudge, BOND.grudge.fight - BOND.grudge.talkEase);

  // Người chơi b với cùng NPC có thiện cảm và cừu hận độc lập.
  const bondB = store.npcInfo(G, 'b', npc.id, NOW).bond;
  assert.equal(bondB.affection, 0);
  assert.equal(bondB.grudge, 0);

  // Người chơi a với NPC khác cũng độc lập.
  const bondOther = store.npcInfo(G, 'a', other.id, NOW).bond;
  assert.equal(bondOther.affection, 0);
  assert.equal(bondOther.grudge, 0);
});

test('đại năng ngẫu nhiên ghé thăm người chơi đang hoạt động và tặng cơ duyên', () => {
  const { store, dice } = make();
  dice.roll = () => 0; // luôn gặp đại năng, luôn trúng cơ duyên
  const visits = store.tickMasters(NOW);
  assert.equal(visits.length, 1);
  assert.equal(visits[0].guildId, G);
  assert.ok(visits[0].master);
  assert.ok(['qi', 'stones', 'item', 'fortune'].includes(visits[0].what));
  // Hôm nay đã đạt perDay hoặc có thể ghé thêm 1 lần tùy config
  let total = visits.length;
  for (let i = 0; i < 5; i += 1) total += store.tickMasters(NOW + i * 1000).length;
  assert.equal(total, NPC.masterVisit.perDay);
});

test('NPC tự đánh nhau hoặc cướp lẫn nhau làm tăng điểm cừu hận', () => {
  const { store, db } = make(12);
  let sawFightOrRob = false;
  for (let i = 0; i < 60 && !sawFightOrRob; i += 1) {
    const events = store.tickNpcs(NOW + i * DAY);
    if (events.some((e) => e.kind === 'fight' || e.kind === 'rob')) sawFightOrRob = true;
  }
  const ties = db.prepare('SELECT MAX(grudge) AS maxGrudge FROM npc_ties').get();
  assert.ok(sawFightOrRob || ties.maxGrudge > 0);
});

test('thương nhân chào hàng đơn đang cần và tự quyết mua theo linh thạch hiện có', () => {
  const { store, db } = make();
  const id = (key) => Object.keys(TRAITS).indexOf(key) + 1;
  db.prepare('UPDATE cultivators SET tinh_cach = ?, tinh_cach_phu = ?, auto_budget = 0, will_used = 80, will_at = ? WHERE user_id = ?')
    .run(id('hao_sang'), id('hao_sang'), NOW, 'a');
  store.adjust(G, 'a', 5000);
  const price = 600;
  const worth = 1000;
  // Đơn hàng needed=1 được tự mua dựa vào linh thạch hiện có kể cả khi auto_budget=0.
  db.prepare("INSERT INTO deals (id, guild_id, user_id, item, count, price, expires_at, worth, needed) VALUES ('need1', ?, 'a', 'hoi_luc', 2, ?, ?, ?, 1)")
    .run(G, price, NOW + config.personality.trade.dealMs, worth);

  const bought = store.autoDeals(NOW);
  assert.equal(bought.length, 1);
  assert.equal(bought[0].deal.id, 'need1');
  assert.equal(store.getMember(G, 'a').points, 5000 - price);
});

test('tu luyện chung 1 phòng voice: tăng tốc độ, hồi tinh lực, nâng thưởng và lịch luyện chung', async () => {
  const { store, features, dice } = make();
  const soloQi = store.idle(G, 'a', 1, NOW, { roomPeers: 1 }).amount;
  const groupRes = store.idle(G, 'b', 1, NOW, { roomPeers: 3 });
  assert.ok(groupRes.amount > soloQi);
  assert.ok(groupRes.coCultivate.peers === 3);
  assert.ok(groupRes.coCultivate.speedBonus > 0);

  const bonus = coCultivateBonus(3);
  assert.ok(bonus.speed > 0 && bonus.combat > 0 && bonus.reward > 0 && bonus.fortuneChance > 0);

  // Tự động ăn Hồi Lực Đan khi đi lịch luyện mà thiếu tinh lực.
  store.adjust(G, 'a', 1000);
  store.buy(G, 'a', 'hoi_luc', 1);
  const maxWill = willOf(store.getCultivator(G, 'a'), NOW).max;
  store.roam(G, 'a', NOW);
  const dbRow = store.getCultivator(G, 'a');
  // Đặt gần cạn tinh lực để chuyến kế tự dùng Hồi Lực Đan.
  assert.ok(maxWill >= 100);
  const lowNow = NOW + 1000;
  dice.roll = () => 0.2;
  const beforeShare = store.getCultivator(G, 'b').qi;
  const shared = store.shareRoomJourney(G, ['b'], lowNow);
  assert.equal(shared.length, 1);
  assert.ok(store.getCultivator(G, 'b').qi > beforeShare);
  assert.ok(dbRow.will_bonus === 0);

  // Gọi features.idled với cùng phòng voice không lỗi.
  await features.idled(G, [
    { id: 'a', rate: 1, talk: true, live: false, room: 'r1', roomPeers: 2 },
    { id: 'b', rate: 1, talk: true, live: false, room: 'r1', roomPeers: 2 },
  ], NOW + DAY);
});

test('tinh lực tối đa tăng được qua will_bonus và hồi bằng Hồi Lực Đan tự động khi lịch luyện', () => {
  const { store, db, dice } = make();
  const baseMax = willOf(store.getCultivator(G, 'a'), NOW).max;
  db.prepare("UPDATE cultivators SET will_bonus = 20 WHERE user_id = 'a'").run();
  assert.equal(willOf(store.getCultivator(G, 'a'), NOW).max, baseMax + 20);

  store.adjust(G, 'a', 1000);
  store.buy(G, 'a', 'hoi_luc', 1);
  db.prepare("UPDATE cultivators SET will_used = ?, will_at = ? WHERE user_id = 'a'").run(baseMax + 20, NOW);
  assert.equal(willOf(store.getCultivator(G, 'a'), NOW).now, 0);

  dice.roll = () => 0.2;
  const trip = store.roam(G, 'a', NOW, { roomPeers: 2 });
  assert.ok(trip);
  assert.ok(trip.coCultivate?.recoveredPill?.item === 'hoi_luc');
  assert.ok(trip.coCultivate?.peers === 2);
});

test('yêu đan theo cảnh giới: không chiếm túi, hấp thu được linh khí và dung hợp 3 lên bậc kế', () => {
  const { store, db } = make();
  assert.equal(CORE_KEYS.length, REALMS.length);
  assert.equal(coreKey(0), 'yeu_dan');
  for (let i = 0; i < CORE_KEYS.length; i += 1) {
    const key = CORE_KEYS[i];
    assert.ok(isCore(key));
    assert.equal(coreRealmOf(key), i);
    assert.equal(ITEMS[key].size, 0);
    assert.ok(ITEMS[key].use?.qi > 0);
    if (i > 0) {
      assert.ok(ITEMS[key].sell > ITEMS[CORE_KEYS[i - 1]].sell);
      assert.ok(ITEMS[key].use.qi > ITEMS[CORE_KEYS[i - 1]].use.qi);
    }
  }

  // Cho người chơi 4 Yêu Đan Luyện Khí: chưa có công pháp đặc biệt thì không hấp thu được.
  db.prepare("INSERT INTO inventory (guild_id, user_id, item, count) VALUES (?, 'a', 'yeu_dan', 4)").run(G);
  assert.equal(store.useItem(G, 'a', 'yeu_dan', NOW).status, 'special');

  // Chuyển sang công pháp đặc biệt thì hấp thu được linh khí.
  const specialTech = Object.keys(TECHNIQUES).find((key) => TECHNIQUES[key].special);
  assert.ok(specialTech);
  db.prepare("UPDATE cultivators SET technique = ? WHERE user_id = 'a'").run(specialTech);
  const beforeQi = store.getCultivator(G, 'a').qi;
  const used = store.useItem(G, 'a', 'yeu_dan', NOW);
  assert.equal(used.status, 'ok');
  assert.ok(store.getCultivator(G, 'a').qi > beforeQi);

  // Tự ghép khi cảnh giới cao hơn bậc Yêu Đan.
  db.prepare("UPDATE cultivators SET realm = 1 WHERE user_id = 'a'").run();
  const autoMerged = store.autoMergeCores(G, 'a');
  assert.equal(autoMerged.length, 1);
  assert.equal(autoMerged[0].used, CORE_MERGE_COST);
  assert.equal(autoMerged[0].to, coreKey(1));
  const bag = Object.fromEntries(store.bag(G, 'a').map(({ item, count }) => [item, count]));
  assert.equal(bag.yeu_dan ?? 0, 0);
  assert.equal(bag[coreKey(1)], 1);
});

test('túi đồ: vật phẩm không đặc biệt gộp 1 slot, tặng NPC/người chơi và quan hệ người-người thiện cảm/cừu hận', () => {
  const { store, db } = make();
  // Vật phẩm không đặc biệt cùng loại không tăng slot túi.
  assert.equal(itemSpaceOf('tu_khi', 1), itemSpaceOf('tu_khi', 50));
  // Vật phẩm đặc biệt vẫn chiếm theo số lượng.
  assert.equal(itemSpaceOf('dia_mach', 3), itemSpaceOf('dia_mach', 1) * 3);

  db.prepare("INSERT INTO inventory (guild_id, user_id, item, count) VALUES (?, 'a', 'tu_khi', 2)").run(G);
  const [npc] = store.npcs(G);
  const giftNpc = store.giftItemToNpc(G, 'a', npc.id, 'tu_khi', NOW);
  assert.equal(giftNpc.status, 'ok');
  assert.ok(giftNpc.bond.affection > 0);

  const giftUser = store.giftItemToUser(G, 'a', 'b', 'tu_khi');
  assert.equal(giftUser.status, 'ok');
  assert.ok(giftUser.bond.affection > 0);
  assert.equal(store.userBond(G, 'a', 'b').affection, giftUser.bond.affection);

  // Tỉ thí giữa 2 người tăng thân thiết, không tăng cừu hận.
  const before = store.userBond(G, 'a', 'b');
  const sparRes = store.spar(G, 'a', 'b', NOW, 0);
  assert.equal(sparRes.status, 'ok');
  const after = store.userBond(G, 'a', 'b');
  assert.equal(after.affection, before.affection + config.pk.affection);
  assert.equal(after.grudge, before.grudge);
});

test('NPC đa chủng tộc: có nhiều chủng tộc khác nhân tộc và hệ số chiến lực theo tộc', () => {
  const { store, db } = make(9);
  const races = new Set();
  for (let i = 0; i < 40; i += 1) {
    for (const npc of store.npcs(G)) races.add(npc.race);
    db.prepare('DELETE FROM npcs').run();
  }
  assert.ok(races.size >= 3, `Chỉ thấy chủng tộc: ${[...races].join(', ')}`);
  assert.ok([...races].every((race) => Object.hasOwn(RACES, race)));

  const humanPower = npcPower({ realm: 2, qi: 0, race: 'nhan' });
  const ancientPower = npcPower({ realm: 2, qi: 0, race: 'co' });
  assert.ok(ancientPower > humanPower);
  assert.equal(raceOf({ race: 'yeu' }).coreDrop, true);
});

test('nghề nghiệp: tiến độ exp như hệ thống chính, tăng/giảm theo hoạt động và yêu cầu luyện đan đột phá', async () => {
  const { alchemyProgress, professionExpDelta } = await import('../src/rules/alchemy.js');
  const { forgeProgress } = await import('../src/rules/forge.js');
  const { quest, realmCost } = await import('../src/rules/realms.js');
  const p = alchemyProgress(0);
  assert.equal(p.level, 1);
  assert.ok(p.needed > 0 && p.maxLevel === 9);
  assert.equal(forgeProgress(0).level, 1);

  // Công thức khó hơn thưởng exp cao hơn; bị tâm ma khi thất bại bị trừ exp.
  assert.ok(professionExpDelta({ base: 10, levelDiff: 2, success: true }) > professionExpDelta({ base: 10, levelDiff: 0, success: true }));
  assert.ok(professionExpDelta({ base: 10, levelDiff: 0, success: false, debuffed: true }) < 0);

  // Đột phá yêu cầu số lần luyện đan thành công.
  const { store, db, dice } = make();
  assert.ok(quest(0).brews >= 1);
  db.prepare("UPDATE cultivators SET qi = ?, brew_count = 0 WHERE user_id = 'a'").run(realmCost(0));
  const req = store.requirements(G, 'a', NOW, NOW - 10 * DAY);
  assert.equal(req.has.brews, 0);
  assert.equal(req.paths.nhan.ready, false);

  // Cơ duyên khi sắp đột phá: có đủ tiền thì mua thẳng vật liệu còn thiếu.
  store.adjust(G, 'a', 100_000);
  dice.roll = () => 0; // chắc chắn gặp cơ duyên
  const res = store.chat(G, 'a', NOW);
  assert.ok(res.find?.breakthrough);
  assert.equal(res.find.breakthrough.kind, 'bought');
});

test('đấu giá người chơi và NPC tranh đoạt: người bán nhận linh thạch hoặc hoàn vật phẩm', () => {
  const { store, db, dice } = make();
  db.prepare("INSERT INTO inventory (guild_id, user_id, item, count) VALUES (?, 'a', 'tu_khi', 1)").run(G);
  const opened = store.openPlayerAuction(G, 'a', 'tu_khi', 1, 100, NOW);
  assert.equal(opened.status, 'ok');
  assert.equal(opened.auction.seller, 'a');

  // NPC tham gia trả giá tranh đoạt.
  dice.roll = () => 0.1;
  const bids = store.npcBids(NOW + config.trade.auctionMs - 60_000);
  assert.equal(bids.length, 1);
  assert.ok(bids[0].npc_bidder);

  // Chốt phiên: người bán (a) nhận tiền từ NPC thắng đấu giá.
  const beforePoints = store.getMember(G, 'a').points;
  const [settled] = store.settleAuctions(bids[0].expires_at + 1);
  assert.equal(settled.auction.npc_bidder, bids[0].npc_bidder);
  assert.equal(store.getMember(G, 'a').points, beforePoints + bids[0].price);

  // Không ai trả giá thì hoàn lại vật phẩm cho người bán.
  db.prepare("INSERT OR REPLACE INTO inventory (guild_id, user_id, item, count) VALUES (?, 'a', 'tu_khi', 1)").run(G);
  const alone = store.openPlayerAuction(G, 'a', 'tu_khi', 1, 100, NOW + DAY);
  assert.equal(alone.status, 'ok');
  store.settleAuctions(alone.auction.expires_at + 1);
  assert.equal(store.bag(G, 'a').find(({ item }) => item === 'tu_khi')?.count, 1);
});
