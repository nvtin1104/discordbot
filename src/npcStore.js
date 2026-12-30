import { vietnamDay } from './attendance.js';
import { natureOf, rollTraits } from './personality.js';
import { BOND, NAMES, NPC, affinity } from './npc.js';
import { REALMS, realmCost, tierFromQi } from './realms.js';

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
`;
const TOP_REALM = REALMS.length - 1;
const TIE_LIMIT = 100;

/**
 * NPC: tu sĩ tự tu luyện theo tính cách, có giới hạn mỗi ngày, tự qua lại với nhau.
 * Nằm ở bảng riêng nên không lẫn vào bảng xếp hạng, quà và linh khí thế giới. Nhận các hàm chung từ cultivationStore.js.
 */
export function createNpcs({ db, sql, transaction, random, between, pick, getOption, setOption, dueGuilds }) {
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
    return news.map((event) => ({ guildId, ...event, told: daily(guildId, 'npc_news', NPC.newsPerDay, now) }));
  }

  /** Các quan hệ đáng kể của một NPC với NPC khác: [{ npc, points, lover }]. */
  const tiesOf = (npc) =>
    sql('SELECT * FROM npc_ties WHERE first = ? OR second = ? ORDER BY lover DESC, ABS(points) DESC').all(npc.id, npc.id)
      .filter(({ points, lover }) => lover || points >= NPC.tie.friend || points <= NPC.tie.foe)
      .map(({ first, second, points, lover }) => ({ npc: sql('SELECT * FROM npcs WHERE id = ?').get(first === npc.id ? second : first), points, lover }));

  return {
    living,
    methods: {
      /**
       * Cho NPC của các máy chủ đã đến giờ hoạt động một lượt. Trả về các chuyện lớn { guildId, kind, npc, other?, told }.
       * kind: rise (lên cảnh giới), late (lên hậu kỳ), fallen, leave, ascend, friend, foe, lover. told: còn trong số tin được báo hôm nay.
       */
      tickNpcs: (now) =>
        transaction(() => {
          const news = dueGuilds('next_npc', NPC, now).flatMap((guildId) => live(guildId, now));
          sql('DELETE FROM npc_bonds WHERE npc_id IN (SELECT id FROM npcs WHERE left_at > 0 AND left_at < ?)').run(now - NPC.keepMs);
          sql('DELETE FROM npcs WHERE left_at > 0 AND left_at < ?').run(now - NPC.keepMs);
          return news;
        }),
      /** Mọi NPC đang có mặt, mạnh nhất trước. */
      npcs: (guildId) => transaction(() => living(guildId)),
    },
    tiesOf,
  };
}
