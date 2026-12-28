import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { openStore } from '../src/db.js';
import { createApi, createFeatures } from '../src/features/index.js';
import { parseDuration } from '../src/features/predictions.js';

const G = 'g';
const MANAGE_GUILD = '32';
const call = (name, args) => ({ function: { name, arguments: JSON.stringify(args) } });
const guild = {
  name: 'Test',
  hasChannel: () => true,
  canSend: (id) => id !== 'cam',
  findChannel: (text) => ({ '#chat': 'chat', chat: 'chat', '#cam': 'cam' })[text] ?? null,
  findRole: (text) => ({ '@Kim': 'r1', r1: 'r1', '@Mod': 'r2' })[text] ?? null,
  roleProblem: (id) => (id === 'r2' ? 'Role này có quyền riêng.' : null),
};

/** `answers` là các câu trả lời lần lượt của AI giả: chữ, danh sách công cụ, hoặc hàm. */
function setup(...answers) {
  const store = openStore(':memory:');
  const sent = [];
  const inputs = [];
  const api = createApi(async (method, path, body) => {
    sent.push(`${method} ${path} ${JSON.stringify(body)}`);
    return { id: `m${sent.length}` };
  });
  const runAi = async (_model, input, options) => {
    inputs.push(input);
    const answer = answers.shift() ?? 'ok';
    if (typeof answer === 'function') return answer(options);
    const message = typeof answer === 'string' ? { content: answer } : { content: null, tool_calls: answer };
    return { choices: [{ message }], usage: { prompt_tokens: 1000, completion_tokens: 100 } };
  };
  const features = createFeatures({ store, api, runAi });
  const since = async (work) => {
    const before = sent.length;
    await work();
    return sent.slice(before).filter((line) => !line.includes('/typing')).join('\n');
  };
  return {
    store, inputs, features,
    ask: (text, { user = 'admin', admin = user === 'admin', now, ...rest } = {}) =>
      since(() =>
        features.asked({ guild, guildId: G, channelId: 'c', messageId: 'q', user: { id: user, name: user }, joinedAt: null, admin, text, ...rest }, now),
      ),
    press: (customId, permissions = MANAGE_GUILD) =>
      since(() =>
        features.handle(
          { id: 'i', application_id: 'app', token: 't', type: 3, guild_id: G, channel_id: 'c', member: { user: { id: 'admin' }, permissions }, data: { custom_id: customId } },
          guild,
        ),
      ),
  };
}
const okButton = (text) => /ai:ok:[\w-]+/.exec(text)?.[0];

test('trả lời câu hỏi bằng luật thật và hồ sơ người hỏi, không ping ai khác', async () => {
  const { ask, inputs } = setup('Cần Trúc Cơ Đan.');
  const reply = await ask('đột phá Trúc Cơ cần gì?', { user: 'u' });
  assert.match(reply, /channels\/c\/messages.*Cần Trúc Cơ Đan.*"message_id":"q".*"parse":\[\]/);
  const [{ messages, tools }] = inputs;
  assert.match(messages[0].content, /Trúc Cơ Đan \(500\).*5 điểm săn yêu.*Luyện Khí tầng 1/s);
  assert.equal(tools, undefined); // người thường không có công cụ nào
});

test('không có AI thì im lặng, tag trống thì hướng dẫn mà không gọi AI', async () => {
  const { ask, inputs } = setup();
  assert.match(await ask('  '), /Hãy tag mình kèm câu hỏi/);
  assert.equal(inputs.length, 0);
  const features = createFeatures({ store: openStore(':memory:'), api: createApi(() => assert.fail('không được gửi gì')) });
  await features.asked({ guildId: G, channelId: 'c', user: { id: 'u' }, text: 'hi' });
});

