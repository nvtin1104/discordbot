import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, rmSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { buildImportData } from '../cloudflare/scripts/import.mjs';
import { connect, openStore } from '../src/node/db.js';
import { G, NOW, U, make } from './helpers.js';

test('xuất dữ liệu: hủy đấu giá, hoàn vật phẩm, linh thạch và hạn mức đúng một lần trên snapshot, không sửa nguồn', () => {
  const { store, db } = make();
  store.getCultivator(G, U);
  store.getCultivator(G, 'bidder');
  store.adjust(G, 'bidder', 1000);
  db.prepare('INSERT INTO inventory VALUES (?, ?, ?, ?)').run(G, U, 'tu_khi', 5);
  const { auction } = store.openPlayerAuction(G, U, 'tu_khi', 2, 100, NOW);
  assert.equal(store.bid(auction.id, G, U, 200, NOW).status, 'seller');
  assert.equal(store.bid(auction.id, G, 'bidder', 200, NOW).status, 'ok');
  db.prepare('UPDATE auctions SET auto = 1 WHERE id = ?').run(auction.id);
  db.prepare('UPDATE cultivators SET auto_budget = 100 WHERE user_id = ?').run('bidder');
  db.prepare('INSERT INTO worlds(guild_id, qi, rewarded) VALUES (?, ?, ?) ON CONFLICT(guild_id) DO UPDATE SET qi = excluded.qi').run(G, 999, 1);
  db.prepare('INSERT INTO world_harvests (guild_id, user_id, day, item, bonus) VALUES (?, ?, ?, ?, ?)').run(G, U, '2026-01-01', 'linh_mach_tinh_sa', 1);
  db.prepare('INSERT INTO stat_reward_days (guild_id, scope, day) VALUES (?, ?, ?)').run(G, 'world:ngo_tinh', '2026-01-01');
  const exported = buildImportData(db);
  assert.equal(exported.members.find(({ user_id }) => user_id === 'bidder').points, 1000);
  assert.equal(exported.cultivators.find(({ user_id }) => user_id === 'bidder').auto_budget, 300);
  assert.equal(exported.inventory.find(({ user_id, item }) => user_id === U && item === 'tu_khi').count, 5);
  assert.equal(exported.worlds[0].qi, 999);
  assert.deepEqual(exported.world_harvests.map((row) => ({ ...row })), [{ guild_id: G, user_id: U, day: '2026-01-01', item: 'linh_mach_tinh_sa', bonus: 1 }]);
  assert.deepEqual(exported.stat_reward_days.map((row) => ({ ...row })), [{ guild_id: G, scope: 'world:ngo_tinh', day: '2026-01-01' }]);
  assert.equal(exported.auctions, undefined);
  assert.deepEqual(buildImportData(db), exported);
  assert.equal(store.getMember(G, 'bidder').points, 800);
  assert.equal(store.bag(G, U).find(({ item }) => item === 'tu_khi').count, 3);
  // NPC dẫn giá: trả hàng người bán, không tự tạo linh thạch.
  db.prepare('UPDATE auctions SET bidder = NULL, npc_bidder = ? WHERE id = ?').run('NPC', auction.id);
  const npcLead = buildImportData(db);
  assert.equal(npcLead.members.find(({ user_id }) => user_id === 'bidder').points, 800);
  assert.equal(npcLead.inventory.find(({ user_id, item }) => user_id === U && item === 'tu_khi').count, 5);
  store.close();
});

test('repairDatabase: hoàn giá đã giữ cho người trả giá khi xóa đấu giá lỗi, không hoàn trùng', () => {
  const { store, db } = make();
  store.getCultivator(G, U);
  store.adjust(G, U, 500);
  db.prepare('INSERT INTO auctions (id, guild_id, user_id, item, count, price, bidder, expires_at, auto) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run('broken', G, 'seller', 'vat_pham_da_xoa', 1, 200, U, NOW, 1);
  const beforeBudget = store.getCultivator(G, U).auto_budget;
  const report = store.repairDatabase(true);
  assert.equal(report.removedAuctions, 1);
  assert.equal(report.refundedBids, 200);
  assert.equal(store.getMember(G, U).points, 700);
  assert.equal(store.getCultivator(G, U).auto_budget, beforeBudget + 200);
  assert.equal(store.repairDatabase(true).refundedBids, 0);
  assert.equal(store.getMember(G, U).points, 700);
  store.close();
});

test('migration: dữ liệu cũ giữ EXP, không tạo bằng chứng luyện đan thành công từ EXP, backfill thiện cảm chỉ khi thêm cột', () => {
  const { store, db } = make();
  store.getCultivator(G, U);
  db.exec(`INSERT INTO formulas (guild_id, user_id, formula, exp) VALUES ('g','u','truc_co',80);
    INSERT INTO user_bonds (guild_id, first, second, points) VALUES ('g','a','b',12);
    ALTER TABLE formulas DROP COLUMN successes;
    ALTER TABLE user_bonds DROP COLUMN affection;
    DELETE FROM schema_migrations;`);
  const next = connect(db, () => 0.5);
  assert.deepEqual({ ...db.prepare('SELECT exp, successes FROM formulas').get() }, { exp: 80, successes: 0 });
  assert.equal(next.requirements(G, U, NOW, NOW - 10 * 86400000).has.brews, 0);
  assert.equal(next.userBond(G, 'a', 'b').affection, 12);
  db.exec("UPDATE user_bonds SET affection = 0");
  next.repairDatabase(true);
  assert.equal(next.userBond(G, 'a', 'b').affection, 0);
  next.close();
});

test('sao lưu và khôi phục file SQLite đã đóng: giữ tài sản, nghề, thế giới và chạy lại migration an toàn', () => {
  const dir = mkdtempSync(join(tmpdir(), 'xianxia-backup-'));
  const source = join(dir, 'source.db');
  const backup = join(dir, 'backup.db');
  const restored = join(dir, 'restored.db');
  try {
    const db = new DatabaseSync(source);
    const store = connect(db, () => 0.5);
    store.getCultivator(G, U);
    store.adjust(G, U, 1234);
    db.exec(`UPDATE cultivators SET will_bonus = 9, brew_count = 2 WHERE user_id = 'u';
      INSERT INTO inventory VALUES ('g','u','tu_khi',3);
      INSERT INTO formulas (guild_id,user_id,formula,exp,successes) VALUES ('g','u','truc_co',90,2);
      INSERT INTO worlds (guild_id,qi,rewarded) VALUES ('g',1000,1) ON CONFLICT(guild_id) DO UPDATE SET qi = excluded.qi;
      DELETE FROM schema_migrations;`);
    store.close();
    copyFileSync(source, backup);
    copyFileSync(backup, restored);
    const next = openStore(restored, () => 0.5);
    assert.equal(next.getMember(G, U).points, 1234);
    assert.equal(next.getCultivator(G, U).will_bonus, 9);
    assert.equal(next.bag(G, U).find(({ item }) => item === 'tu_khi').count, 3);
    assert.equal(next.requirements(G, U, NOW, NOW - 10 * 86400000).has.brews, 2);
    next.close();
    const verified = new DatabaseSync(restored, { readOnly: true });
    assert.equal(verified.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.equal(verified.prepare('SELECT qi FROM worlds WHERE guild_id = ?').get(G).qi, 1000);
    verified.close();
  } finally {
    for (const file of [source, backup, restored]) {
      for (const suffix of ['', '-wal', '-shm']) rmSync(file + suffix, { force: true });
    }
    rmdirSync(dir);
  }
});
