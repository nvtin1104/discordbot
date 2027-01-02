import { config } from '../config.js';
import { vietnamDay } from '../rules/attendance.js';
import { fight, fighter, monster, speciesOf } from '../rules/combat.js';
import { BEAST_GRUDGE, FEUD, KIN, OVERLORDS, clampGrudge, overlordOf } from '../rules/feud.js';
import { BOND, NAMES, NPC, npcFighter } from '../rules/npc.js';
import { natureOf } from '../rules/personality.js';
import { REALMS } from '../rules/realms.js';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS feuds (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    target TEXT NOT NULL,
    grudge INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id, kind, target)
  );
  CREATE TABLE IF NOT EXISTS npc_elders (
    npc_id INTEGER PRIMARY KEY,
    guild_id TEXT NOT NULL,
    kin TEXT NOT NULL,
    name TEXT NOT NULL,
    realm INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS feud_rest (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    until INTEGER NOT NULL,
    PRIMARY KEY (guild_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS gift_log (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    target TEXT NOT NULL,
    day TEXT NOT NULL,
    count INTEGER NOT NULL,
    PRIMARY KEY (guild_id, user_id, target)
  );
`;

/**
 * Ân oán của người chơi với bề trên của NPC ('elder', target là ID NPC con cháu), loài yêu thú ('beast', target là tên loài)
 * và đại năng yêu thú ('overlord', target là tên). Cừu hận với chính NPC vẫn nằm ở npc_bonds.
 * Gồm cả sự kiện đột kích, trả thù và giới hạn tặng quà.
 */
export function createFeuds({ db, sql, transaction, ensure, random, between, pick, read, addPoints, takePoints, stow, activePeople, dueGuilds, npcs }) {
  db.exec(SCHEMA);

  const grudgeOf = (guildId, userId, kind, target) =>
    sql('SELECT grudge FROM feuds WHERE guild_id = ? AND user_id = ? AND kind = ? AND target = ?').get(guildId, userId, kind, String(target))?.grudge ?? 0;

  function setGrudge(guildId, userId, kind, target, value) {
    const grudge = clampGrudge(value);
    if (!grudge) {
      sql('DELETE FROM feuds WHERE guild_id = ? AND user_id = ? AND kind = ? AND target = ?').run(guildId, userId, kind, String(target));
      return 0;
    }
    sql('INSERT INTO feuds (guild_id, user_id, kind, target, grudge) VALUES (?, ?, ?, ?, ?) ON CONFLICT (guild_id, user_id, kind, target) DO UPDATE SET grudge = excluded.grudge')
      .run(guildId, userId, kind, String(target), grudge);
    return grudge;
  }
  const addGrudge = (guildId, userId, kind, target, amount) =>
    setGrudge(guildId, userId, kind, target, grudgeOf(guildId, userId, kind, target) + amount);

  /** Bề trên của một NPC, chỉ sinh ra khi lần đầu cần tới. Cùng họ với con cháu, trừ sư tôn. */
  function elderOf(npc) {
    const found = sql('SELECT * FROM npc_elders WHERE npc_id = ?').get(npc.id);
    if (found) return found;
    const kin = pick(Object.keys(KIN).map((key) => [key, 1]));
    const given = KIN[kin].gender === 1 ? NAMES.nam : NAMES.nu;
    const family = kin === 'su' ? NAMES.ho[between(0, NAMES.ho.length - 1)] : npc.name.split(' ')[0];
    const names = given.map((name) => `${family} ${name}`).filter((name) => name !== npc.name);
    const realm = Math.min(REALMS.length - 1, npc.realm + FEUD.elder.realm);
    return sql('INSERT INTO npc_elders (npc_id, guild_id, kin, name, realm) VALUES (?, ?, ?, ?, ?) RETURNING *')
      .get(npc.id, npc.guild_id, kin, names[between(0, names.length - 1)], realm);
  }

  /** Cừu hận với một NPC vừa tăng `amount`: bề trên, đạo lữ và bằng hữu của NPC đó cũng giận theo. Chỉ lan một bước. */
  function spread(npc, userId, amount) {
    const { elder, lover, friend } = FEUD.link;
    elderOf(npc);
    addGrudge(npc.guild_id, userId, 'elder', npc.id, amount * elder);
    const ties = sql('SELECT first, second, points, lover FROM npc_ties WHERE (first = ? OR second = ?) AND (lover = 1 OR points >= ?)').all(npc.id, npc.id, NPC.tie.friend);
    for (const tie of ties) {
      const other = sql('SELECT * FROM npcs WHERE id = ? AND left_at = 0').get(tie.first === npc.id ? tie.second : tie.first);
      const extra = Math.round(amount * (tie.lover ? lover : friend));
      if (other && extra > 0) npcs().linkGrudge(other, userId, extra);
    }
  }

  /** Thân hơn với một NPC thì bề trên của họ nguôi bớt. */
  function ease(npc, userId, affection) {
    const amount = Math.round(affection * FEUD.link.ease);
    if (amount > 0 && grudgeOf(npc.guild_id, userId, 'elder', npc.id)) addGrudge(npc.guild_id, userId, 'elder', npc.id, -amount);
  }

  /** Hạ một yêu thú: cả loài ghi hận, đại năng cai quản cũng giận lây. */
  function slain(row, kind, species) {
    const amount = BEAST_GRUDGE[kind] ?? 0;
    if (!amount) return;
    addGrudge(row.guild_id, row.user_id, 'beast', species, amount);
    addGrudge(row.guild_id, row.user_id, 'overlord', overlordOf(row.realm).name, Math.max(1, amount * FEUD.link.overlord));
  }

  const npcById = (id) => sql('SELECT * FROM npcs WHERE id = ? AND left_at = 0').get(Number(id));

  /** Mọi mối thù đang tới mức trả được của một người: [{ type, grudge, npc?, elder?, species?, overlord? }]. */
  function enemies(guildId, userId) {
    const found = sql('SELECT n.*, b.grudge AS hate, b.affection AS liking, b.partner FROM npc_bonds b JOIN npcs n ON n.id = b.npc_id WHERE b.guild_id = ? AND b.user_id = ? AND b.grudge >= ? AND n.left_at = 0')
      .all(guildId, userId, FEUD.hostile)
      .filter(({ partner }) => !partner)
      .map((npc) => ({ type: 'npc', grudge: npc.hate, liking: npc.liking, npc }));
    for (const { kind, target, grudge } of sql('SELECT kind, target, grudge FROM feuds WHERE guild_id = ? AND user_id = ? AND grudge >= ?').all(guildId, userId, FEUD.hostile)) {
      if (kind === 'beast') found.push({ type: 'beast', grudge, species: target });
      else if (kind === 'overlord') {
        const overlord = OVERLORDS.find(({ name }) => name === target);
        if (overlord) found.push({ type: 'overlord', grudge, overlord });
      } else {
        const npc = npcById(target);
        if (npc) found.push({ type: 'elder', grudge, npc, elder: elderOf(npc) });
      }
    }
    return found.sort((a, b) => b.grudge - a.grudge);
  }

  /** NPC tri âm và đạo hữu thân thiết đến tiếp sức, nhiều nhất mỗi bên một người. */
  function helpers(row, enemy, now) {
    const { affection, friend, chance } = FEUD.help;
    const npc = sql('SELECT n.* FROM npc_bonds b JOIN npcs n ON n.id = b.npc_id WHERE b.guild_id = ? AND b.user_id = ? AND (b.partner = 1 OR b.affection >= ?) AND b.grudge < ? AND n.left_at = 0 ORDER BY b.partner DESC, b.affection DESC LIMIT 1')
      .get(row.guild_id, row.user_id, affection, FEUD.hostile);
    const pal = sql(`
      SELECT CASE WHEN first = ? THEN second ELSE first END AS id FROM user_bonds
      WHERE guild_id = ? AND (first = ? OR second = ?) AND affection >= ? ORDER BY affection DESC
    `).all(row.user_id, row.guild_id, row.user_id, row.user_id, friend)
      .map(({ id }) => id)
      .find((id) => activePeople(row.guild_id, now, FEUD.activeMs).some((one) => one.user_id === id));
    return {
      npc: npc && npc.id !== enemy.npc?.id && random() < chance ? npc : null,
      friend: pal && random() < chance ? pal : null,
    };
  }

  const opponent = (row, enemy) => {
    if (enemy.type === 'npc') return npcFighter(enemy.npc);
    if (enemy.type === 'elder') return npcFighter({ realm: enemy.elder.realm, qi: 0, race: enemy.npc.race });
    if (enemy.type === 'beast') return monster(row, 'tinhanh', random, enemy.species);
    return monster(row, 'boss', random, enemy.overlord.name);
  };

  /** Đổi cừu hận của đúng đối thủ vừa đánh. */
  function afterGrudge(row, enemy, value) {
    const { guild_id: guildId, user_id: userId } = row;
    if (enemy.type === 'npc') return npcs().setGrudge(enemy.npc, userId, value);
    const target = { elder: enemy.npc?.id, beast: enemy.species, overlord: enemy.overlord?.name }[enemy.type];
    return setGrudge(guildId, userId, enemy.type, target, value);
  }

  /** Một trận đột kích hoặc trả thù. `revenge`: có thù từ trước. */
  function clash(row, enemy, now, revenge) {
    const { stakes, grudge: change } = FEUD;
    const showdown = enemy.grudge >= FEUD.max;
    const help = helpers(row, enemy, now);
    const me = fighter(row, now);
    const rate = 1 + (help.npc ? FEUD.help.npc : 0) + (help.friend ? FEUD.help.player : 0);
    const side = { ...me, hp: Math.round(me.hp * rate), attack: Math.round(me.attack * rate) };
    const { win } = fight(side, opponent(row, enemy), random);
    const scale = (1 + row.realm * config.find.realmBonus) * (showdown || enemy.type === 'overlord' ? 3 : 1);
    let points = 0;
    let stolen = 0;
    if (win) {
      points = Math.round(between(stakes.min, stakes.max) * scale);
      addPoints(row.guild_id, row.user_id, points, 'Đánh lui kẻ đột kích');
    } else {
      const has = sql('SELECT points FROM members WHERE guild_id = ? AND user_id = ?').get(row.guild_id, row.user_id)?.points ?? 0;
      stolen = Math.min(Math.ceil(has * stakes.share), stakes.cap * (row.realm + 1));
      if (stolen) takePoints(row.guild_id, row.user_id, stolen, 'Bị đột kích');
    }
    let next = enemy.grudge + (win ? change.win : revenge ? -change.settle : change.raid);
    if (showdown) next = change.showdown;
    const grudge = afterGrudge(row, enemy, next);
    if (help.npc) npcs().addAffection(help.npc, row.user_id, FEUD.help.gain);
    if (help.friend) npcs().addUserRelation(row.guild_id, row.user_id, help.friend, { affection: FEUD.help.gain });
    return { kind: showdown ? 'showdown' : revenge ? 'revenge' : 'raid', win, points, stolen, grudge, helpers: help };
  }

  /** Kẻ đột kích vô cớ: một yêu thú hoặc một NPC không thân. */
  function stranger(row) {
    const hostiles = npcs().living(row.guild_id).filter((npc) => {
      const bond = npcs().bondOf(npc, row.user_id);
      return !bond.partner && bond.affection < FEUD.help.affection;
    });
    if (hostiles.length && random() < 0.5) {
      const npc = hostiles[between(0, hostiles.length - 1)];
      return { type: 'npc', grudge: npcs().bondOf(npc, row.user_id).grudge, npc };
    }
    const species = speciesOf(row, monster(row, 'thuong', random).name);
    return { type: 'beast', grudge: grudgeOf(row.guild_id, row.user_id, 'beast', species), species };
  }

  /** Chuyện của một người trong lượt này, hoặc null nếu trời yên biển lặng. */
  function happen(row, now) {
    const { bond: close } = FEUD;
    const list = enemies(row.guild_id, row.user_id);
    const torn = list.find(({ type, grudge, liking }) => type === 'npc' && grudge >= close.torn && liking >= close.affection);
    if (torn) {
      if (random() < close.forgive * (1 + natureOf(torn.npc).warmth * 0.25)) {
        npcs().setGrudge(torn.npc, row.user_id, 0);
        return { kind: 'forgive', enemy: torn };
      }
      return { ...clash(row, torn, now, true), enemy: torn };
    }
    const foe = list.find(({ grudge }) => grudge >= FEUD.max) ?? list.find(({ grudge }) => random() < grudge / FEUD.max);
    if (foe) return { ...clash(row, foe, now, true), enemy: foe };
    const dear = sql('SELECT n.* FROM npc_bonds b JOIN npcs n ON n.id = b.npc_id WHERE b.guild_id = ? AND b.user_id = ? AND b.affection >= ? AND b.grudge < ? AND n.left_at = 0')
      .all(row.guild_id, row.user_id, close.affection, FEUD.hostile);
    if (dear.length && random() < 0.3) {
      const npc = dear[between(0, dear.length - 1)];
      const item = close.gifts[between(0, close.gifts.length - 1)];
      return { kind: 'care', npc, item, count: stow(row, item, 1) };
    }
    if (random() >= FEUD.raidChance) return null;
    const enemy = stranger(row);
    return { ...clash(row, enemy, now, false), enemy };
  }

  /** Lượt ân oán của một máy chủ: nhiều nhất một người gặp chuyện. Ai có thù đã tới đỉnh thì bị tìm trước. */
  function turn(guildId, now) {
    const rested = (userId) => (sql('SELECT until FROM feud_rest WHERE guild_id = ? AND user_id = ?').get(guildId, userId)?.until ?? 0) <= now;
    const people = activePeople(guildId, now, FEUD.activeMs).filter(({ user_id: userId }) => rested(userId));
    if (!people.length) return null;
    const doomed = people.find(({ user_id: userId }) => enemies(guildId, userId)[0]?.grudge >= FEUD.max);
    const row = doomed ?? people[between(0, people.length - 1)];
    ensure(guildId, row.user_id);
    const event = happen(read(guildId, row.user_id), now);
    if (!event) return null;
    sql('INSERT OR REPLACE INTO feud_rest (guild_id, user_id, until) VALUES (?, ?, ?)').run(guildId, row.user_id, now + FEUD.restMs);
    return { guildId, userId: row.user_id, ...event };
  }

  /** Còn tặng được `target` hôm nay không, được thì tính một lần. */
  function takeGiftSlot(guildId, userId, target, now) {
    const day = vietnamDay(now);
    const found = sql('SELECT day, count FROM gift_log WHERE guild_id = ? AND user_id = ? AND target = ?').get(guildId, userId, target);
    const used = found?.day === day ? found.count : 0;
    if (used >= FEUD.gift.perDay) return false;
    sql('INSERT OR REPLACE INTO gift_log (guild_id, user_id, target, day, count) VALUES (?, ?, ?, ?, ?)').run(guildId, userId, target, day, used + 1);
    return true;
  }

  /** NPC rời đi đã lâu thì bỏ bề trên và mối thù đi theo. */
  function prune() {
    sql("DELETE FROM feuds WHERE kind = 'elder' AND CAST(target AS INTEGER) NOT IN (SELECT id FROM npcs)").run();
    sql('DELETE FROM npc_elders WHERE npc_id NOT IN (SELECT id FROM npcs)').run();
  }

  return {
    elderOf,
    spread,
    ease,
    slain,
    takeGiftSlot,
    prune,
    methods: {
      /** Đột kích, trả thù và chuyện tri âm của các máy chủ đã đến giờ. */
      tickFeuds: (now) => transaction(() => dueGuilds('next_feud', FEUD, now).map((guildId) => turn(guildId, now)).filter(Boolean)),
      /** Sổ ân oán: { enemies, simmering, friends, pals }. `simmering` là thù chưa tới mức trả. */
      ledger: (guildId, userId) =>
        transaction(() => {
          const list = enemies(guildId, userId);
          const friends = sql('SELECT n.*, b.affection FROM npc_bonds b JOIN npcs n ON n.id = b.npc_id WHERE b.guild_id = ? AND b.user_id = ? AND b.affection > 0 AND n.left_at = 0 ORDER BY b.affection DESC LIMIT 5').all(guildId, userId);
          const pals = sql(`
            SELECT CASE WHEN first = ? THEN second ELSE first END AS id, affection, grudge FROM user_bonds
            WHERE guild_id = ? AND (first = ? OR second = ?) AND affection > 0 ORDER BY affection DESC LIMIT 5
          `).all(userId, guildId, userId, userId);
          const simmering = sql('SELECT kind, target, grudge FROM feuds WHERE guild_id = ? AND user_id = ? AND grudge < ? ORDER BY grudge DESC LIMIT 5').all(guildId, userId, FEUD.hostile)
            .map((feud) => ({ ...feud, name: feud.kind === 'elder' ? sql('SELECT name FROM npc_elders WHERE npc_id = ?').get(Number(feud.target))?.name : feud.target }))
            .filter(({ name }) => name);
          return { enemies: list, simmering, friends, pals, hostile: BOND.grudge.hostile };
        }),
    },
  };
}
