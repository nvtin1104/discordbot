import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { HEAVEN, GIFTS, OMENS } from '../src/rules/heaven.js';
import { EVENT_KINDS } from '../src/rules/events.js';
import { STATS } from '../src/rules/realms.js';
import { gatewayIntents } from '../src/features/index.js';
import { DAY, G, NOW, U, make } from './helpers.js';

const STAT_KEYS = Object.keys(STATS);
const forceOmen = (store, at, kind = 'linh_trieu') => {
  store.setOption(G, 'next_omen_kind', kind);
  store.setOption(G, 'next_heaven', at);
};

test('dị tượng chờ online, giữ nguyên loại và thời lượng; không thay dị tượng đang chạy', () => {
  const { store } = make();
  store.idle(G, U, 1, NOW);
  const at = NOW + HEAVEN.maxWaitMs;
  forceOmen(store, at);
  assert.deepEqual(store.rollHeaven(at), []);
  assert.equal(store.getOmen(G, at), null);
  assert.equal(store.getOption(G, 'next_omen_kind'), 'linh_trieu');
  assert.equal(Number(store.getOption(G, 'next_heaven')), at + HEAVEN.retryMs);
  // Presence thật được cấp nhưng không có người online: không dùng hoạt động cũ thay thế.
  store.chat(G, U, at + HEAVEN.retryMs);
  assert.deepEqual(store.rollHeaven(at + HEAVEN.retryMs, () => false), []);
  const when = at + 2 * HEAVEN.retryMs;
  const [omen] = store.rollHeaven(when, () => true);
  assert.equal(omen.kind, 'linh_trieu');
  assert.equal(omen.type, 'omen');
  assert.ok(omen.endsAt >= when + 3600000);
  assert.equal(store.getOption(G, 'next_omen_kind'), null);
  forceOmen(store, when + 1, 'dao_am');
  assert.deepEqual(store.rollHeaven(when + 1, () => true), []);
  assert.equal(store.getOmen(G, when + 1).kind, 'linh_trieu');
  assert.equal(store.getOption(G, 'next_omen_kind'), 'dao_am');
});

test('dị tượng fallback chỉ dựa vào hoạt động rất gần, không tính thời gian tương lai hoặc guild khác', () => {
  const { store } = make();
  store.idle(G, U, 1, NOW);
  assert.equal(store.hasRecentActivity(G, NOW), true);
  assert.equal(store.hasRecentActivity(G, NOW - 1), false);
  assert.equal(store.hasRecentActivity('other', NOW), false);
  assert.equal(store.hasRecentActivity(G, NOW + HEAVEN.onlineMs), false);
  forceOmen(store, NOW);
  assert.equal(store.rollHeaven(NOW)[0].type, 'omen');
});

test('quyền Presence được kiểm tra độc lập với Server Members Intent', async () => {
  assert.deepEqual(await gatewayIntents(async () => ({ flags: 1 << 12 })), { members: false, presence: true });
  assert.deepEqual(await gatewayIntents(async () => ({ flags: (1 << 13) | (1 << 15) })), { members: true, presence: true });
  assert.deepEqual(await gatewayIntents(async () => null), { members: false, presence: false });
});

test('cơ duyên cá nhân: tăng vĩnh viễn một chỉ số mỗi ngày và không dùng điểm tiềm năng', async () => {
  const { store, db, dice, sent, features } = make();
  store.getCultivator(G, U);
  db.prepare('UPDATE cultivators SET ngo_tinh = 24').run();
  const before = store.getCultivator(G, U);
  const old = config.find.outcomes;
  try {
    config.find.outcomes = { stat: 1 };
    dice.value = 0;
    await features.chatted(G, U, 'c', NOW);
    const after = store.getCultivator(G, U);
    assert.equal(STAT_KEYS.reduce((sum, key) => sum + after[key] - before[key], 0), 1);
    assert.equal(after.potential, before.potential);
    assert.match(sent.map(({ body }) => body).join('\n'), /vĩnh viễn/);
    assert.match(sent.map(({ body }) => body).join('\n'), /Lên \*\*cấp 3.*Đan Tâm Thông Tuệ/);
    store.idle(G, U, 1, NOW + 60_000);
    const sameDay = store.getCultivator(G, U);
    assert.equal(STAT_KEYS.reduce((sum, key) => sum + sameDay[key] - before[key], 0), 1);
    store.idle(G, U, 1, NOW + DAY);
    const next = store.getCultivator(G, U);
    assert.equal(STAT_KEYS.reduce((sum, key) => sum + next[key] - before[key], 0), 2);
  } finally {
    config.find.outcomes = old;
  }
});

