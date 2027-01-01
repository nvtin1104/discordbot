import { config } from '../config.js';
import { attributeBonus } from '../rules/attributes.js';
import { enlightened } from '../rules/insight.js';
import { PHYSIQUES } from '../rules/physiques.js';
import { legacyChoice } from '../rules/personality.js';
import { priceFor } from '../rules/renown.js';
import { EXOTICS, RECIPES, applyChange, costOf, fortuneChanges } from '../rules/roots.js';
import {
  DEFAULT_SKILL,
  SKILLS,
  fitsTechnique,
  isPassive,
  isSkill,
  loadoutOf,
  priceOf,
  skillLevel,
  slotsOf,
} from '../rules/skills.js';
import { tired, willOf } from '../rules/journey.js';
import { DEFAULT_TECHNIQUE, ELEMENTS, GRADES, TECHNIQUES, elementsOf, fitOf, isTechnique, levelOf } from '../rules/techniques.js';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS techniques (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    technique TEXT NOT NULL,
    exp INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id, technique)
  );
  CREATE TABLE IF NOT EXISTS skills (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    skill TEXT NOT NULL,
    exp INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id, skill)
  );
  CREATE TABLE IF NOT EXISTS loadouts (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    element TEXT NOT NULL,
    slot INTEGER NOT NULL,
    skill TEXT NOT NULL,
    PRIMARY KEY (guild_id, user_id, element, slot)
  );
  CREATE TABLE IF NOT EXISTS recipes (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    recipe TEXT NOT NULL,
    PRIMARY KEY (guild_id, user_id, recipe)
  );
  CREATE TABLE IF NOT EXISTS offers (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    value TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );
