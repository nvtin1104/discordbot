import { FORMULAS, RARITIES, alchemyLevel, brewChance, masteryLevel, pillName } from '../../rules/alchemy.js';
import { attributeBonus, attributeInfo } from '../../rules/attributes.js';
import { worldVein } from '../../rules/world.js';
import { fighter } from '../../rules/combat.js';
import { config } from '../../config.js';
import { durationText, number } from '../../format.js';
import { BLUEPRINTS, armorTarget, blueprintName, forgeChance, forgeLevel, forgeMastery, isArmor, isTool, isUnique, planOf } from '../../rules/forge.js';
import { GEAR_GRADES, SLOTS, gearName, gradeName, maxDurability, realmNeed } from '../../rules/gear.js';
import { ITEMS, battlePill, formation, stockOf } from '../../rules/items.js';
import { AUCTION, MERCHANT } from '../../rules/market.js';
import { PHYSIQUES, PHYSIQUE_GRADES, physiqueLabel, physiqueText } from '../../rules/physiques.js';
import { POWERS, powerLabel, powerText } from '../../rules/powers.js';
import { REALMS, STATS, activeBuffs, progressOf, realmName, rootLabel, speed } from '../../rules/realms.js';
import { RECIPES } from '../../rules/roots.js';
import { mindText, renownText } from '../../rules/renown.js';
import { SKILLS, SKILL_TYPES, priceOf, skillText } from '../../rules/skills.js';
import { ELEMENTS, GRADES, TECHNIQUES, bonusOf, levelOf } from '../../rules/techniques.js';
import { WEAPONS, WEAPON_ELEMENTS, WEAPON_TYPES, classOf, elementLabel, elementName, spiritOf, spiritPool, spiritText } from '../../rules/weapons.js';
import { worldRate } from '../../rules/world.js';
import { willOf } from '../../rules/journey.js';
import { effectLine } from '../gear.js';

const MAX_KINDS = 60; // số loại đồ liệt kê trong túi
const MAX_GEAR = 15;
const MAX_DIARY = 5;
const MAX_FULL = 3; // nhiều kết quả hơn thì mỗi món chỉ ghi một dòng ngắn
const MAX_FOUND = 10;
const percent = (value) => `${number(Math.round(value * 1000) / 10)}%`;
const plain = (text) => text.replaceAll('**', '');
const join = (list, empty = 'không có') => list.join(', ') || empty;
const more = (list, size) => [...list.slice(0, size), ...(list.length > size ? [`và ${list.length - size} món khác`] : [])];

/** Bỏ dấu, viết thường, chỉ giữ chữ và số, để gõ không dấu vẫn tìm được. */
export const fold = (text) =>
  String(text).normalize('NFD').replaceAll(/\p{M}/gu, '').toLowerCase().replaceAll('đ', 'd').replaceAll(/[^a-z0-9]+/g, ' ').trim();

const EFFECT = { speed: 'tu luyện', attack: 'công', defense: 'thủ', hp: 'HP', energy: 'linh lực', dodge: 'né đòn', guard: 'giảm thương' };

