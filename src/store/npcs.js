import { vietnamDay } from '../rules/attendance.js';
import { natureOf, rollTraits } from '../rules/personality.js';
import { fight, fighter } from '../rules/combat.js';
import { config } from '../config.js';
import { BOND, MEET, NAMES, NPC, affinity, bondLevel, giftPrice, npcFighter } from '../rules/npc.js';
import { REALMS, realmCost, tierFromQi } from '../rules/realms.js';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS npcs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    name TEXT NOT NULL,
    gioi_tinh INTEGER NOT NULL,
    tinh_cach INTEGER NOT NULL,
    tinh_cach_phu INTEGER NOT NULL,
    realm INTEGER NOT NULL DEFAULT 0,
    qi INTEGER NOT NULL DEFAULT 0,
    day TEXT NOT NULL DEFAULT '',
    acts_today INTEGER NOT NULL DEFAULT 0,
    last TEXT NOT NULL DEFAULT '',
    left_at INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS npcs_guild ON npcs (guild_id, left_at);
  CREATE TABLE IF NOT EXISTS npc_ties (
    guild_id TEXT NOT NULL,
    first INTEGER NOT NULL,
    second INTEGER NOT NULL,
    points INTEGER NOT NULL DEFAULT 0,
    lover INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (first, second)
  );
  CREATE TABLE IF NOT EXISTS npc_bonds (
    guild_id TEXT NOT NULL,
    npc_id INTEGER NOT NULL,
    user_id TEXT NOT NULL,
    points INTEGER NOT NULL DEFAULT 0,
    partner INTEGER NOT NULL DEFAULT 0,
    trips INTEGER NOT NULL DEFAULT 0,
    day TEXT NOT NULL DEFAULT '',
    times INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (npc_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS user_bonds (
    guild_id TEXT NOT NULL,
    first TEXT NOT NULL,
    second TEXT NOT NULL,
    points INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, first, second)
  );
`;
const TOP_REALM = REALMS.length - 1;
const TIE_LIMIT = 100;
/** Chuyện khiến NPC mở đàn giảng đạo. */
const LECTURES = new Set(['rise', 'late']);

/**
 * NPC: tu sĩ tự tu luyện theo tính cách, có giới hạn mỗi ngày, tự qua lại với nhau.
 * Nằm ở bảng riêng nên không lẫn vào bảng xếp hạng, quà và linh khí thế giới. Nhận các hàm chung từ cultivation/index.js.
 */
export function createNpcs({ db, sql, transaction, ensure, random, between, pick, getOption, setOption, dueGuilds, read, update, resetDay, grant, activityRate, gainRate, addPoints, takePoints, stow }) {
  db.exec(SCHEMA);

  const save = (npc, changes) => {
    const names = Object.keys(changes);
    sql(`UPDATE npcs SET ${names.map((name) => `${name} = ?`).join(', ')} WHERE id = ?`).run(...Object.values(changes), npc.id);
    Object.assign(npc, changes);
  };
  const present = (guildId) => sql('SELECT * FROM npcs WHERE guild_id = ? AND left_at = 0 ORDER BY realm DESC, qi DESC, id').all(guildId);
  const strongest = (guildId) => sql('SELECT MAX(realm) AS realm FROM cultivators WHERE guild_id = ?').get(guildId)?.realm ?? 0;

  /** Một NPC mới, không vượt cảnh giới người chơi mạnh nhất, không trùng tên người đang có. */
  function arrive(guildId, people) {
    const gender = between(1, 2);
    const names = gender === 1 ? NAMES.nam : NAMES.nu;
    const taken = new Set(people.map(({ name }) => name));
    const all = NAMES.ho.flatMap((family) => names.map((name) => `${family} ${name}`)).filter((name) => !taken.has(name));
    const realm = between(0, strongest(guildId));
    const { tinh_cach: first, tinh_cach_phu: second } = rollTraits(random);
    return sql('INSERT INTO npcs (guild_id, name, gioi_tinh, tinh_cach, tinh_cach_phu, realm, qi, last) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING *')
      .get(guildId, all[Math.floor(random() * all.length)], gender, first, second, realm, Math.floor(random() * 0.8 * realmCost(realm)), 'vừa đặt chân tới vùng đất này');
  }

  /** NPC đang có mặt, bổ sung cho đủ số. */
  function living(guildId) {
    const people = present(guildId);
    if (people.length >= NPC.count) return people;
    while (people.length < NPC.count) people.push(arrive(guildId, people));
    return present(guildId);
  }

  /** Người chơi đủ thân thì giữ chân được NPC. */
  const cherished = (npc) =>
    Boolean(sql('SELECT 1 AS found FROM npc_bonds WHERE npc_id = ? AND (partner = 1 OR points >= ?) LIMIT 1').get(npc.id, BOND.levels[BOND.company.level].points));

  function leave(npc, now) {
    save(npc, { left_at: now });
    sql('DELETE FROM npc_ties WHERE first = ? OR second = ?').run(npc.id, npc.id);
    sql('UPDATE npc_bonds SET trips = 0, partner = 0 WHERE npc_id = ?').run(npc.id);
  }

  const cost = (npc) => realmCost(npc.realm);
  const isFull = (npc) => npc.qi >= cost(npc);
  /** Linh khí một lần tu luyện: theo phần của cảnh giới, hiếu học thì nhanh hơn. */
  function gain(npc, rate = 1) {
    const { qiShare, slow, studyQi } = NPC;
    const amount = (cost(npc) * qiShare * (1 + natureOf(npc).study * studyQi) * (0.7 + random() * 0.6) * rate) / (1 + npc.realm * slow);
    save(npc, { qi: Math.min(cost(npc), npc.qi + Math.round(amount)) });
  }

  /** Quan hệ giữa hai NPC: { points, lover }. Hai người luôn được lưu theo thứ tự số. */
  const pairOf = (a, b) => (a.id < b.id ? [a.id, b.id] : [b.id, a.id]);
  const tieOf = (a, b) => sql('SELECT points, lover FROM npc_ties WHERE first = ? AND second = ?').get(...pairOf(a, b)) ?? { points: 0, lover: 0 };
  const attached = (npc) =>
    Boolean(
      sql('SELECT 1 AS found FROM npc_ties WHERE lover = 1 AND (first = ? OR second = ?) LIMIT 1').get(npc.id, npc.id) ??
        sql('SELECT 1 AS found FROM npc_bonds WHERE npc_id = ? AND partner = 1 LIMIT 1').get(npc.id),
    );

  function saveTie(a, b, { points, lover }) {
    sql('INSERT INTO npc_ties (guild_id, first, second, points, lover) VALUES (?, ?, ?, ?, ?) ON CONFLICT (first, second) DO UPDATE SET points = excluded.points, lover = excluded.lover')
      .run(a.guild_id, ...pairOf(a, b), points, lover);
  }

  /** Hai NPC gặp nhau: hợp tính thì luận đạo hoặc uống trà, không hợp thì tranh cãi hoặc động thủ. Trả về chuyện lớn vừa xảy ra, hoặc null. */
  function mingle(npc, other) {
    const { friend, foe, lover, loverChance } = NPC.tie;
    const before = tieOf(npc, other);
    const good = random() < 0.35 + affinity(npc, other) * 0.55;
    const change = good ? between(5, 12) : -between(5, 12);
    const points = Math.max(-TIE_LIMIT, Math.min(TIE_LIMIT, before.points + change));
    const { study, courage } = natureOf(npc);
    const what = good ? (study > 0 ? 'luận đạo' : 'uống trà đàm đạo') : courage > 0 ? 'động thủ' : 'tranh cãi';
    if (good) for (const person of [npc, other]) gain(person, 0.5);
    save(npc, { last: `${what} cùng ${other.name}` });
    save(other, { last: `${what} cùng ${npc.name}` });
    let news = null;
    let love = before.lover;
    if (points <= foe && before.points > foe) {
      news = 'foe';
      love = 0;
    } else if (good && !love && points >= lover && random() < loverChance && !attached(npc) && !attached(other)) {
      news = 'lover';
      love = 1;
    } else if (points >= friend && before.points < friend) news = 'friend';
    saveTie(npc, other, { points, lover: love });
    return news && { kind: news, npc, other };
  }

  /** Thử lên cảnh giới. Trả về chuyện lớn vừa xảy ra, hoặc null. */
  function breakthrough(npc, now) {
    const { breakChance, breakStep, breakMin, breakLoss, deathChance } = NPC;
    if (random() < Math.max(breakMin, breakChance - npc.realm * breakStep)) {
      save(npc, { realm: npc.realm + 1, qi: 0, last: `đột phá ${REALMS[npc.realm + 1].name} thành công` });
      return { kind: 'rise', npc };
    }
    if (random() < deathChance && !cherished(npc)) {
      leave(npc, now);
      return { kind: 'fallen', npc };
    }
    save(npc, { qi: Math.floor(npc.qi * (1 - breakLoss)), last: 'đột phá thất bại, đang dưỡng thương' });
    return null;
  }

  /** Một việc của NPC, chọn theo tính cách. Trả về chuyện lớn vừa xảy ra, hoặc null. */
  function act(npc, people, now) {
    save(npc, { acts_today: npc.acts_today + 1 });
    const ceiling = Math.min(TOP_REALM, strongest(npc.guild_id) + NPC.lead);
    if (isFull(npc) && npc.realm === TOP_REALM) {
      leave(npc, now);
      return { kind: 'ascend', npc };
    }
    if (isFull(npc) && npc.realm < ceiling) return breakthrough(npc, now);
    if (random() < NPC.leaveChance && !cherished(npc)) {
      leave(npc, now);
      return { kind: 'leave', npc };
    }
    const { study, courage, warmth } = natureOf(npc);
    const lean = { train: study, roam: courage, meet: warmth };
    const what = pick(Object.entries(NPC.acts).map(([key, weight]) => [key, weight * Math.max(0.3, 1 + lean[key] * 0.15)]));
    if (what === 'meet') {
      const others = people.filter((other) => other !== npc && !other.left_at);
      if (others.length) return mingle(npc, others[Math.floor(random() * others.length)]);
    }
    const before = tierFromQi(npc.realm, npc.qi).tier;
    if (what === 'roam' && random() < NPC.roamWoe) {
      save(npc, { qi: Math.floor(npc.qi * 0.97), last: 'lịch luyện gặp yêu thú, bị thương nhẹ' });
      return null;
    }
    gain(npc, what === 'roam' ? 1.3 : 1);
    save(npc, { last: what === 'roam' ? 'lịch luyện trở về, thu hoạch không ít' : 'bế quan tu luyện' });
    const { lectureTier } = NPC;
    return before < lectureTier && tierFromQi(npc.realm, npc.qi).tier >= lectureTier ? { kind: 'late', npc } : null;
  }

  /** Còn được làm việc này hôm nay không, tính theo máy chủ. */
  function daily(guildId, name, limit, now) {
    const today = vietnamDay(now);
    const [day, count] = (getOption(guildId, name) ?? '').split('|');
    const used = day === today ? Number(count) : 0;
    if (used >= limit) return false;
    setOption(guildId, name, `${today}|${used + 1}`);
    return true;
  }

  /** Một lượt của mọi NPC trong máy chủ. */
  function live(guildId, now) {
    const today = vietnamDay(now);
    const people = living(guildId);
    const news = [];
    for (const npc of people) {
      if (npc.left_at) continue;
      if (npc.day !== today) save(npc, { day: today, acts_today: 0 });
      if (npc.acts_today >= NPC.actsPerDay || random() >= NPC.actChance) continue;
      const event = act(npc, people, now);
      if (event) news.push(event);
    }
    living(guildId); // có người rời đi thì người mới vào ngay
    return news.map((event) => ({
      guildId,
      ...event,
      lecture: LECTURES.has(event.kind) && daily(guildId, 'npc_lecture', 1, now),
      told: daily(guildId, 'npc_news', NPC.newsPerDay, now),
    }));
  }

  /** Các quan hệ đáng kể của một NPC với NPC khác: [{ npc, points, lover }]. */
  const tiesOf = (npc) =>
    sql('SELECT * FROM npc_ties WHERE first = ? OR second = ? ORDER BY lover DESC, ABS(points) DESC').all(npc.id, npc.id)
      .filter(({ points, lover }) => lover || points >= NPC.tie.friend || points <= NPC.tie.foe)
      .map(({ first, second, points, lover }) => ({ npc: sql('SELECT * FROM npcs WHERE id = ?').get(first === npc.id ? second : first), points, lover }));

  /** Điểm tương tác của một người chơi với một NPC: { points, partner, trips, day, times }. */
  const bondOf = (npc, userId) =>
    sql('SELECT points, partner, trips, day, times FROM npc_bonds WHERE npc_id = ? AND user_id = ?').get(npc.id, userId) ?? { points: 0, partner: 0, trips: 0, day: '', times: 0 };
  function saveBond(npc, userId, changes) {
    const { points, partner, trips, day, times } = { ...bondOf(npc, userId), ...changes };
    const next = { points: Math.max(BOND.min, points), partner, trips, day, times };
    sql(`
      INSERT INTO npc_bonds (guild_id, npc_id, user_id, points, partner, trips, day, times) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (npc_id, user_id) DO UPDATE SET points = excluded.points, partner = excluded.partner, trips = excluded.trips, day = excluded.day, times = excluded.times
    `).run(npc.guild_id, npc.id, userId, next.points, partner, trips, day, times);
    return next;
  }
  const addBond = (npc, userId, points) => saveBond(npc, userId, { points: bondOf(npc, userId).points + points });

  /** NPC đang đồng hành với người này, hoặc null. */
  function companionOf(row) {
    const npc = sql('SELECT n.*, b.trips FROM npc_bonds b JOIN npcs n ON n.id = b.npc_id WHERE b.guild_id = ? AND b.user_id = ? AND b.trips > 0 AND n.left_at = 0 LIMIT 1').get(row.guild_id, row.user_id);
    return npc ?? null;
  }
  /** Xong một chuyến đi cùng. */
  const travelled = (npc, row) => saveBond(npc, row.user_id, { trips: npc.trips - 1, points: bondOf(npc, row.user_id).points + BOND.company.trip });

  /** Chuyện xảy ra khi gặp NPC trên đường. Tính cách hai bên quyết định: { what, npc, change, bond, item?, count?, grant?, win?, points? }. */
  const encounters = {
    befriend: () => ({}),
    quarrel: () => ({}),
    trade(row) {
      const item = pick(Object.entries(MEET.items));
      return { item, count: stow(row, item, 2) };
    },
    rescue(row) {
      const item = pick(Object.entries(MEET.items));
      return { item, count: stow(row, item, 1) };
    },
    teach: (row, npc, now) => ({ grant: grant(row, Math.round(MEET.teachQi * gainRate(row, now))) }),
    spar(row, npc, now) {
      const { win } = fight(fighter(row, now), npcFighter(npc), random);
      if (!win) return { win };
      const { min, max } = MEET.sparPoints;
      const points = Math.round(between(min, max) * (1 + row.realm * config.find.realmBonus));
      addPoints(row.guild_id, row.user_id, points, `Thắng ${npc.name} tỉ thí`);
      return { win, points };
    },
  };

  /** Có thể gặp một NPC khi đang lịch luyện, người quen dễ gặp hơn. Null nếu không gặp. */
  function meet(row, now) {
    if (!MEET.chance || random() >= MEET.chance * Math.max(0.3, 1 + natureOf(row).warmth * MEET.warmth)) return null;
    const npc = pick(living(row.guild_id).map((one) => [one, 1 + bondLevel(bondOf(one, row.user_id).points)]));
    const [mine, theirs] = [natureOf(row), natureOf(npc)];
    const what = pick(
      Object.entries(MEET.outcomes).map(([key, weight]) => [key, weight * Math.max(0.2, 1 + Object.entries(MEET.traits[key]).reduce((sum, [axis, rate]) => sum + ((mine[axis] + theirs[axis]) / 2) * rate, 0))]),
    );
    const result = encounters[what](row, npc, now);
    // Hợp tính thì thân nhanh hơn, xung đột thì đỡ giận hơn.
    const liking = affinity(row, npc);
    const change = Math.round(MEET.bond[what] * (MEET.bond[what] > 0 ? 0.5 + liking : 1.5 - liking));
    return { what, npc, change, bond: addBond(npc, row.user_id, change), ...result };
  }

  /** Song tu: linh khí nhân như khi nhắn tin. */
  const dualGain = (row, rate, now) => {
    update(row, { dual_today: row.dual_today + 1 });
    return grant(row, Math.round(BOND.dual.qi * activityRate(row, now) * rate));
  };

  /** Các việc người chơi làm với NPC. Trả về { status, ... }, chỉ 'ok' mới tính lượt. */
  const deeds = {
    talk(row, npc) {
      const { min, max } = BOND.talk;
      return { status: 'ok', change: Math.max(1, Math.round(between(min, max) * (0.5 + affinity(row, npc)))), line: random() };
    },
    gift(row, npc) {
      const price = giftPrice(npc);
      if (!takePoints(row.guild_id, row.user_id, price, `Tặng quà ${npc.name}`)) return { status: 'poor', price };
      return { status: 'ok', price, change: between(BOND.gift.min, BOND.gift.max) };
    },
    invite(row, npc, bond) {
      const { level, trips } = BOND.company;
      if (!bond.partner && bondLevel(bond.points) < level) return { status: 'low', level };
      if (bond.trips) return { status: 'with' };
      sql('UPDATE npc_bonds SET trips = 0 WHERE guild_id = ? AND user_id = ?').run(row.guild_id, row.user_id);
      return { status: 'ok', change: 0, trips };
    },
    dual(row, npc, bond, now) {
      const { level, perDay, points, partner } = BOND.dual;
      if (!bond.partner && bondLevel(bond.points) < level) return { status: 'low', level };
      if (row.dual_today >= perDay) return { status: 'done' };
      gain(npc, 2);
      return { status: 'ok', change: points, grant: dualGain(row, bond.partner ? partner : 1, now) };
    },
    /** Kết đạo lữ: mỗi người một đạo lữ, NPC đã có đôi thì không nhận lời. */
    vow(row, npc, bond) {
      if (bond.partner) return { status: 'already' };
      if (bond.points < BOND.partner) return { status: 'far' };
      if (sql('SELECT 1 AS found FROM npc_bonds WHERE guild_id = ? AND user_id = ? AND partner = 1 LIMIT 1').get(row.guild_id, row.user_id)) return { status: 'have' };
      if (attached(npc)) return { status: 'taken' };
      return { status: 'ok', change: 0, partner: 1 };
    },
    /** Chia tay: trở về mức bằng hữu. */
    part(row, npc, bond) {
      if (!bond.partner) return { status: 'none' };
      return { status: 'ok', change: BOND.levels[BOND.company.level].points - bond.points, partner: 0 };
    },
  };
  /** Chia tay không tốn lượt. */
  const FREE = new Set(['part']);

  const start = (guildId, userId, now) => {
    ensure(guildId, userId);
    const row = read(guildId, userId);
    resetDay(row, now);
    return row;
  };
  const find = (guildId, id) => sql('SELECT * FROM npcs WHERE id = ? AND guild_id = ? AND left_at = 0').get(id, guildId);
  const pairOfUsers = (a, b) => (a < b ? [a, b] : [b, a]);
  const closeness = (guildId, a, b) => sql('SELECT points FROM user_bonds WHERE guild_id = ? AND first = ? AND second = ?').get(guildId, ...pairOfUsers(a, b))?.points ?? 0;
  /** Có song tu được không, `people` là người mời và người được mời. */
  function checkPair([from, to]) {
    if (to.songtu_off) return { status: 'off' };
    const done = [from, to].find((row) => row.dual_today >= BOND.dual.perDay);
    return done ? { status: 'done', userId: done.user_id } : { status: 'ok' };
  }

  /** NPC tham gia bí cảnh hoặc tập kích, người gan dạ dễ tham gia hơn. */
  function volunteers(guildId) {
    if (!NPC.allies.max) return [];
    let people = living(guildId);
    return Array.from({ length: between(0, NPC.allies.max) }, () => {
      const npc = pick(people.map((one) => [one, Math.max(0.5, 2 + natureOf(one).courage)]));
      people = people.filter((one) => one !== npc);
      return npc;
    });
  }
  /** Sau một sự kiện chung: NPC tăng tu vi, mọi người chơi tham gia thân với họ hơn. */
  function shared(ids, rows) {
    for (const id of ids) {
      const npc = sql('SELECT * FROM npcs WHERE id = ? AND left_at = 0').get(id);
      if (!npc) continue;
      gain(npc);
      for (const row of rows) addBond(npc, row.user_id, NPC.allies.bond);
    }
  }
  /** Kỳ ngộ linh khí cũng đến với NPC. */
  const bless = (guildId) => present(guildId).forEach((npc) => gain(npc));

  return {
    living,
    volunteers,
    shared,
    bless,
    bondOf,
    byId: (id) => sql('SELECT * FROM npcs WHERE id = ?').get(id),
    companionOf,
    travelled,
    meet,
    methods: {
      /**
       * Cho NPC của các máy chủ đã đến giờ hoạt động một lượt. Trả về các chuyện lớn { guildId, kind, npc, other?, told }.
       * kind: rise (lên cảnh giới), late (lên hậu kỳ), fallen, leave, ascend, friend, foe, lover. told: còn trong số tin được báo hôm nay. lecture: NPC đó mở đàn giảng đạo.
       */
      tickNpcs: (now) =>
        transaction(() => {
          const due = dueGuilds('next_npc', NPC, now);
          if (!due.length) return [];
          const news = due.flatMap((guildId) => live(guildId, now));
          sql('DELETE FROM npc_bonds WHERE npc_id IN (SELECT id FROM npcs WHERE left_at > 0 AND left_at < ?)').run(now - NPC.keepMs);
          sql('DELETE FROM npcs WHERE left_at > 0 AND left_at < ?').run(now - NPC.keepMs);
          return news;
        }),
      /** Mọi NPC đang có mặt, mạnh nhất trước. */
      npcs: (guildId) => transaction(() => living(guildId)),
      /** Mọi NPC kèm quan hệ với người này, thân nhất trước: [{ npc, bond }]. */
      acquaintances: (guildId, userId) =>
        transaction(() =>
          living(guildId)
            .map((npc) => ({ npc, bond: bondOf(npc, userId) }))
            .sort((a, b) => b.bond.partner - a.bond.partner || b.bond.points - a.bond.points),
        ),
      /** Một NPC: { npc, bond, ties, used, total, dual }, hoặc null nếu đã rời đi. `used`, `total`: lượt đã dùng hôm nay với NPC này và với mọi NPC. */
      npcInfo: (guildId, userId, id, now) =>
        transaction(() => {
          const npc = find(guildId, id);
          if (!npc) return null;
          const row = start(guildId, userId, now);
          const bond = bondOf(npc, userId);
          return { npc, bond, ties: tiesOf(npc), used: bond.day === vietnamDay(now) ? bond.times : 0, total: row.npc_today, dual: row.dual_today };
        }),

      /**
       * Người chơi làm một việc với NPC, xem `deeds`. Kết quả { status, npc, change, bond, ... }.
       * status: ok, gone (đã rời đi), tired (hết lượt với NPC này), limit (hết lượt hôm nay), hoặc lý do riêng của từng việc.
       */
      befriend: (guildId, userId, id, deed, now) =>
        transaction(() => {
          const npc = find(guildId, id);
          if (!npc) return { status: 'gone' };
          const row = start(guildId, userId, now);
          const bond = bondOf(npc, userId);
          const today = vietnamDay(now);
          const used = bond.day === today ? bond.times : 0;
          const free = FREE.has(deed);
          if (!free && used >= BOND.perNpc) return { status: 'tired', npc };
          if (!free && row.npc_today >= BOND.perDay) return { status: 'limit', npc };
          const result = deeds[deed](row, npc, bond, now);
          if (result.status !== 'ok') return { ...result, npc };
          if (!free) update(row, { npc_today: row.npc_today + 1 });
          const next = saveBond(npc, userId, {
            points: bond.points + result.change,
            partner: result.partner ?? bond.partner,
            ...(result.trips && { trips: result.trips }),
            ...(!free && { day: today, times: used + 1 }),
          });
          return { ...result, npc, bond: next, levelUp: result.change > 0 && bondLevel(next.points) > bondLevel(bond.points) };
        }),

      /** Điểm tương tác giữa hai người chơi. */
      closeness,
      /** Có mời được không: { status: 'ok' | 'off' (người được mời từ chối hết) | 'done' (kèm userId của người đã song tu hôm nay) }. */
      canPair: (guildId, from, to, now) => transaction(() => checkPair([from, to].map((userId) => start(guildId, userId, now)))),
      /** Hai người chơi song tu, chỉ gọi khi người được mời đã đồng ý: như canPair, 'ok' thì kèm { grants: [linh khí người mời, người được mời], points }. */
      pair: (guildId, from, to, now) =>
        transaction(() => {
          const people = [from, to].map((userId) => start(guildId, userId, now));
          const check = checkPair(people);
          if (check.status !== 'ok') return check;
          const { closeStep, closeMax, points: more } = BOND.dual;
          const rate = 1 + Math.min(closeness(guildId, from, to) * closeStep, closeMax);
          const grants = people.map((row) => dualGain(row, rate, now));
          sql('INSERT INTO user_bonds (guild_id, first, second, points) VALUES (?, ?, ?, ?) ON CONFLICT (guild_id, first, second) DO UPDATE SET points = points + excluded.points').run(guildId, ...pairOfUsers(from, to), more);
          return { status: 'ok', grants, points: closeness(guildId, from, to), change: more };
        }),
    },
  };
}