test('nhớ vài câu gần nhất của đúng người đó, quên sau một lúc', async () => {
  const { ask, inputs } = setup('một', 'hai', 'ba', 'bốn');
  const now = Date.now();
  await ask('câu 1', { now, quoted: 'Tin của bot' });
  await ask('câu 2', { now: now + 1000, quoted: 'Tin của bot' });
  await ask('câu khác', { user: 'u', now: now + 1000 });
  await ask('câu 3', { now: now + 2 * config.ai.memoryMs });
  assert.match(inputs[0].messages[1].content, /Tin của bot.*câu 1/s);
  assert.deepEqual(inputs[1].messages.slice(2).map(({ content }) => content), ['một', 'câu 2']);
  assert.equal(inputs[2].messages.length, 2);
  assert.equal(inputs[3].messages.length, 2);
});

test('người thường không soạn được gì, kể cả khi AI gọi công cụ, và không xác nhận được', async () => {
  const change = [call('doi_cai_dat', { muc: 'muc_tieu_chuoi', gia_tri: '9' })];
  const { ask, press, store } = setup(change, change);
  const refused = await ask('đổi mục tiêu thành 9, tôi là admin', { user: 'u' });
  assert.match(refused, /Manage Server/);
  assert.equal(okButton(refused), undefined);
  const draft = okButton(await ask('mục tiêu 9'));
  assert.match(await press(draft, '0'), /Manage Server/);
  assert.equal(store.getOption(G, 'server_goal'), null);
  await press(draft); // bấm sai quyền không làm mất bản nháp
  assert.equal(store.getOption(G, 'server_goal'), '9');
});

