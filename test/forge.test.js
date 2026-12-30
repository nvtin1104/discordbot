import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fighter } from '../src/rules/combat.js';
import { AIDS, BLUEPRINTS, RICH, aidBit, planOf } from '../src/rules/forge.js';
import { ITEMS, ORES, oreKeys, oreWeights } from '../src/rules/items.js';
import { willOf } from '../src/rules/journey.js';
import { DAY, G, MINUTE, NOW, U, bagged, make, put, stock } from './helpers.js';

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
