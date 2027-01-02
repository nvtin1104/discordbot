import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import dainang from '../src/catalog/dai-nang.json' with { type: 'json' };
import { connect } from '../src/node/db.js';
import { REALMS } from '../src/rules/realms.js';

const G = 'g';
const NOW = Date.parse('2026-01-05T05:00:00Z');

function make() {
  const db = new DatabaseSync(':memory:');
  const store = connect(db, () => 0.4);
  store.idle(G, 'a', 1, NOW);
  store.idle(G, 'b', 1, NOW);
  return { db, store };
}

test('phi thăng ẩn thế: lên cảnh giới cao nhất một lần, không đổi thế giới và không kéo NPC mạnh lên', () => {
  const { store, db } = make();
  const world = store.getWorld(G).qi;
  assert.equal(store.ascend(G, 'a'), true);
  assert.equal(store.ascend(G, 'a'), false);
  assert.deepEqual(store.takeAscensions(), [{ guildId: G, userId: 'a' }]);
  assert.deepEqual(store.takeAscensions(), []);
  assert.equal(store.ascend(G, 'a'), false);
  assert.equal(store.ascend(G, 'chua-tu'), false);
  assert.equal(store.getCultivator(G, 'a').realm, REALMS.length - 1);
  store.idle(G, 'a', 30, NOW + 60_000);
  assert.equal(store.getWorld(G).qi, world);
  db.prepare('DELETE FROM npcs').run();
  assert.ok(store.npcs(G).every((npc) => npc.realm === 0));
});

test('đại năng người chơi phát cơ duyên cả khi offline, online thì dày hơn', () => {
  const { store, db } = make();
  const { onlineGapMs, offlineGapMs } = dainang.settings;
  assert.equal(store.tickBestows(NOW).length, 0);
  store.ascend(G, 'a');
  const seen = (at, giverActive) => {
    db.prepare("UPDATE cultivators SET active_at = ? WHERE user_id = 'a'").run(giverActive);
    db.prepare("UPDATE cultivators SET active_at = ? WHERE user_id = 'b'").run(at);
    return store.tickBestows(at);
  };
  const [first] = seen(NOW, 0); // đại năng offline vẫn phát
  assert.equal(first.userId, 'b');
  assert.equal(first.giverId, 'a');
  assert.equal(seen(NOW + onlineGapMs, 0).length, 0);
  assert.equal(seen(NOW + onlineGapMs, NOW + onlineGapMs).length, 1); // online thì đã tới lượt
  assert.equal(seen(NOW + onlineGapMs + offlineGapMs, 0).length, 1);
});