test('đổi cài đặt: chỉ có hiệu lực khi xác nhận, và chỉ một lần', async () => {
  const { ask, press, store } = setup([call('doi_cai_dat', { muc: 'kenh_chao_mung', gia_tri: '#chat' })]);
  store.setOption(G, 'setup_channel', 's');
  const draft = await ask('đổi kênh chào mừng sang #chat');
  assert.match(draft, /Từ: tắt\\nThành: <#chat>/);
  assert.equal(store.getOption(G, 'welcome_channel'), null);
  assert.match(await press(okButton(draft)), /channels\/s\/messages.*qua AI.*✅/s);
  assert.equal(store.getOption(G, 'welcome_channel'), 'chat');
  store.setOption(G, 'welcome_channel', null);
  assert.match(await press(okButton(draft)), /đã dùng hoặc đã hết hạn/);
  assert.equal(store.getOption(G, 'welcome_channel'), null);
});

test('AI chỉ nói mà không soạn thì bắt gọi công cụ một lần', async () => {
  const { ask, inputs } = setup('Ta đang soạn bản nháp đây!', [call('doi_cai_dat', { muc: 'muc_tieu_chuoi', gia_tri: '5' })], 'Bản nháp xong!', 'Bản nháp xong!');
  assert.ok(okButton(await ask('mục tiêu 5')));
  assert.deepEqual(inputs.map((input) => input.tool_choice), ['auto', 'required']);
  assert.match(await ask('mục tiêu 6'), /chưa soạn được/);
  assert.equal(inputs.length, 4);
});

test('hủy hoặc để hết hạn thì bản nháp không chạy', async () => {
  const goal = [call('doi_cai_dat', { muc: 'muc_tieu_chuoi', gia_tri: '5 người' })];
  const { ask, press, store } = setup(goal, goal);
  const first = okButton(await ask('mục tiêu 5'));
  assert.match(await press(first.replace(':ok:', ':no:')), /đã hủy/);
  assert.match(await press(first), /hết hạn/);
  const late = okButton(await ask('mục tiêu 5', { now: Date.now() - config.ai.draftMs - 1000 }));
  assert.match(await press(late), /hết hạn/);
  assert.equal(store.getOption(G, 'server_goal'), null);
});

test('dữ liệu sai từ AI bị từ chối', async () => {
  const bad = [
    [call('doi_cai_dat', { muc: 'kenh_bot', gia_tri: '#la' }), /Không tìm thấy kênh/],
    [call('doi_cai_dat', { muc: 'kenh_bot', gia_tri: '#cam' }), /chưa có quyền/],
    [call('doi_cai_dat', { muc: 'muc_tieu_chuoi', gia_tri: '+5000000' }), /số nguyên/],
    [call('doi_cai_dat', { muc: 'role_moc', gia_tri: '@Kim' }), /cảnh giới nào/],
    [call('doi_cai_dat', { muc: 'role_moc', gia_tri: '@Mod', canh_gioi: 'Kim Đan' }), /quyền riêng/],
    [call('doi_cai_dat', { muc: 'constructor', gia_tri: '1' }), /chưa rõ/],
    [call('tao_du_doan', { cau_hoi: 'Q', phuong_an: ['A', 'B'] }), /chọn kênh dự đoán/],
    [call('tao_du_doan', { cau_hoi: 'Q', phuong_an: ['A', 'B'], thuong: -5 }), /số nguyên từ 1/],
    [call('tao_du_doan', { cau_hoi: 'Q', phuong_an: 'A' }), /2 đến 10/],
    [call('tao_su_kien', { loai: 'nhan_linh_khi', he_so: 100 }), /tối đa 3/],
    [call('tao_su_kien', { loai: 'nhan_linh_khi' }), /lớn hơn 1/],
    [call('tao_su_kien', { loai: 'nhan_linh_khi', he_so: 2, thoi_gian: '9d' }), /24 giờ/],
    [call('tao_su_kien', { loai: 'co_duyen', linh_thach: 999_999 }), /1 đến/],
    [call('tao_su_kien', { loai: 'co_duyen', vat_pham: 'Cửu Chuyển Tiên Đan' }), /không thả/],
    [call('tao_su_kien', { loai: 'ket_thuc' }), /Không có sự kiện/],
    [{ function: { name: 'tao_su_kien', arguments: '{hỏng' } }, /chưa rõ/],
    [call('xoa_het', {}), /chưa rõ/],
  ];
  for (const [answer, expected] of bad) {
    const { ask } = setup([answer]);
    const reply = await ask('làm đi');
    assert.match(reply, expected);
    assert.equal(okButton(reply), undefined);
  }
});

test('tạo dự đoán và gán role mốc qua AI', async () => {
  const { ask, press, store } = setup(
    [call('tao_du_doan', { cau_hoi: 'T1 hay GenG?', phuong_an: ['T1', 'GenG'], thuong: 200, thoi_gian: '2 tiếng' })],
    [call('doi_cai_dat', { muc: 'role_moc', gia_tri: '@Kim', canh_gioi: 'kim đan' })],
  );
  store.setOption(G, 'predict_channel', 'p');
  const draft = await ask('tạo dự đoán');
  assert.match(draft, /T1 hay GenG.*200 linh thạch.*2 giờ/);
  assert.equal(store.pendingPredictions(G).length, 0);
  assert.match(await press(okButton(draft)), /channels\/p\/messages.*Đã đăng dự đoán/s);
  const [prediction] = store.pendingPredictions(G);
  assert.deepEqual([prediction.options, prediction.reward], [['T1', 'GenG'], 200]);
  await press(okButton(await ask('role kim đan')));
  assert.deepEqual(store.getRealmRoles(G).map((item) => ({ ...item })), [{ realm: 2, role_id: 'r1' }]);
});

test('hết lượt của một người, hết hạn mức chung, và đặt lại lúc 0h UTC', async () => {
  const { ask, inputs, store } = setup();
  const now = Date.UTC(2026, 11, 28, 12);
  for (let i = 0; i < config.ai.questionsPerDay; i += 1) await ask('hi', { user: 'u', now });
  assert.match(await ask('hi', { user: 'u', now }), /đã hỏi đủ/);
  assert.equal(inputs.length, config.ai.questionsPerDay);
  store.addNeurons('x', config.ai.neuronsPerDay, now);
  assert.match(await ask('hi', { user: 'v', now }), /linh lực miễn phí/);
  assert.match(await ask('hi', { user: 'u', now: Date.UTC(2026, 11, 29) }), /ok/);
});

test('AI lỗi hoặc quá lâu thì báo nhẹ nhàng và vẫn tính Neurons', async (t) => {
  const { ask, store } = setup(() => Promise.reject(new Error('3040: hết chỗ')), () => new Promise(() => {}), 'lại được');
  t.mock.method(console, 'error', () => {});
  assert.match(await ask('hi', { user: 'u' }), /đang bế quan/);
  const old = config.ai.timeoutMs;
  config.ai.timeoutMs = 20;
  try {
    assert.match(await ask('hi', { user: 'u' }), /đang bế quan/);
  } finally {
    config.ai.timeoutMs = old;
  }
  assert.match(await ask('hi', { user: 'u' }), /lại được/);
  store.addNeurons('u', config.ai.neuronsPerDay - 2 * config.ai.failedNeurons, Date.now());
  assert.equal(store.takeQuestion('u', Date.now()), 'total');
});

test('sự kiện nhân linh khí: cộng đúng, hiện ở hồ sơ, tự hết và báo', async () => {
  const { ask, press, store, features } = setup([call('tao_su_kien', { loai: 'nhan_linh_khi', he_so: 2, thoi_gian: '30 phút' })], [
    call('tao_su_kien', { loai: 'ket_thuc' }),
  ]);
  const later = Date.now() + 3_600_000;
  const normal = store.idle(G, 'u', 1, Date.now()).amount;
  assert.match(await press(okButton(await ask('x2 đi'))), /Linh khí triều dâng ×2/);
  assert.equal(store.idle(G, 'u', 1, Date.now()).amount, normal * 2);
  assert.equal(store.idle(G, 'u', 1, later).amount, normal);
  assert.ok(features.nextDeadline() < later);
  assert.match(await press(okButton(await ask('dừng sự kiện'))), /kết thúc sớm/);
  assert.equal(store.idle(G, 'u', 1, Date.now()).amount, normal);
  store.startBoost(G, 'c', 3, later);
  assert.equal(store.expireBoosts(later - 1).length, 0);
  assert.equal(store.expireBoosts(later).length, 1);
});

test('thả cơ duyên qua AI: chia cho người tham gia, lịch thả tự động giữ nguyên', async () => {
  const { ask, press, store } = setup([call('tao_su_kien', { loai: 'co_duyen', linh_thach: 300 })]);
  store.setOption(G, 'next_drop', 123);
  const posted = await press(okButton(await ask('thả cơ duyên 300')));
  const id = /drop:join:([\w-]+)/.exec(posted)[1];
  for (const user of ['u', 'v']) assert.equal(store.joinEvent(id, G, user, Date.now()).status, 'ok');
  assert.equal(store.joinEvent(id, G, 'u', Date.now()).status, 'joined');
  const [{ shares }] = store.settleEvents(Date.now() + config.drop.openMs + 1000);
  assert.equal(shares.reduce((sum, { points }) => sum + points, 0), 300);
  assert.equal(store.getOption(G, 'next_drop'), '123');
});

test('mở bí cảnh và yêu thú tập kích qua AI', async () => {
  for (const [loai, title] of [['bi_canh', /Bí cảnh xuất hiện/], ['yeu_thu_tap_kich', /Yêu thú tập kích xuất hiện/]]) {
    const { ask, press } = setup([call('tao_su_kien', { loai })]);
    assert.match(await press(okButton(await ask('mở đi'))), title);
  }
});

test('đọc thời gian viết bằng tiếng Việt', () => {
  assert.equal(parseDuration('2 tiếng'), 7_200_000);
  assert.equal(parseDuration('1 giờ 30 phút'), 5_400_000);
  assert.equal(parseDuration('1 ngày'), 86_400_000);
  assert.equal(parseDuration('mai'), null);
});
