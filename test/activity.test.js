import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { commandData, settingsSubcommands } from '../src/features/commands.js';
import { fighter } from '../src/rules/combat.js';
import { willOf } from '../src/rules/journey.js';
import { realmCost } from '../src/rules/realms.js';
import { TECHNIQUES } from '../src/rules/techniques.js';
import { DAY, G, MINUTE, NOW, U, make } from './helpers.js';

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

test('nhặt cơ duyên khi chat, tối đa mỗi ngày', () => {
  const { store, dice } = make();
  dice.value = 0;
  let found = 0;
  for (let i = 0; i < 20; i += 1) if (store.chat(G, U, NOW + i * MINUTE).find) found += 1;
  assert.equal(found, config.find.perDay);
  assert.ok(store.bag(G, U).length > 0);
  assert.ok(store.chat(G, U, NOW + 86_400_000).find);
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
