import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { openStore } from '../src/node/db.js';
import { INSIGHT_PILLS } from '../src/rules/insight.js';
import { tierFromQi } from '../src/rules/realms.js';
import { G, NOW, U } from './helpers.js';

test('cơ sở dữ liệu cũ: ngộ tính đã cộng được trả lại thành tiềm năng, chỉ một lần', () => {
  const dir = mkdtempSync(join(tmpdir(), 'xianxia-'));
  const file = join(dir, 'bot.db');
  try {
    openStore(file).getCultivator(G, U);
    const old = new DatabaseSync(file);
    old.exec('UPDATE cultivators SET potential = 2, ngo_tinh = 6');
    for (const name of INSIGHT_PILLS) old.exec(`ALTER TABLE cultivators DROP COLUMN ${name}`);
    old.close();
    const first = openStore(file).getCultivator(G, U);
    assert.deepEqual([first.potential, first.ngo_tinh], [8, 0]);
    const now = new DatabaseSync(file);
    now.exec('UPDATE cultivators SET ngo_tinh = 3');
    now.close();
    const second = openStore(file).getCultivator(G, U);
    assert.deepEqual([second.potential, second.ngo_tinh], [8, 3]);
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Windows còn giữ file đang mở.
    }
  }
});

test('cơ sở dữ liệu cũ: tỉ thí đã đấu thành danh vọng và tâm tính, chỉ một lần', () => {
  const dir = mkdtempSync(join(tmpdir(), 'xianxia-'));
  const file = join(dir, 'bot.db');
  try {
    openStore(file).getCultivator(G, U);
    const old = new DatabaseSync(file);
    old.exec('UPDATE cultivators SET pk_wins = 4, pk_losses = 2, fails = 1');
    for (const name of ['danh_vong', 'tam_tinh']) old.exec(`ALTER TABLE cultivators DROP COLUMN ${name}`);
    old.close();
    for (let i = 0; i < 2; i += 1) {
      const person = openStore(file).getCultivator(G, U);
      assert.deepEqual([person.danh_vong, person.tam_tinh], [14, 25]);
    }
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Windows còn giữ file đang mở.
    }
  }
});

test('lò đang cháy của bản trước vẫn mở được sau khi thêm cột', () => {
  const folder = mkdtempSync(join(tmpdir(), 'lo-'));
  const file = join(folder, 'bot.db');
  try {
    openStore(file).close();
    const old = new DatabaseSync(file);
    old.exec(`ALTER TABLE furnaces DROP COLUMN extra;
      INSERT INTO furnaces VALUES ('g', 'u', 'khi', 'ao@0', 1, 'c', 0, 1)`);
    old.close();
    const next = openStore(file);
    assert.equal(next.finishCrafts(NOW)[0].result.exp > 0, true);
    next.close();
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('mở dữ liệu của bản cũ: giữ linh thạch và chuỗi, tu luyện từ đầu', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bot-'));
  try {
    const path = join(dir, 'bot.db');
    const old = new DatabaseSync(path);
    old.exec(`
      CREATE TABLE members (guild_id TEXT NOT NULL, user_id TEXT NOT NULL, xp INTEGER NOT NULL DEFAULT 0,
        points INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0), streak INTEGER NOT NULL DEFAULT 0,
        last_day TEXT NOT NULL DEFAULT '', last_message_at INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (guild_id, user_id));
      INSERT INTO members VALUES ('g', 'u', 99999, 1234, 9, '2026-01-01', 0);
    `);
    old.close();
    const store = openStore(path);
    assert.deepEqual({ ...store.getMember(G, U) }, { points: 1234, streak: 9, last_day: '2026-01-01' });
    const person = store.getCultivator(G, U);
    assert.deepEqual([person.realm, person.qi, person.best_tier], [0, 0, 1]);
    store.close();
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Windows còn giữ file đang mở.
    }
  }
});

test('bảng tu luyện của bản trước được thêm cột mới, giữ tu vi', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bot-'));
  try {
    const path = join(dir, 'bot.db');
    openStore(path).close();
    const old = new DatabaseSync(path);
    const columns = old.prepare("SELECT name FROM pragma_table_info('cultivators')").all().map(({ name }) => name);
    for (const name of columns.slice(columns.indexOf('finds_today') + 1)) old.exec(`ALTER TABLE cultivators DROP COLUMN ${name}`);
    old.exec("INSERT INTO cultivators (guild_id, user_id, realm, qi, root) VALUES ('g', 'u', 2, 777, 1)");
    const oldTier = (tier) => Math.round(50_000 * config.realm.growth ** 3 * (1 + config.realm.tierStep * (tier - 1)));
    const oldFull = Array.from({ length: 12 }, (_, index) => oldTier(index + 1)).reduce((sum, cost) => sum + cost, 0);
    const insert = old.prepare("INSERT INTO cultivators (guild_id, user_id, realm, qi, root) VALUES ('g', ?, 3, ?, 1)");
    for (const [name, qi] of [['full', oldFull], ['edge', oldTier(1)], ['zero', 0]]) insert.run(name, qi);
    old.close();
    const store = openStore(path);
    const person = store.getCultivator(G, U);
    assert.deepEqual([person.realm, person.dao_hp, person.quest_pk, person.root, person.technique], [2, 0, 0, 1, 'dan_khi']);
    assert.ok(person.qi >= 777 * config.realm.oldQiRate && person.qi < 777 * config.realm.oldQiRate + 30);
    assert.ok(person.elements && person.physique);
    // Viên mãn và đầu tầng theo thang cũ vẫn giữ nguyên.
    assert.equal(tierFromQi(3, store.getCultivator(G, 'full').qi).full, true);
    assert.equal(tierFromQi(3, store.getCultivator(G, 'edge').qi).tier, 2);
    assert.equal(store.getCultivator(G, 'zero').qi, 0);
    store.close();
    const again = openStore(path); // mở lần nữa không thêm cột trùng, không nhân linh khí lần nữa
    assert.equal(again.getCultivator(G, U).qi, person.qi);
    again.close();
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Windows còn giữ file đang mở.
    }
  }
});