`;
const KEYS = Object.keys(ELEMENTS);

/** Công pháp, kỹ năng và cơ duyên nhận thể chất, linh căn. Nhận các hàm chung từ cultivation/index.js. */
export function createTalents({ db, sql, transaction, ensure, takePoints, random, pick, read, update, stow, countItem, takeItem }) {
  db.exec(SCHEMA);
  const choose = (items) => items[Math.floor(random() * items.length)];
  const owner = (row) => [row.guild_id, row.user_id];

  const techniqueRows = (row) =>
    new Map(
      sql('SELECT technique, exp FROM techniques WHERE guild_id = ? AND user_id = ?')
        .all(...owner(row))
        .map(({ technique, exp }) => [technique, exp]),
    ).set(DEFAULT_TECHNIQUE, techniqueExp(row, DEFAULT_TECHNIQUE));
  const techniqueExp = (row, key) =>
    sql('SELECT exp FROM techniques WHERE guild_id = ? AND user_id = ? AND technique = ?').get(...owner(row), key)?.exp ?? 0;
  /** Kỹ năng đã học: Map khóa -> thuần thục. Ai cũng biết kỹ năng cơ bản. */
  function skillRows(row) {
    const rows = new Map([[DEFAULT_SKILL, 0]]);
    for (const { skill, exp } of sql('SELECT skill, exp FROM skills WHERE guild_id = ? AND user_id = ?').all(...owner(row))) {
      rows.set(skill, exp);
    }
    return rows;
  }
  /** Các ô kỹ năng của bộ đang dùng: Map ô -> khóa, kể cả ô chưa mở. */
  const slotRows = (row, element = loadoutOf(row.technique)) =>
    new Map(
      sql('SELECT slot, skill FROM loadouts WHERE guild_id = ? AND user_id = ? AND element = ? ORDER BY slot')
        .all(...owner(row), element)
        .map(({ slot, skill }) => [slot, skill]),
    );

  /** Kỹ năng đã học và các ô vừa đọc của từng `row`, để train tính tiếp mà không phải đọc lại. */
  const loaded = new WeakMap();

  /** Gắn công pháp chủ tu và các kỹ năng đang dùng vào người tu luyện vừa đọc. */
  function attach(row) {
    row.technique_exp = techniqueExp(row, row.technique);
    loaded.set(row, { known: skillRows(row), slots: slotRows(row) });
    return equipSkills(row);
  }

  /** Tính các kỹ năng đang dùng và bị động từ những gì đã đọc ở attach. */
  function equipSkills(row) {
    const { known, slots: rows } = loaded.get(row);
    const slots = [...rows].filter(([slot, key]) => slot <= slotsOf(row.technique_exp) && known.has(key));
    const equipped = slots.length ? slots.map(([, key]) => key) : [DEFAULT_SKILL];
    row.skills = equipped.map((key) => ({ key, level: skillLevel(known.get(key), row.technique_exp) }));
    row.passives = [...known.keys()].filter((key) => isPassive(key) && fitsTechnique(key, row.technique));
    return row;
  }

  function addTechniqueExp(row, key, exp) {
    sql(
      'INSERT INTO techniques (guild_id, user_id, technique, exp) VALUES (?, ?, ?, ?) ON CONFLICT (guild_id, user_id, technique) DO UPDATE SET exp = exp + excluded.exp',
    ).run(...owner(row), key, exp);
  }
  function addSkillExp(row, key, exp) {
    sql(
      'INSERT INTO skills (guild_id, user_id, skill, exp) VALUES (?, ?, ?, ?) ON CONFLICT (guild_id, user_id, skill) DO UPDATE SET exp = exp + excluded.exp',
    ).run(...owner(row), key, exp);
  }
  function setSlotRow(row, element, slot, key) {
    sql(
      'INSERT INTO loadouts (guild_id, user_id, element, slot, skill) VALUES (?, ?, ?, ?, ?) ON CONFLICT (guild_id, user_id, element, slot) DO UPDATE SET skill = excluded.skill',
    ).run(...owner(row), element, slot, key);
  }

  /** Học một kỹ năng và lắp vào ô trống đầu tiên của hệ đó. Đã biết thì cộng `exp`. Trả về đã biết từ trước hay chưa. */
  function gainSkill(row, key, exp = 0) {
    const known = skillRows(row).has(key);
    addSkillExp(row, key, known ? exp : 0);
    if (!known && !isPassive(key)) {
      const element = SKILLS[key].element ?? 'vo';
      const used = slotRows(row, element);
      const free = config.skill.slotLevels.map((_, index) => index + 1).find((slot) => !used.has(slot));
      if (free) setSlotRow(row, element, free, key);
    }
    attach(row);
    return known;
  }

  /** Học công pháp mới kèm kỹ năng của nó, kế thừa một phần thuần thục cao nhất cùng hệ. */
  function gainTechnique(row, key) {
    const { element, skill } = TECHNIQUES[key];
    const same = [...techniqueRows(row)].filter(([other]) => TECHNIQUES[other]?.element === element).map(([, exp]) => exp);
    addTechniqueExp(row, key, Math.floor(Math.max(0, ...same) * config.technique.inherit));
    gainSkill(row, skill);
  }

  /** Bí Tịch: một công pháp ngẫu nhiên. Đã biết thì thành thuần thục. */
  function readBook(row, grades, now) {
    const grade = pick(Object.entries(grades));
    return learn(row, choose(Object.keys(TECHNIQUES).filter((key) => TECHNIQUES[key].grade === grade && !TECHNIQUES[key].special)), now);
  }

  /** Học công pháp tốn tinh lực, không đủ thì trừ tới hết. */
  const strain = (row, now) => update(row, tired(row, config.technique.learnWill, now));

  /** Học một công pháp, đã biết thì thành thuần thục: { technique, known }. */
  function learn(row, technique, now) {
    strain(row, now);
    const known = techniqueRows(row).has(technique);
    if (known) addTechniqueExp(row, technique, config.technique.bookExp);
    else gainTechnique(row, technique);
    attach(row);
    return { technique, known };
  }

  /** Luyện công pháp đặc biệt bằng đan của nó. Trả về đã biết từ trước hay chưa. */
  function study(row, key, now) {
    strain(row, now);
    const known = techniqueRows(row).has(key);
    if (known) addTechniqueExp(row, key, config.technique.studyExp);
    else gainTechnique(row, key);
    attach(row);
    return known;
  }
  const mastered = (row, key) => levelOf(techniqueExp(row, key)) >= config.technique.maxLevel;

  /** Ngọc Giản: một kỹ năng phụ hoặc tuyệt kỹ, ưu tiên hệ của linh căn. */
  function readJade(row) {
    const type = pick(Object.entries(config.skill.book));
    const own = random() < config.skill.ownElement;
    const element = choose(own ? elementsOf(row.elements) : [...KEYS, null]);
    const skill = choose(Object.keys(SKILLS).filter((key) => SKILLS[key].element === element && SKILLS[key].type === type));
    return { skill, known: gainSkill(row, skill, config.skill.bookExp) };
  }

  /** Thuần thục từ hoạt động: công pháp chủ tu và các kỹ năng đang lắp cùng tăng. */
  function train(row, base) {
    const exp = enlightened(row, base, random);
    const { known } = loaded.get(row);
    addTechniqueExp(row, row.technique, exp);
    row.technique_exp += exp;
    for (const { key } of row.skills) {
      addSkillExp(row, key, exp);
      known.set(key, known.get(key) + exp);
    }
    equipSkills(row);
  }

  /**
   * Bình cảnh: tốn tinh lực để tu công pháp chủ tu, đã đại thành thì tới công pháp phẩm cao nhất chưa đại thành.
   * Trả về { technique, exp, level? }, `level` là cấp vừa lên. Null nếu thiếu tinh lực hoặc đã đại thành tất cả.
   */
  function comprehend(row, exp, now) {
    const { will, exp: rate, reserve } = config.technique.focus;
    if (willOf(row, now).now < reserve + will) return null;
    const rows = techniqueRows(row);
    const open = [...rows.keys()].filter((key) => isTechnique(key) && levelOf(rows.get(key)) < config.technique.maxLevel);
    const best = open.toSorted((a, b) => GRADES[TECHNIQUES[b].grade].rate - GRADES[TECHNIQUES[a].grade].rate)[0];
    const technique = open.includes(row.technique) ? row.technique : best;
    if (!technique) return null;
    update(row, tired(row, will, now));
    const gained = enlightened(row, exp * rate, random);
    addTechniqueExp(row, technique, gained);
    attach(row);
    const level = levelOf(rows.get(technique) + gained);
    return { technique, exp: gained, ...(level > levelOf(rows.get(technique)) && { level }) };
  }

  /** Thể chất khác cùng phẩm với thể chất hiện tại, hoặc null nếu không có. */
  function siblingPhysique(row) {
    const grade = PHYSIQUES[row.physique]?.grade;
    const others = Object.keys(PHYSIQUES).filter((key) => key !== row.physique && PHYSIQUES[key].grade === grade);
    return others.length ? choose(others) : null;
  }

  const recipesOf = (row) =>
    sql('SELECT recipe FROM recipes WHERE guild_id = ? AND user_id = ?')
      .all(...owner(row))
      .map(({ recipe }) => recipe);

  /** Linh Căn Cổ Phương: học một phương thuốc chưa biết, biết hết rồi thì được một dị vật. */
  function readRecipe(row) {
    const known = recipesOf(row);
    const unknown = Object.keys(RECIPES).filter((key) => !known.includes(key));
    if (!unknown.length) {
      const exotic = choose(EXOTICS);
      return { exotic, left: !stow(row, exotic) };
    }
    const recipe = choose(unknown);
    sql('INSERT INTO recipes (guild_id, user_id, recipe) VALUES (?, ?, ?)').run(...owner(row), recipe);
    return { recipe };
  }

  /** Tạo một cơ duyên thể chất hoặc linh căn, chờ chủ nhân chọn: { id, kind, value, expires_at }. */
  function createOffer(row, now) {
    const { physiqueShare, grades, openMs } = config.fortune;
    const kind = random() < physiqueShare ? 'physique' : 'root';
    let value;
    if (kind === 'physique') {
      const grade = pick(Object.entries(grades));
      const others = Object.keys(PHYSIQUES).filter((key) => PHYSIQUES[key].grade === grade && key !== row.physique);
      // Thần phẩm chỉ có một: đã có rồi thì nhận Thánh phẩm.
      value = choose(others.length ? others : Object.keys(PHYSIQUES).filter((key) => PHYSIQUES[key].grade === 'thanh'));
    } else {
      value = JSON.stringify(applyChange(row, pick(fortuneChanges(row))));
    }
    return saveOffer(row, kind, value, now, openMs);
  }

  /** Lưu một đề nghị. Truyền thừa không tính vào giới hạn và không bị xóa khi hết hạn, vì settleLegacies sẽ tự nhận. */
  function saveOffer(row, kind, value, now, openMs) {
    sql("DELETE FROM offers WHERE expires_at <= ? AND kind <> 'legacy'").run(now);
    const offer = { id: crypto.randomUUID(), kind, value, expires_at: now + openMs };
    sql('INSERT INTO offers (id, guild_id, user_id, kind, value, expires_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      offer.id, ...owner(row), kind, value, offer.expires_at,
    );
    sql(
      "DELETE FROM offers WHERE guild_id = ? AND user_id = ? AND kind <> 'legacy' AND id NOT IN (SELECT id FROM offers WHERE guild_id = ? AND user_id = ? AND kind <> 'legacy' ORDER BY expires_at DESC, rowid DESC LIMIT ?)",
    ).run(...owner(row), ...owner(row), config.fortune.maxOffers);
    return parse(offer);
  }
  const parse = (offer) => ({ ...offer, value: offer.kind === 'physique' ? offer.value : JSON.parse(offer.value) });

  /** Vài khóa khác nhau trong `keys`, phẩm bốc theo trọng số. Hết khóa ở phẩm đó thì bốc phẩm khác. */
  function draw(keys, gradeOf, grades, count) {
    const left = [...keys];
    const drawn = [];
    while (drawn.length < count) {
      const weights = Object.entries(grades).filter(([grade]) => left.some((key) => gradeOf(key) === grade));
      if (!weights.length) break;
      const grade = pick(weights);
      const key = choose(left.filter((one) => gradeOf(one) === grade));
      left.splice(left.indexOf(key), 1);
      drawn.push(key);
    }
    return drawn;
  }

  /** Truyền thừa: vài công pháp để chọn một. Chưa biết và hợp linh căn đứng trước, vì hết giờ thì tự nhận cái đầu. */
  function offerLegacy(row, now) {
    const { choices, chooseMs, grades } = config.legacy;
    const known = techniqueRows(row);
    const keys = Object.keys(TECHNIQUES).filter((key) => !TECHNIQUES[key].special);
    const score = (key) => (known.has(key) ? 0 : 10) + fitOf(key, row.elements);
    const drawn = draw(keys, (key) => TECHNIQUES[key].grade, grades, choices).sort((a, b) => score(b) - score(a));
    return saveOffer(row, 'legacy', JSON.stringify(drawn), now, chooseMs);
  }

  /** Tẩy thể: vài thể chất để chọn một, hoặc giữ thể chất cũ. */
  function offerBody(row, now) {
    const keys = Object.keys(PHYSIQUES).filter((key) => key !== row.physique);
    const drawn = draw(keys, (key) => PHYSIQUES[key].grade, config.fortune.grades, config.body.choices);
    return saveOffer(row, 'body', JSON.stringify(drawn), now, config.fortune.openMs);
  }

  /** Thử vận: trả về cơ duyên vừa nhận hoặc null. `pity` là lần này có tính vào bảo hiểm không. */
  function tryFortune(row, chance, now, { pity = false } = {}) {
    if (!chance) return null;
    if (!(pity && row.pity >= config.fortune.pity) && random() >= chance * (1 + attributeBonus(row, 'fortuneRate'))) {
      if (pity) update(row, { pity: row.pity + 1 });
      return null;
    }
    update(row, { pity: 0 });
    return createOffer(row, now);
  }

  const dropRootOffers = (row) =>
    sql("DELETE FROM offers WHERE guild_id = ? AND user_id = ? AND kind = 'root'").run(...owner(row));

  return {
    attach,
    train,
    comprehend,
    study,
    mastered,
    readBook,
    readJade,
    readRecipe,
    siblingPhysique,
    tryFortune,
    offerLegacy,
    offerBody,
    dropRootOffers,

    methods: {
      /** Các công pháp đã học, theo thứ tự danh mục: { row, known: [{ key, exp, level }] }. */
      techniques: (guildId, userId) =>
        transaction(() => {
          const row = read(guildId, userId);
          const rows = techniqueRows(row);
          const known = Object.keys(TECHNIQUES)
            .filter((key) => rows.has(key))
            .map((key) => ({ key, exp: rows.get(key), level: levelOf(rows.get(key)) }));
          return { row, known };
        }),

      /** Đổi công pháp chủ tu: { status: 'ok' | 'none' (chưa học) | 'same' | 'wait', at? }. */
      equip: (guildId, userId, key, now) =>
        transaction(() => {
          const row = read(guildId, userId);
          if (!isTechnique(key) || !techniqueRows(row).has(key)) return { status: 'none' };
          if (key === row.technique) return { status: 'same' };
          if (row.technique_at > now) return { status: 'wait', at: row.technique_at };
          update(row, { technique: key, technique_at: now + config.technique.switchMs });
          return { status: 'ok' };
        }),

      /** Mua công pháp Hoàng phẩm: 'ok', 'poor', 'will' (thiếu tinh lực), 'known' hoặc 'none' (không bán). */
      buyTechnique: (guildId, userId, key, now = Date.now()) =>
        transaction(() => {
          if (!isTechnique(key) || TECHNIQUES[key].grade !== 'hoang') return 'none';
          ensure(guildId, userId);
          const row = read(guildId, userId);
          if (techniqueRows(row).has(key)) return 'known';
          if (willOf(row, now).now < config.technique.learnWill) return 'will';
          if (!takePoints(guildId, userId, priceFor(row, config.technique.price), `Mua ${TECHNIQUES[key].name}`)) return 'poor';
          strain(row, now);
          gainTechnique(row, key);
          return 'ok';
        }),

      /** Kỹ năng đã học và các ô đang mở: { row, known: [{ key, exp, level }], slots: [khóa hoặc null] }. */
      skills: (guildId, userId) =>
        transaction(() => {
          const row = read(guildId, userId);
          const rows = skillRows(row);
          const used = slotRows(row);
          const known = Object.keys(SKILLS)
            .filter((key) => rows.has(key))
            .map((key) => ({ key, exp: rows.get(key), level: skillLevel(rows.get(key), row.technique_exp) }));
          const slots = Array.from({ length: slotsOf(row.technique_exp) }, (_, index) => used.get(index + 1) ?? null);
          return { row, known, slots };
        }),

      /** Lắp kỹ năng vào ô: 'ok', 'none' (chưa học), 'element' (sai hệ) hoặc 'slot' (ô chưa mở). */
      equipSkill: (guildId, userId, slot, key) =>
        transaction(() => {
          const row = read(guildId, userId);
          if (!isSkill(key) || isPassive(key) || !skillRows(row).has(key)) return 'none';
          if (!fitsTechnique(key, row.technique)) return 'element';
          if (!Number.isInteger(slot) || slot < 1 || slot > slotsOf(row.technique_exp)) return 'slot';
          const element = loadoutOf(row.technique);
          const slots = slotRows(row);
          const from = [...slots].find(([, skill]) => skill === key)?.[0];
          // Đang ở ô khác thì hoán đổi, để không lắp trùng.
          if (from && from !== slot) {
            if (slots.has(slot)) setSlotRow(row, element, from, slots.get(slot));
            else sql('DELETE FROM loadouts WHERE guild_id = ? AND user_id = ? AND element = ? AND slot = ?').run(...owner(row), element, from);
          }
          setSlotRow(row, element, slot, key);
          return 'ok';
        }),

      /** Mua kỹ năng chính hoặc bị động: 'ok', 'poor', 'known' hoặc 'none' (không bán). */
      buySkill: (guildId, userId, key) =>
        transaction(() => {
          const price = isSkill(key) ? priceOf(key) : null;
          if (!price) return 'none';
          ensure(guildId, userId);
          const row = read(guildId, userId);
          if (skillRows(row).has(key)) return 'known';
          if (!takePoints(guildId, userId, priceFor(row, price), `Mua ${SKILLS[key].name}`)) return 'poor';
          gainSkill(row, key);
          return 'ok';
        }),

      /** Linh căn, phương thuốc đã học và nguyên liệu đang có: { row, recipes, items: { món: số } }. */
      roots: (guildId, userId) =>
        transaction(() => {
          const row = read(guildId, userId);
          const items = Object.fromEntries([...EXOTICS, 'yeu_dan'].map((item) => [item, countItem(guildId, userId, item)]));
          return { row, recipes: recipesOf(row), items };
        }),

      /**
       * Luyện phương thuốc để đổi linh căn: { status, row }, status là 'ok', 'none' (thay đổi không còn hợp lệ),
       * 'recipe' (chưa học) hoặc 'poor' (thiếu nguyên liệu).
       */
      refineRoot: (guildId, userId, change) =>
        transaction(() => {
          const row = read(guildId, userId);
          const next = applyChange(row, change);
          if (!next) return { status: 'none', row };
          const recipe = change.split(':')[0];
          if (!recipesOf(row).includes(recipe)) return { status: 'recipe', row };
          const { item } = RECIPES[recipe];
          const cost = costOf(row, recipe);
          if (countItem(guildId, userId, item) < cost || countItem(guildId, userId, 'yeu_dan') < config.root.cores) {
            return { status: 'poor', row };
          }
          takeItem(guildId, userId, item, cost);
          takeItem(guildId, userId, 'yeu_dan', config.root.cores);
          update(row, next);
          dropRootOffers(row);
          return { status: 'ok', row };
        }),

      /** Các cơ duyên đang chờ một người chọn, cũ nhất trước. */
      offers: (guildId, userId, now) =>
        sql('SELECT id, kind, value, expires_at FROM offers WHERE guild_id = ? AND user_id = ? AND expires_at > ? ORDER BY expires_at, rowid')
          .all(guildId, userId, now)
          .map(parse),

      /**
       * Chủ nhân chọn một cơ duyên, mỗi cơ duyên đúng một lần:
       * { status: 'none' (hết hạn hoặc đã chọn) | 'other' (của người khác) | 'ok', offer, row, learned? }.
       * `index` là lựa chọn trong truyền thừa và tẩy thể.
       */
      answerOffer(id, guildId, userId, accept, now, index = 0) {
        return transaction(() => {
          const found = sql('SELECT * FROM offers WHERE id = ? AND guild_id = ? AND expires_at > ?').get(id, guildId, now);
          if (!found) return { status: 'none' };
          if (found.user_id !== userId) return { status: 'other' };
          const offer = parse(found);
          const many = Array.isArray(offer.value);
          if (accept && many && !offer.value[index]) return { status: 'none' };
          sql('DELETE FROM offers WHERE id = ?').run(id);
          const row = read(guildId, userId);
          if (accept) {
            if (offer.kind === 'legacy') return { status: 'ok', offer, row, learned: learn(row, offer.value[index], now) };
            update(row, offer.kind === 'root' ? offer.value : { physique: many ? offer.value[index] : offer.value });
            // Đề nghị linh căn cũ tính theo linh căn trước đó nên không còn đúng.
            if (offer.kind === 'root') dropRootOffers(row);
          }
          return { status: 'ok', offer, row };
        });
      },

      /** Tự chọn theo tính cách trong các truyền thừa hết giờ chọn: [{ guildId, userId, learned }]. */
      settleLegacies: (now) =>
        transaction(() =>
          sql("DELETE FROM offers WHERE kind = 'legacy' AND expires_at <= ? RETURNING guild_id, user_id, value")
            .all(now)
            .map(({ guild_id: guildId, user_id: userId, value }) => {
              const row = read(guildId, userId);
              const keys = JSON.parse(value);
              return { guildId, userId, learned: learn(row, keys[legacyChoice(row, keys)], now) };
            }),
        ),
    },
  };
}
