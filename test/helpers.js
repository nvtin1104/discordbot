import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../src/config.js';
import { createApi } from '../src/features/api.js';
import { createFeatures } from '../src/features/index.js';
import { connect, openStore } from '../src/node/db.js';
import { planOf } from '../src/rules/forge.js';
import { ITEMS } from '../src/rules/items.js';
import { MEET, NPC } from '../src/rules/npc.js';
import { DEFAULT_ROOT, REALMS, costRate, pathsFrom, quest as questOf, realmCost } from '../src/rules/realms.js';

// Xúc xắc trong các test này tính theo người trung tính, không gặp NPC. Tính cách và NPC có test riêng.
MEET.chance = 0;
NPC.allies.max = 0;
config.personality.enabled = false; // xúc xắc ở đây tính theo người trung tính, tính cách có test riêng

export const G = 'g';
export const U = 'u';
export const NOW = Date.parse('2026-01-01T05:00:00Z');
export const MINUTE = 60_000;
export const DAY = 86_400_000;
export const JOINED = NOW - 1000 * DAY;

/** Store với bộ sinh ngẫu nhiên điều khiển được. Mặc định 0,5: không nhặt được gì, đột phá đầu thành công. */
export function make({ autoCheckIn = false } = {}) {
  const dice = { value: 0.5, next: [] };
  const db = new DatabaseSync(':memory:');
  const store = connect(db, () => dice.next.shift() ?? dice.value);
  const sent = [];
  const roles = [];
  const blocked = new Set();
  const api = createApi(async (method, path, body) => {
    if (blocked.has(path)) throw new Error('thiếu quyền');
    sent.push({ method, path, body: JSON.stringify(body) });
    return { id: `m${sent.length}` };
  });
  const features = createFeatures({ store, api, syncRoles: async (target) => void roles.push(target), sleep: async () => {}, autoCheckIn });
  let counter = 0;
  /** Coi như hôm nay đã nhận rất nhiều linh khí, để linh khí mất chỉ còn giới hạn theo cảnh giới. */
  const earn = (user = U) => db.prepare('UPDATE cultivators SET earned_today = 1e12 WHERE user_id = ?').run(user);
  /** Đặt cảnh giới, bỏ qua đột phá. */
  const ascend = (user, realm) => db.prepare('UPDATE cultivators SET realm = ?, truc_co = 1, kim_dan = 1 WHERE user_id = ?').run(realm, user);
  /** Mua đan dụ yêu và lắp vào ô, không làm đổi số linh thạch. */
  const charm = (user = U, item = 'phu_thuong', count = 1) => {
    store.adjust(G, user, ITEMS[item].price * count);
    assert.equal(store.buy(G, user, item, count), 'ok');
    assert.equal(store.loadLure(G, user, item).status, 'ok');
  };
  /** Dụ một yêu thú để đánh. */
  const hunt = (user = U, kind = 'thuong', at = NOW) => {
    charm(user, config.journey.kinds[kind].lure);
    return store.roam(G, user, at);
  };
  const act = async (user, type, data) => {
    counter += 1;
    const before = sent.length;
    const interaction = {
      id: `i${counter}`, application_id: 'app', token: 't', type, guild_id: G, channel_id: 'c',
      member: { user: { id: user, username: user }, permissions: '0', joined_at: new Date(JOINED).toISOString() }, data,
    };
    assert.equal(await features.handle(interaction, {}), true);
    return sent.slice(before).map(({ path, body }) => `${path} ${body}`).join('\n');
  };
  return {
    earn,
    ascend,
    store, db, features, sent, roles, dice, blocked, charm, hunt,
    run: (user, name, options = {}) =>
      act(user, 2, { name, options: Object.entries(options).map(([key, value]) => ({ name: key, value })) }),
    press: (user, customId, values) => act(user, 3, { custom_id: customId, values }),
    /** Nhắn tin đến khi đủ linh khí. */
    fill(user = U, extra = 0) {
      const person = store.getCultivator(G, user);
      store.adjust(G, user, 0);
      let guard = 0;
      while (store.getCultivator(G, user).qi < realmCost(person.realm, costRate(person)) + extra && guard < 100_000) {
        store.idle(G, user, 12.5 * 2 ** person.realm, NOW); // cảnh giới cao cần nhiều hơn, tăng để test chạy nhanh
        guard += 1;
      }
    },
    quest(user = U, count = config.breakthrough.messages, start = NOW) {
      for (let i = 0; i < count; i += 1) store.chat(G, user, start + i * MINUTE);
    },
    /** Đủ đan và Yêu Đan cho cảnh giới hiện tại. */
    supply(user = U) {
      const { realm } = store.getCultivator(G, user);
      store.adjust(G, user, ITEMS[REALMS[realm + 1].pill].price);
      store.buy(G, user, REALMS[realm + 1].pill, 1);
      dice.value = 0.2; // đánh trước, thắng yêu thú thường và luôn rơi Yêu Đan
      const need = questOf(realm);
      db.prepare('INSERT INTO formulas (guild_id, user_id, formula, exp, successes) VALUES (?, ?, ?, 1, 1) ON CONFLICT (guild_id, user_id, formula) DO UPDATE SET exp = MAX(exp, 1), successes = MAX(successes, 1)')
        .run(G, user, REALMS[realm + 1].pill);
      db.prepare('UPDATE cultivators SET brew_count = MAX(brew_count, ?) WHERE guild_id = ? AND user_id = ?').run(need.brews, G, user);
      const fights = need.cores;
      for (let i = 0; i < fights; i += 1) {
        // Cảnh giới cao phải đánh nhiều, bán bớt để túi còn chỗ.
        if (realm && fights - i === need.cores) store.sellAll(G, user, 'yeu_dan');
        assert.equal(hunt(user, 'thuong', NOW + (realm * 100 + i) * DAY).win, true);
      }
      dice.value = 0.5;
    },
    /** Cho vật phẩm bằng cách thả cơ duyên rồi nhận, đan bán thì mua. */
    gather(items, user = U) {
      for (const [item, count] of Object.entries(items)) {
        for (let i = 0; i < count; i += 1) {
          if (ITEMS[item].price) {
            store.adjust(G, user, ITEMS[item].price);
            assert.equal(store.buy(G, user, item, 1), 'ok');
            continue;
          }
          const event = store.addEvent(G, 'c', { kind: 'drop', item }, NOW);
          store.joinEvent(event.id, G, user, NOW);
          store.settleEvents(event.expiresAt);
        }
      }
    },
    needs: (at = NOW, joined = JOINED) => store.requirements(G, U, at, joined),
    /** Mặc định là phẩm thấp nhất. */
    go: (path = Object.keys(pathsFrom(store.getCultivator(G, U).realm))[0], at = NOW) => store.breakthrough(G, U, path, at, JOINED),
  };
}