test('repairDatabase: xóa vật phẩm sai, sửa dữ liệu mới mà không mất dữ liệu hợp lệ', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repair-'));
  const file = join(dir, 'bot.db');
  try {
    const store = openStore(file);
    store.getCultivator(G, U);
    store.close();

    const raw = new DatabaseSync(file);
    // Tạo dữ liệu hợp lệ và dữ liệu lỗi/cũ.
    raw.exec(`
      INSERT INTO inventory (guild_id, user_id, item, count) VALUES ('g', 'u', 'tu_khi', 3);
      INSERT INTO inventory (guild_id, user_id, item, count) VALUES ('g', 'u', 'vat_pham_da_xoa', 5);
      INSERT INTO inventory (guild_id, user_id, item, count) VALUES ('g', 'u', 'huyet_sam', 0);
      INSERT INTO formulas (guild_id, user_id, formula, exp, successes) VALUES ('g', 'u', 'tu_khi', 4, 2);
      UPDATE cultivators SET alchemy_exp = -10, brew_count = 0, qi = 500 WHERE user_id = 'u';
      INSERT INTO user_bonds (guild_id, first, second, points, affection, grudge) VALUES ('g', 'a', 'b', 12, 0, -3);
      INSERT INTO npcs (guild_id, name, gioi_tinh, tinh_cach, tinh_cach_phu, race) VALUES ('g', 'NPC Cu', 1, 1, 2, 'toc_la');
      DELETE FROM schema_migrations;
    `);
    raw.close();

    const next = openStore(file);
    const report = next.repairDatabase(true);
    assert.equal(report.skipped, false);
    const bag = Object.fromEntries(next.bag(G, U).map(({ item, count }) => [item, count]));
    assert.deepEqual(bag, { tu_khi: 3 });

    const person = next.getCultivator(G, U);
    assert.equal(person.qi, 500);
    assert.equal(person.alchemy_exp, 0);
    assert.equal(person.brew_count, 2);

    const bond = next.userBond(G, 'a', 'b');
    assert.deepEqual({ ...bond }, { points: 12, affection: 0, grudge: 0 }); // 0 hợp lệ, không được tự ghi đè

    const npc = next.npcs(G).find((one) => one.name === 'NPC Cu');
    assert.equal(npc.race, 'nhan');
    next.close();
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Windows còn giữ file đang mở.
    }
  }
});
