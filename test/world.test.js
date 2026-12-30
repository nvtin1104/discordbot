import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { openStore } from '../src/node/db.js';
import { createApi, createFeatures } from '../src/features/index.js';
import { WORLD_LEVELS, worldInfo, worldLevel, worldRate, worldYear } from '../src/rules/world.js';

const G = 'g';
const NOW = Date.parse('2026-01-01T05:00:00Z');
const DAY = 86_400_000;

function make() {
  const store = openStore(':memory:', () => 0.5);
  const sent = [];
  const api = createApi(async (method, path, body) => {
    sent.push({ method, path, text: JSON.stringify(body) });
    return { id: `m${sent.length}` };
  });
  const features = createFeatures({ store, api, sleep: async () => {}, autoCheckIn: false });
  store.setChannel(G, 'bot');
  store.setOption(G, 'notice_channel', 'notice');
  /** Đưa thế giới lên ít nhất `qi` linh khí nhờ một người treo voice. */
  const raise = (user, qi, at = NOW) => {
    const missing = qi - store.getWorld(G).qi;
    store.idle(G, user, missing / config.voice.qiPerMinute, at);
  };
  const notices = () => sent.filter(({ text }) => text.includes('Thế giới lên cấp'));
  return { store, features, sent, raise, notices };
}

test('thế giới: mốc cấp và hệ số', () => {
  assert.equal(worldLevel(0), 1);
  assert.equal(worldLevel(WORLD_LEVELS[1].qi - 1), 1);
  assert.equal(worldLevel(WORLD_LEVELS[1].qi), 2);
  assert.equal(worldRate(1), 1);
  assert.equal(worldRate(2), 1 + WORLD_LEVELS[1].speed / 100);
});

test('thế giới: sau cấp cuối vẫn lên cấp tiếp, mốc, tốc độ và thưởng tăng dần', () => {
  const top = WORLD_LEVELS.length;
  assert.equal(worldLevel(WORLD_LEVELS.at(-1).qi), top);
  for (let level = top + 1; level < top + 30; level += 1) {
    const [before, info] = [worldInfo(level - 1), worldInfo(level)];
    assert.ok(info.qi > before.qi && info.speed > before.speed && info.points > before.points, info.name);
    assert.deepEqual([worldLevel(info.qi - 1), worldLevel(info.qi)], [level - 1, level]);
  }

  const { store, raise } = make();
  raise('a', WORLD_LEVELS.at(-1).qi);
  store.settleWorlds(NOW);
  const { points } = store.getMember(G, 'a');
  raise('b', worldInfo(top + 1).qi); // người khác, vì `a` đã viên mãn nên nhận ít linh khí
  const [risen] = store.settleWorlds(NOW);
  assert.deepEqual([risen.level, risen.reached], [top + 1, [top + 1]]);
  assert.equal(store.getMember(G, 'a').points - points, worldInfo(top + 1).points);
  assert.deepEqual(store.settleWorlds(NOW), []);
});

test('thế giới: cộng linh khí của mọi người, tách theo máy chủ', () => {
  const { store } = make();
  const first = store.chat(G, 'a', NOW).amount;
  const second = store.idle(G, 'b', 1, NOW).amount;
  const third = store.checkIn(G, 'a', NOW).grant.amount;
  assert.equal(store.getWorld(G).qi, first + second + third);
  assert.deepEqual(store.getWorld('khac'), { qi: 0, level: 1 });
});

test('thế giới: tính năm từ dấu vết cũ nhất, sang năm lúc 0h', () => {
  const { store } = make();
  store.record(G, 'a', 'cũ', NOW - 3 * DAY);
  assert.equal(store.worldYear(G, NOW), 4);
  assert.equal(store.worldYear(G, NOW + DAY), 5);
  assert.equal(store.worldYear('khac', NOW), 1);
  assert.equal(store.worldYear('khac', NOW + 10 * DAY), 11);
  const midnight = Date.parse('2026-01-02T00:00:00+07:00');
  assert.deepEqual([worldYear(midnight - 1, midnight - 1), worldYear(midnight - 1, midnight)], [1, 2]);
});

test('thế giới: lên cấp thì linh khí tăng cho cả máy chủ', () => {
  const { store, raise } = make();
  const before = store.idle(G, 'b', 100, NOW).amount;
  raise('a', WORLD_LEVELS[4].qi);
  assert.equal(store.getWorld(G).level, 5);
  assert.equal(store.idle(G, 'b', 100, NOW).amount, Math.round(before * worldRate(5)));
});

