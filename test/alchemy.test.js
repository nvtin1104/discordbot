import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { openStore } from '../src/node/db.js';
import { FORMULAS, brewChance } from '../src/rules/alchemy.js';
import { fight, fighter } from '../src/rules/combat.js';
import { ITEMS } from '../src/rules/items.js';
import { willOf } from '../src/rules/journey.js';
import { breakthroughChance, quest as questOf } from '../src/rules/realms.js';
import { TECHNIQUES } from '../src/rules/techniques.js';
import { DAY, G, MINUTE, NOW, U, alchemist, brewed, give, make } from './helpers.js';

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

test('đột phá: chỉ mẻ đan đúng loại luyện thành công mới được tính, không tính EXP hay mẻ hỏng', () => {
  const bot = make();
  const { store, db } = bot;
  alchemist(bot, { truc_co: 70 }, config.alchemy.levelExp[2]);
  for (const [item, count] of Object.entries(FORMULAS.truc_co.items)) {
    db.prepare('INSERT INTO inventory VALUES (?, ?, ?, ?)').run(G, U, item, count * 2);
  }
  const hasBrew = () => bot.needs().has.brews;
  assert.equal(hasBrew(), 0); // Đọc/trùng đan phương vẫn có EXP, nhưng chưa luyện thành công.
  assert.equal(brewed(bot, 'truc_co', 1, [0.999]).failed, 1);
  assert.equal(hasBrew(), 0);
  assert.equal(store.getCultivator(G, U).brew_count, 0);
  assert.equal(brewed(bot, 'truc_co', 1, [0, 0.999]).failed, 0);
  assert.equal(hasBrew(), 1);
  assert.equal(store.getCultivator(G, U).brew_count, 1);
  store.repairDatabase(true);
  assert.equal(hasBrew(), 1);
  store.close();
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
  const rare = Object.keys(FORMULAS).filter((key) => FORMULAS[key].rarity === 'pham' && !FORMULAS[key].worldLevel);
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

test('đan tăng linh khí có giới hạn mỗi ngày, mua cần đủ linh thạch', () => {
  const { store } = make();
  assert.equal(store.buy(G, U, 'tu_khi', 1), 'poor');
  store.adjust(G, U, ITEMS.tu_khi.price * 10);
  assert.equal(store.buy(G, U, 'tu_khi', 11), 'poor');
  assert.equal(store.buy(G, U, 'tu_khi', 10), 'ok');
  for (let i = 0; i < config.pillsPerDay; i += 1) assert.equal(store.useItem(G, U, 'tu_khi', NOW).status, 'ok');
  assert.equal(store.useItem(G, U, 'tu_khi', NOW).status, 'limit');
  assert.equal(store.bag(G, U)[0].count, 10 - config.pillsPerDay);
  assert.equal(store.useItem(G, U, 'tu_khi', NOW + 86_400_000).status, 'ok');
  assert.equal(store.useItem(G, U, 'truc_co', NOW).status, 'none');
});
