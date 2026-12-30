import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { TRIAL_KINDS, crowdRate, trialChance } from '../src/rules/events.js';
import { speed } from '../src/rules/realms.js';
import { split } from '../src/rules/share.js';
import { worldRate } from '../src/rules/world.js';
import { DAY, G, MINUTE, NOW, U, make, pass } from './helpers.js';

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

test('chia thưởng: tổng luôn khớp, trọng số cao được nhiều hơn', () => {
  assert.deepEqual(split(100, [1, 1, 1]).reduce((sum, part) => sum + part), 100);
  assert.deepEqual(split(1, [1, 5]), [0, 1]);
  const parts = split(997, [1, 2, 3.7]);
  assert.equal(parts.reduce((sum, part) => sum + part), 997);
  assert.ok(parts[0] < parts[1] && parts[1] < parts[2]);
  assert.ok(split(5, [1000, 1]).every((part) => part >= 1));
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