test('thế giới: thưởng một lần, đủ mọi cấp vừa qua, chỉ cho người hoạt động gần đây', () => {
  const { store, raise } = make();
  store.chat(G, 'cu', NOW - config.worldLevel.activeMs - DAY);
  store.chat(G, 'b', NOW - DAY);
  raise('a', WORLD_LEVELS[2].qi);
  const start = Object.fromEntries(['a', 'b', 'cu'].map((id) => [id, store.getMember(G, id).points]));
  const [risen, ...rest] = store.settleWorlds(NOW);
  assert.deepEqual(rest, []);
  assert.deepEqual({ ...risen, people: risen.people.toSorted() }, { guildId: G, level: 3, reached: [2, 3], people: ['a', 'b'] });
  const points = WORLD_LEVELS[1].points + WORLD_LEVELS[2].points;
  for (const id of ['a', 'b']) {
    assert.equal(store.getMember(G, id).points - start[id], points);
    const bag = Object.fromEntries(store.bag(G, id).map(({ item, count }) => [item, count]));
    for (const [item, count] of Object.entries({ ...WORLD_LEVELS[1].items, ...WORLD_LEVELS[2].items })) assert.equal(bag[item], count);
  }
  assert.equal(store.getMember(G, 'cu').points, start.cu);
  assert.deepEqual(store.settleWorlds(NOW), []);
});

test('thế giới: báo ở kênh thông báo một lần', async () => {
  const { store, features, raise, notices } = make();
  await features.chatted(G, 'a', 'chat', NOW);
  assert.equal(notices().length, 0);
  raise('a', WORLD_LEVELS[1].qi);
  await features.tick(NOW);
  await features.tick(NOW);
  assert.equal(notices().length, 1);
  assert.equal(notices()[0].path, '/channels/notice/messages');
  assert.match(notices()[0].text, /Linh Khí Sơ Khai.*\+5%.*200 linh thạch.*<@a>/);
  raise('a', WORLD_LEVELS[2].qi);
  await features.idled(G, [{ id: 'a', rate: 1 }], NOW);
  assert.equal(notices().length, 2);
  assert.equal(store.getWorld(G).level, 3);
});

test('thế giới: không gửi được tin vẫn giữ thưởng và không thưởng lại', async () => {
  const store = openStore(':memory:', () => 0.5);
  const api = createApi(async () => { throw new Error('thiếu quyền'); });
  const features = createFeatures({ store, api, autoCheckIn: false });
  store.setChannel(G, 'bot');
  store.idle(G, 'a', WORLD_LEVELS[1].qi / config.voice.qiPerMinute, NOW);
  await features.tick(NOW);
  const { points } = store.getMember(G, 'a');
  assert.ok(points >= WORLD_LEVELS[1].points);
  await features.tick(NOW);
  assert.equal(store.getMember(G, 'a').points, points);
});

test('/thegioi và /hoso hiện cấp thế giới', async () => {
  const { store, features, sent, raise } = make();
  const run = async (name) => {
    const member = { user: { id: 'a', username: 'a' }, permissions: '0', joined_at: new Date(NOW).toISOString() };
    await features.handle({ id: 'i', application_id: 'app', token: 't', type: 2, guild_id: G, channel_id: 'bot', member, data: { name } }, {});
    return sent.at(-1).text;
  };
  assert.match(await run('thegioi'), /Thế giới cấp 1: Phàm Trần.*0\/1\.500\.000/);
  raise('a', WORLD_LEVELS[1].qi);
  assert.match(await run('thegioi'), /Thế giới cấp 2.*✅ \*\*1\..*👉 \*\*2\..*🔒 \*\*3\./);
  assert.match(await run('hoso'), /Cấp 2: Linh Khí Sơ Khai \(\+5% linh khí\)/);
  raise('a', WORLD_LEVELS.at(-1).qi);
  const max = await run('thegioi');
  assert.match(max, /👉 \*\*10\..*🔒 \*\*11\. Thiên Ngoại Thiên tầng 1/);
  raise('b', worldInfo(14).qi);
  const { level } = store.getWorld(G); // có thể vượt quá mốc cần đến
  assert.ok(level >= 14);
  const beyond = await run('thegioi');
  assert.match(beyond, new RegExp(`Thế giới cấp ${level}: Thiên Ngoại Thiên tầng ${level - 10}.*✅ \\*\\*10\\..*👉 \\*\\*${level}\\..*🔒 \\*\\*${level + 1}\\.`));
  assert.ok(beyond.length < 4000);
  assert.match(await run('hoso'), new RegExp(`Cấp ${level}: Thiên Ngoại Thiên tầng ${level - 10} \\(\\+${worldInfo(level).speed}% linh khí\\)`));
});
