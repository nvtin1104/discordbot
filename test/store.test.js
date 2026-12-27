import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { vietnamDay } from '../src/attendance.js';
import { openStore } from '../src/db.js';
import { levelFromXp } from '../src/leveling.js';

const G = 'g';
const U = 'u';
const at = (iso) => Date.parse(iso);

test('mốc level', () => {
  assert.deepEqual(levelFromXp(0), { level: 0, current: 0, needed: 100 });
  assert.equal(levelFromXp(99).level, 0);
  assert.deepEqual(levelFromXp(100), { level: 1, current: 0, needed: 155 });
  assert.equal(levelFromXp(255).level, 2);
});

test('lên nhiều level một lần được thưởng đủ', () => {
  const store = openStore(':memory:');
  assert.deepEqual(store.addXp(G, U, 255), { before: 0, after: 2, reward: 150 });
  assert.equal(store.getMember(G, U).points, 150);
  assert.equal(store.getMember('khac', U).points, 0);
});

test('XP tin nhắn chờ đủ 60 giây', () => {
  const store = openStore(':memory:');
  const now = at('2026-01-01T00:00:00Z');
  assert.ok(store.addMessageXp(G, U, 20, now));
  assert.equal(store.addMessageXp(G, U, 20, now + 59_999), null);
  assert.ok(store.addMessageXp(G, U, 20, now + 60_000));
  assert.equal(store.getMember(G, U).xp, 40);
});

test('ngày đổi lúc 0h giờ Việt Nam', () => {
  assert.equal(vietnamDay(at('2026-01-01T16:59:59Z')), '2026-01-01');
  assert.equal(vietnamDay(at('2026-01-01T17:00:00Z')), '2026-01-02');
});

test('điểm danh: một lần mỗi ngày, có chuỗi, đứt chuỗi, giới hạn thưởng', () => {
  const store = openStore(':memory:');
  const start = at('2026-01-01T05:00:00Z');
  const day = (n) => start + n * 86_400_000;
  assert.equal(store.checkIn(G, U, day(0)).points, 100);
  assert.equal(store.checkIn(G, U, day(0) + 1000), null);
  const second = store.checkIn(G, U, day(1));
  assert.deepEqual([second.streak, second.points], [2, 110]);
  assert.equal(store.checkIn(G, U, day(3)).streak, 1);
  let last;
  for (let i = 4; i < 20; i += 1) last = store.checkIn(G, U, day(i));
  assert.deepEqual([last.streak, last.points], [17, 200]);
});

test('cược: không quá số điểm, một ván một lúc, chỉ trả một lần', () => {
  const store = openStore(':memory:');
  store.addXp(G, U, 100); // 50 điểm
  assert.equal(store.openHand('a', G, 'moi', 10), 'poor');
  assert.equal(store.openHand('a', G, U, 51), 'poor');
  assert.equal(store.openHand('a', G, U, 50), 'ok');
  assert.equal(store.getMember(G, U).points, 0);
  assert.equal(store.openHand('b', G, U, 10), 'busy');
  assert.equal(store.settleHand('a', 100), true);
  assert.equal(store.settleHand('a', 100), false);
  assert.equal(store.getMember(G, U).points, 100);
});

test('dữ liệu còn sau khi mở lại, ván dở được hoàn cược một lần', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bot-'));
  try {
    const path = join(dir, 'data', 'bot.db');
    let store = openStore(path);
    store.addXp(G, U, 100);
    store.openHand('a', G, U, 30);
    store.close();
    store = openStore(path);
    assert.equal(store.getMember(G, U).points, 20);
    assert.equal(store.refundOpenHands(), 1);
    assert.equal(store.refundOpenHands(), 0);
    assert.equal(store.getMember(G, U).points, 50);
    store.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('bảng xếp hạng', () => {
  const store = openStore(':memory:');
  store.addXp(G, 'a', 10);
  store.addXp(G, 'b', 300);
  store.addXp('khac', 'c', 900);
  assert.deepEqual(store.top(G, 'xp').map((r) => r.user_id), ['b', 'a']);
  assert.deepEqual(store.top(G, 'points').map((r) => r.user_id), ['b']);
});