/** Dữ liệu có sẵn để sửa trực tiếp cảnh giới của người chơi. */
export function withPeople(rows, check) {
  const dir = mkdtempSync(join(tmpdir(), 'bot-'));
  try {
    const path = join(dir, 'bot.db');
    openStore(path).close();
    const db = new DatabaseSync(path);
    for (const [id, changes] of Object.entries(rows)) {
      const row = { guild_id: G, user_id: id, root: DEFAULT_ROOT, ...changes };
      const names = Object.keys(row);
      db.prepare(`INSERT INTO cultivators (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`).run(...Object.values(row));
    }
    db.close();
    const store = openStore(path);
    try {
      check(store);
    } finally {
      store.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Người chơi có sẵn đan phương, thông thạo và kinh nghiệm đan sư. */
export function alchemist({ store, db }, formulas, exp = 0) {
    store.getCultivator(G, U);
  db.prepare('UPDATE cultivators SET alchemy_exp = ? WHERE user_id = ?').run(exp, U);
  for (const [key, used] of Object.entries(formulas)) db.prepare('INSERT INTO formulas (guild_id, user_id, formula, exp) VALUES (?, ?, ?, ?)').run(G, U, key, used);
}

/** Khai lò rồi mở lò ngay khi đủ giờ, trả về kết quả luyện. `dice` là xúc xắc lúc mở lò. */
export function brewed({ store, dice }, recipe, count, rolls) {
  const { status, endsAt } = store.brew(G, U, recipe, count, NOW);
  assert.equal(status, 'ok');
  assert.deepEqual(store.finishCrafts(endsAt - 1), []);
  dice.next = [...rolls];
  const [{ result }] = store.finishCrafts(endsAt);
  dice.next = [];
  return result;
}

/** Cho đủ nguyên liệu luyện một món. */
export function stock(db, target) {
  for (const [item, count] of Object.entries(planOf(target).items)) {
    db.prepare('INSERT INTO inventory VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET count = excluded.count').run(G, U, item, count);
  }
}

/** Đặt số vật phẩm trong túi. */
export function put(db, items) {
  for (const [item, count] of Object.entries(items)) {
    db.prepare('INSERT INTO inventory VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET count = excluded.count').run(G, U, item, count);
  }
}

export const bagged = (store) => Object.fromEntries(store.bag(G, U).map(({ item, count }) => [item, count]));

/** Cho một vật phẩm không bán, qua cơ duyên một người nhận. */
export function give(store, user, item, count = 1) {
  for (let i = 0; i < count; i += 1) {
    const event = store.addEvent(G, 'c', { item }, NOW);
    store.joinEvent(event.id, G, user, NOW);
    store.settleEvents(event.expiresAt);
  }
}

/** Đặt sẵn cơ duyên cho một người bằng cách vượt bí cảnh, với xúc xắc luôn trúng. */
export function offerFor({ store, dice }, user, now) {
  dice.value = 0;
  const event = store.addEvent(G, 'c', { kind: 'secretRealm' }, now);
  store.joinEvent(event.id, G, user, now);
  const { offer } = store.settleEvents(event.expiresAt)[0].shares[0];
  dice.value = 0.5;
  return { offer, at: event.expiresAt };
}

/** Cho một người vượt qua sự kiện `kind`, trả về đề nghị nhận được. */
export function pass({ store, dice }, kind, user, now) {
  const event = store.addEvent(G, 'c', { kind }, now);
  store.joinEvent(event.id, G, user, now);
  dice.value = 0;
  const [result] = store.settleEvents(event.expiresAt);
  dice.value = 0.5;
  return result.shares.find(({ userId }) => userId === user).offer;
}