/** Tra cứu cho trợ lý AI. Chỉ đọc, không thay đổi gì. */
export function createLookup({ store }) {
  /** Mọi thứ cần để so với danh mục: túi đồ, đan phương, khí phổ của một người. */
  function belongings(guildId, userId) {
    const { row: person, known: formulas } = store.formulas(guildId, userId);
    return {
      person,
      world: store.getWorld(guildId).level,
      stock: Object.fromEntries(store.bag(guildId, userId).map(({ item, count }) => [item, count])),
      formulas: new Map(formulas.map(({ key, exp }) => [key, exp])),
      blueprints: store.blueprints(guildId, userId).known,
      techniques: new Map(store.techniques(guildId, userId).known.map(({ key, level }) => [key, level])),
      skills: new Map(store.skills(guildId, userId).known.map(({ key, level }) => [key, level])),
    };
  }

  const materials = (items, stock) =>
    Object.entries(items)
      .map(([item, need]) => {
        const has = stockOf(stock, item);
        return `${need} ${pillOr(item)} (có ${number(has)}${has < need ? `, thiếu ${need - has}, kiếm ở: ${join(sources(ITEMS[item].base ?? item), 'không rõ')}` : ''})`;
      })
      .join(', ');
  const pillOr = (item) => ITEMS[item].name.replace(/ phẩm 1$/, '');
  /** Số mẻ luyện được với nguyên liệu đang có. */
  const batches = (items, stock) => Math.min(...Object.entries(items).map(([item, need]) => Math.floor(stockOf(stock, item) / need)));

  function sources(base) {
    const { journey } = config;
    const own = ({ item }) => item === base;
    const inTrade = (goods) => Object.keys(goods).some((key) => own({ item: ITEMS[key]?.base ?? key }));
    const { price, find } = ITEMS[base];
    const vein = worldVein(base);
    return [
      vein && `khai thác linh mạch cấp ${vein.level} ở /thegioi, hoặc thưởng mốc thế giới`,
      price && `mua ở /cuahang giá ${number(price)} linh thạch`,
      Object.hasOwn(FORMULAS, base) && 'luyện ở /luyendan',
      isTool(base) && 'luyện ở /luyenkhi',
      ITEMS[base].purity && 'phân giải trang bị ở /luyenkhi',
      [journey.herbs, journey.ores, journey.treasures, journey.items].some((table) => Object.hasOwn(table, base)) && 'nhặt khi lịch luyện (tự diễn ra lúc nhắn tin hoặc treo voice)',
      base === 'yeu_dan' && 'rơi khi hạ yêu thú',
      find && 'nhặt từ cơ duyên',
      ITEMS[base].use?.insight && 'hiếm gặp khi lịch luyện hoặc cơ duyên riêng, phải đủ cảnh giới',
      inTrade(MERCHANT) && 'thương nhân',
      inTrade(AUCTION) && 'đấu giá',
    ].filter(Boolean);
  }

  function itemText(base, mine) {
    const { name, note, grade, purity, sell, size = 1 } = ITEMS[base];
    const owned = Object.entries(mine.stock).filter(([item]) => item === base || ITEMS[item].base === base);
    const uses = Object.entries(FORMULAS).filter(([, { items }]) => Object.hasOwn(items, base)).map(([key]) => pillName(key));
    const lines = [
      `${grade ? pillName(base) : name}: ${note}${grade ? ` (phẩm 1); phẩm 9: ${ITEMS[`${base}_p9`].note}` : ''}. Người hỏi đang có: ${join(owned.map(([item, count]) => `${number(count)}${grade ? ` viên phẩm ${ITEMS[item].grade}` : purity ? ` ${ITEMS[item].name}` : ''}`), '0')}. Có được từ: ${join(sources(base), 'không rõ')}. ${sell ? `Bán được ${number(sell)} linh thạch mỗi món${purity ? ' hạ phẩm, phẩm cao bán được nhiều hơn' : ''}. ` : ''}Kích thước ${size}.`,
    ];
    if (uses.length) lines.push(`Dùng để luyện: ${more(uses, 12).join(', ')}.`);
    if (isTool(base)) lines.push(forgeText(base, mine));
    if (Object.hasOwn(FORMULAS, base)) {
      const { items, level, rarity, count, worldLevel } = FORMULAS[base];
      const exp = mine.formulas.get(base);
      const own = alchemyLevel(mine.person.alchemy_exp);
      lines.push(
        ...(worldLevel ? [`Đan phương tự mở khi thế giới cấp ${worldLevel} (hiện cấp ${mine.world}).`] : []),
        `Đan phương ${pillName(base)}: ${RARITIES[rarity].name}, cần đan sư phẩm ${level} (người hỏi phẩm ${own}), mỗi mẻ ${count ?? 1} viên, nguyên liệu ${materials(items, mine.stock)}. ${
          exp === undefined ? 'Người hỏi CHƯA biết đan phương này.' : `Người hỏi đã biết, ${own < level ? 'chưa đủ phẩm đan sư' : `tỉ lệ thành công ${percent(brewChance(base, own, masteryLevel(exp), attributeBonus(mine.person, 'craftChance')))}`}, đủ nguyên liệu cho ${batches(items, mine.stock)} mẻ.`
        }`,
      );
    }
    return lines.join(' ');
  }

  function forgeText(target, mine) {
    const plan = planOf(target);
    const { piece } = plan;
    const own = forgeLevel(mine.person.forge_exp);
    const exp = mine.blueprints.get(plan.blueprint);
    const spirits = piece?.model ? spiritPool(piece.model).map((skill) => spiritText({ ...piece, spirit: 1, skill })) : [];
    return `${plan.worldLevel ? `Khí phổ tự mở khi thế giới cấp ${plan.worldLevel} (hiện cấp ${mine.world}). ` : ''}Luyện ở /luyenkhi: cần luyện khí sư phẩm ${plan.level} (người hỏi phẩm ${own}), ${exp === undefined ? `CHƯA biết khí phổ ${blueprintName(plan.blueprint)}` : `đã biết khí phổ, tỉ lệ thành công ${percent(forgeChance(plan, own, forgeMastery(exp), undefined, attributeBonus(mine.person, 'craftChance')))}`}, tốn ${plan.will} tinh lực, nguyên liệu ${materials(plan.items, mine.stock)}.${spirits.length ? ` Linh tính có thể có: ${spirits.join('; ')}.` : ''}`;
  }

  function weaponText(key, mine) {
    const { name, element, realm, unique } = WEAPONS[key];
    const piece = { slot: 'vu_khi', grade: 0, level: 0, model: key, durability: 1 };
    return `${name}: vũ khí ${classOf(key).name}${unique ? ' độc bản' : ''}, ${elementLabel(element)}, cần ${REALMS[realm].name}. Phàm phẩm nếu người hỏi mặc: ${effectLine(mine.person, piece)}, độ bền ${maxDurability(piece)}. ${forgeText(key, mine)}`;
  }

  function armorText(slot, grade, mine) {
    const piece = { slot, grade, level: 0, durability: 1 };
    return `${SLOTS[slot].names[grade]}: ${SLOTS[slot].name} ${GEAR_GRADES[grade].name}, cần ${REALMS[realmNeed(piece)].name}, ${effectLine(mine.person, piece)}. ${isArmor(slot) ? forgeText(armorTarget(slot, grade), mine) : ''}`;
  }

  function techniqueText(key, mine) {
    const { name, element, grade, special } = TECHNIQUES[key];
    const level = mine.techniques.get(key);
    const bonus = Object.entries(bonusOf(key, mine.person.elements, 0)).filter(([, value]) => value);
    const from = special ? 'chỉ luyện bằng đan đặc biệt' : grade === 'hoang' ? `mua ở /congphap giá ${number(config.technique.price)}` : 'học từ Bí Tịch';
    return `${name}: công pháp ${GRADES[grade].name}, ${element ? `hệ ${ELEMENTS[element].name}` : 'vô hệ'}, cấp 1 với linh căn của người hỏi: ${join(bonus.map(([stat, value]) => `+${number(Math.round(value * 10) / 10)}% ${EFFECT[stat]}`))}. ${level ? `Người hỏi đã học, cấp ${level}${key === mine.person.technique ? ', đang chủ tu' : ''}` : `Người hỏi chưa học, ${from}`}.`;
  }

  function skillInfo(key, mine) {
    const { name, element, type } = SKILLS[key];
    const level = mine.skills.get(key);
    const price = priceOf(key);
    return `${name}: ${SKILL_TYPES[type].name}, ${element ? `hệ ${ELEMENTS[element].name}` : 'vô hệ'}, ${skillText(key, level)}. ${level ? `Người hỏi đã học, cấp ${level}` : `Người hỏi chưa học, ${price ? `mua ở /kynang giá ${number(price)}` : 'học từ Ngọc Giản hoặc công pháp'}`}.`;
  }

  /** Danh mục tra được: { name, words (để tìm), brief, text(mine) }. Tạo một lần khi cần. */
  let catalog;
  function entries() {
    if (catalog) return catalog;
    const add = (name, about, text) => ({ name, key: fold(name), words: new Set(fold(`${name} ${about}`).split(' ')), brief: `${name} (${about})`, text });
    catalog = [
      ...Object.entries(ITEMS)
        .filter(([, { grade = 1, purity = 1 }]) => grade === 1 && purity === 1)
        .map(([key, { note, grade }]) => add(grade ? pillName(key) : ITEMS[key].name, note, (mine) => itemText(key, mine))),
      ...Object.values(WEAPONS).map(({ key, name, type, element, realm, unique }) =>
        add(name, `vũ khí ${WEAPON_TYPES[type].name}, ${elementName(element)}, ${REALMS[realm].name}, ${classOf(key).name}${unique ? ' độc bản' : ''}`, (mine) => weaponText(key, mine)),
      ),
      ...Object.entries(SLOTS).flatMap(([slot, { name, names }]) =>
        (names ?? []).map((piece, grade) => add(piece, `trang bị ${name}, ${GEAR_GRADES[grade].name}`, (mine) => armorText(slot, grade, mine))),
      ),
      ...Object.entries(TECHNIQUES).map(([key, { name, grade, element }]) =>
        add(name, `công pháp ${GRADES[grade].name}, ${element ? `hệ ${ELEMENTS[element].name}` : 'vô hệ'}`, (mine) => techniqueText(key, mine)),
      ),
      ...Object.entries(SKILLS).map(([key, { name, type, element }]) =>
        add(name, `${SKILL_TYPES[type].name}, ${element ? `hệ ${ELEMENTS[element].name}` : 'vô hệ'}`, (mine) => skillInfo(key, mine)),
      ),
      ...Object.entries(PHYSIQUES).map(([key, { name, grade }]) =>
        add(name, `thể chất ${PHYSIQUE_GRADES[grade]}`, ({ person }) => `${name}: thể chất ${PHYSIQUE_GRADES[grade]}, với linh căn và công pháp của người hỏi: ${physiqueText({ ...person, physique: key })}. Chỉ có được nhờ cơ duyên.${person.physique === key ? ' Người hỏi đang có thể chất này.' : ''}`),
      ),
      ...Object.entries(POWERS).map(([key, { name }]) => add(name, 'thần thông', () => `${name}: thần thông ngẫu nhiên khi đột phá, phẩm thấp nhất ${powerText({ key, rank: 0 })}.`)),
      ...Object.values(RECIPES).map(({ name, item, note }) => add(name, `phương thuốc linh căn, ${note}`, () => `${name}: ${note}, dùng ở /hoso, mục Thể chất & linh căn, cần ${ITEMS[item].name}.`)),
    ];
    return catalog;
  }

  /** Các món được gọi đủ tên trong câu, tên dài xét trước để "Tụ Linh Đan" không bị tính thêm lần nữa. */
  function named(text) {
    let rest = ` ${fold(text)} `;
    const found = [];
    for (const entry of entries().toSorted((a, b) => b.key.length - a.key.length)) {
      // Tên một chữ quá dễ trùng với lời nói thường.
      if (!entry.key.includes(' ') || !rest.includes(` ${entry.key} `)) continue;
      found.push(entry);
      rest = rest.replaceAll(` ${entry.key} `, ' | ');
    }
    return found;
  }

  /** Vũ khí theo loại, hệ và cảnh giới nhắc trong câu. Cần loại kèm ít nhất một thứ nữa, vì "kiếm" còn nghĩa là tìm. */
  function weaponsIn(text) {
    const said = ` ${fold(text)} `;
    const has = (words) => said.includes(` ${fold(words)} `);
    const types = Object.keys(WEAPON_TYPES).filter((type) => has(WEAPON_TYPES[type].name));
    const elements = WEAPON_ELEMENTS.filter((key) => has(elementName(key)));
    const realms = REALMS.flatMap(({ name }, realm) => (has(name) ? [realm] : []));
    const enough = types.length ? elements.length || realms.length : has('vũ khí') && elements.length && realms.length;
    if (!enough) return [];
    const wanted = new Set(
      Object.values(WEAPONS)
        .filter(({ type, element, realm }) => (!types.length || types.includes(type)) && (!elements.length || elements.includes(element)) && (!realms.length || realms.includes(realm)))
        .map(({ name }) => name),
    );
    return entries().filter(({ name }) => wanted.has(name));
  }

  const summary = (found) => `Có ${found.length} kết quả: ${found.slice(0, MAX_FOUND).map(({ brief }) => brief).join('; ')}${found.length > MAX_FOUND ? '; ...' : ''}.`;
  const describe = (found, mine) => found.map(({ text }) => `- ${plain(text(mine))}`).join('\n');

  return {
    /** Thông tin những món được nhắc tên trong câu, chuỗi rỗng nếu không có. */
    mentioned(guildId, userId, text) {
      const weapons = weaponsIn(text);
      if (weapons.length > MAX_FULL) return summary(weapons);
      const found = weapons.length ? weapons : named(text).slice(0, MAX_FULL);
      return found.length ? describe(found, belongings(guildId, userId)) : '';
    },

    /** Tìm theo tên hoặc từ khóa như "kiếm hệ hỏa kim đan". Luôn trả về chữ để đưa cho AI. */
    search(guildId, userId, keyword) {
      const asked = [...new Set(fold(keyword).split(' ').filter(Boolean))];
      if (!asked.length) return 'Không có từ khóa.';
      const exact = named(keyword);
      const found = exact.length ? exact : entries().filter(({ words }) => asked.every((word) => words.has(word)));
      if (!found.length) {
        const near = entries()
          .map((entry) => ({ entry, score: asked.filter((word) => entry.words.has(word)).length }))
          .filter(({ score }) => score * 2 >= asked.length)
          .toSorted((a, b) => b.score - a.score)
          .slice(0, 5)
          .map(({ entry }) => entry.brief);
        return `Không có gì khớp "${keyword}".${near.length ? ` Gần giống: ${near.join('; ')}.` : ''}`;
      }
      if (found.length <= MAX_FULL) return describe(found, belongings(guildId, userId));
      return summary(found);
    },

    /** Hồ sơ như /hoso, ai cũng xem được. */
    profile(guildId, { id, name }, now) {
      const person = store.getCultivator(guildId, id);
      const { points } = store.getMember(guildId, id);
      const { hp, attack, defense, crit, haste, energy, dodge, guard } = fighter(person, now);
      return [
        `${name}: ${realmName(person.realm, progressOf(person))}, ${number(points)} linh thạch, linh căn ${rootLabel(person)}, thể chất ${physiqueLabel(person)}, công pháp ${TECHNIQUES[person.technique].name} cấp ${levelOf(person.technique_exp)}, ${Object.entries(STATS).map(([key, stat]) => `${stat.name} ${person[key]} (cấp ${attributeInfo(person, key).level})`).join(', ')}`,
        `chiến đấu: HP ${number(hp)}, công ${number(attack)}, thủ ${number(defense)}, chí mạng ${percent(crit)}, tốc đánh ${number(Math.round(haste))}, linh lực ${number(energy)}, né ${percent(dodge)}, giảm thương ${percent(guard)}`,
        `tỉ thí ${person.pk_wins} thắng ${person.pk_losses} thua, danh vọng ${renownText(person)}, tâm tính ${mindText(person)}`,
        `đang mặc ${join(person.gear.map((item) => `${gearName(item)}${item.durability ? '' : ' (hỏng)'}`))}`,
        `thần thông ${join(person.powers.map(powerLabel))}`,
      ].join('; ');
    },

    /** Đồ đạc và tình trạng riêng, chỉ dùng cho chính người hỏi. */
    personal(guildId, userId, now) {
      const mine = belongings(guildId, userId);
      const { row: person, worn, loose, used, capacity } = store.gear(guildId, userId);
      const { alchemy, forge } = config;
      const will = willOf(person, now);
      const { hp, attack, defense } = fighter(person, now);
      const pace = speed(person, now) * (store.getBoost(guildId, now)?.rate ?? 1) * worldRate(store.getWorld(guildId).level);
      const wear = (item) => `${gearName(item)} (${gradeName(item)}, ${item.durability ? effectLine(person, item) : 'HỎNG nên mất tác dụng'}, độ bền ${item.durability}/${maxDurability(item)}${spiritOf(item) ? `, linh tính ${spiritOf(item).name}` : ''})`;
      const buffs = [...activeBuffs(person, now), battlePill(person, now), formation(person, now)].filter(Boolean).map(({ item, until }) => `${ITEMS[item].name} còn ${durationText(until - now)}`);
      const bad = [
        ...(person.debuff_speed > now ? [`tẩu hỏa nhập ma, tu chậm, còn ${durationText(person.debuff_speed - now)}`] : []),
        ...(person.debuff_combat > now ? [`tâm ma, giảm công thủ, còn ${durationText(person.debuff_combat - now)}`] : []),
      ];
      const level = alchemyLevel(person.alchemy_exp);
      const ready = [...mine.formulas.keys()]
        .filter((key) => FORMULAS[key].level <= level && batches(FORMULAS[key].items, mine.stock) > 0)
        .map((key) => `${pillName(key)} ${batches(FORMULAS[key].items, mine.stock)} mẻ`);
      const blueprints = BLUEPRINTS.filter((key) => mine.blueprints.has(key)).map((key) => `${blueprintName(key)}${isUnique(key) ? ' (độc bản)' : ''}`);
      const ago = (at) => `${durationText(Math.max(60_000, now - at))} trước`;
      const diary = store.chronicle(guildId, userId, 0).rows.slice(0, MAX_DIARY).map(({ text, at }) => `${ago(at)}: ${text}`);
      const money = store.history(guildId, userId).slice(0, MAX_DIARY).map(({ amount, reason, at }) => `${ago(at)}: ${amount > 0 ? '+' : ''}${number(amount)} ${reason}`);
      return plain(
        [
          `Túi đồ (${number(used)}/${number(capacity)} sức chứa${used >= capacity ? ', ĐẦY' : ''}): ${join(more(Object.entries(mine.stock).map(([item, count]) => `${ITEMS[item].name} ×${number(count)}`), MAX_KINDS), 'trống')}.`,
          `Trang bị chưa mặc: ${join(more(loose.map(wear), MAX_GEAR))}.`,
          `Đang mặc: ${join(worn.map(wear))}.`,
          `Chiến đấu: HP ${number(hp)}, công ${number(attack)}, thủ ${number(defense)}. Tốc độ tu luyện ${percent(pace)}. Tinh lực ${will.now}/${will.max}.`,
          `Đan đang có tác dụng: ${join(buffs)}. Trạng thái xấu: ${join(bad)}.`,
          `Đan sư phẩm ${level}/${alchemy.levelExp.length}, biết ${mine.formulas.size} đan phương: ${more([...mine.formulas.keys()].map(pillName), 40).join(', ')}. Đủ nguyên liệu luyện ngay: ${join(ready)}.`,
          `Luyện khí sư phẩm ${forgeLevel(person.forge_exp)}/${forge.levelExp.length}, biết khí phổ: ${join(more(blueprints, 40))}.`,
          `Công pháp đã học: ${join([...mine.techniques].map(([key, at]) => `${TECHNIQUES[key].name} cấp ${at}`))}. Kỹ năng đã học: ${join([...mine.skills].map(([key, at]) => `${SKILLS[key].name} cấp ${at}`))}; dùng trong trận: ${join(person.skills.map(({ key }) => SKILLS[key].name))}.`,
          `Chuyện gần đây: ${diary.join(' | ') || 'chưa có'}.`,
          `Linh thạch gần đây: ${money.join(' | ') || 'chưa có'}.`,
        ].join('\n'),
      );
    },
  };
}