test('sự kiện nhóm: thành công ban chỉ số cho cả tu sĩ offline, cùng chỉ số không phát trùng trong ngày', async () => {
  const { store, db, features, sent, dice, press } = make();
  store.idle(G, U, 1, NOW);
  store.idle(G, 'offline', 1, NOW - 10 * DAY);
  store.getCultivator(G, 'chua');
  store.idle('other', U, 1, NOW);
  store.setChannel(G, 'c');
  db.prepare('UPDATE cultivators SET khi_van = 24 WHERE guild_id = ? AND user_id = ?').run(G, 'offline');
  for (const kind of EVENT_KINDS) assert.ok(STATS[config.world.statRewards[kind]], kind);
  assert.ok(Object.values(GIFTS).some((gift) => gift.stat === 'ngo_tinh'));
  const before = store.getCultivator(G, 'offline').khi_van;
  const other = store.getCultivator('other', U).khi_van;
  const fire = (at) => store.addEvent(G, 'c', { kind: 'drop', points: 50 }, at);
  store.setOption(G, 'next_heaven', NOW + 10 * DAY);
  const first = fire(NOW);
  store.setEventMessage(first.id, 'c', 'm-event');
  await features.tick(first.expiresAt);
  assert.equal(store.getCultivator(G, 'offline').khi_van, before + 1);
  assert.match(await press('offline', 'hoso:phuchiso'), /Khí vận · Cấp 3\/7.*✅ \*\*Tầm Bảo Linh Cảm\*\*/);
  assert.equal(store.getCultivator(G, 'chua').khi_van, 0);
  assert.equal(store.getCultivator('other', U).khi_van, other);
  assert.match(sent.map(({ body }) => body).join('\n'), /Khí vận vĩnh viễn.*tu sĩ toàn máy chủ/);
  const sameDay = fire(NOW + 60_000);
  assert.equal(store.settleEvents(sameDay.expiresAt)[0].worldStat, undefined);
  assert.equal(store.getCultivator(G, 'offline').khi_van, before + 1);
  assert.deepEqual(store.settleEvents(sameDay.expiresAt), []);
  // Thất bại không ban chỉ số toàn máy chủ.
  dice.value = 0;
  const failed = store.addEvent(G, 'c', { kind: 'raid' }, NOW + 2 * 60_000);
  const offlineBody = store.getCultivator(G, 'offline').the_phach;
  const [result] = store.settleEvents(failed.expiresAt);
  assert.equal(result.win, false);
  assert.equal(result.worldStat, undefined);
  assert.equal(store.getCultivator(G, 'offline').the_phach, offlineBody);
  store.idle(G, U, 1, NOW + DAY);
  const next = fire(NOW + DAY);
  assert.equal(store.settleEvents(next.expiresAt)[0].worldStat.stat, 'khi_van');
  assert.equal(store.getCultivator(G, 'offline').khi_van, before + 2);
});

test('thiên cơ chỉ số và sự kiện nhóm dùng cùng hạn mức, quà tức thời vẫn được phát khi offline', () => {
  const { store, dice } = make();
  store.idle(G, U, 1, NOW);
  store.idle(G, 'offline', 1, NOW - 30 * DAY);
  store.setOption(G, 'next_heaven', NOW + HEAVEN.maxWaitMs);
  // Chọn phúc tinh theo trọng số catalog, kể cả nếu thứ tự danh mục thay đổi.
  const gifts = Object.entries(GIFTS);
  const before = gifts.slice(0, gifts.findIndex(([key]) => key === 'phuc_tinh')).reduce((sum, [, value]) => sum + value.weight, 0);
  // Điểm bốc chính xác được cung cấp bằng tổng trọng số thực.
  const total = Object.values({ ...GIFTS, ...OMENS }).reduce((sum, value) => sum + value.weight, 0);
  dice.value = (before + 0.5) / total;
  const when = NOW + HEAVEN.maxWaitMs;
  const [gift] = store.rollHeaven(when, () => false);
  assert.equal(gift.kind, 'phuc_tinh');
  assert.equal(gift.worldStat.people, 2);
  const amount = store.getCultivator(G, 'offline').khi_van;
  store.idle(G, U, 1, when);
  const event = store.addEvent(G, 'c', { kind: 'drop', points: 100 }, when);
  assert.equal(store.settleEvents(event.expiresAt)[0].worldStat, undefined);
  assert.equal(store.getCultivator(G, 'offline').khi_van, amount);
});
