import { config } from './config.js';
import { gearBonus } from './gear.js';
import { physiqueBonus } from './physiques.js';
import { tierFromQi } from './realms.js';
import { SKILLS, skillAt } from './skills.js';
import { TECHNIQUES, beats, techniqueBonus } from './techniques.js';

/** Yêu thú theo cảnh giới của người gặp. */
const MONSTERS = [
  ['Thanh Lang', 'Hỏa Hồ'], ['Thiết Bối Hùng', 'Độc Giác Mãng'], ['Xích Viêm Hổ', 'Băng Tinh Chu'],
  ['Lôi Ưng', 'Huyền Quy'], ['Tử Tinh Sư', 'U Minh Lang'], ['Phệ Hồn Điệp', 'Kim Sí Điểu'],
  ['Hư Không Thú', 'Cửu Đầu Xà'], ['Thôn Thiên Mãng', 'Bạch Ngọc Kỳ Lân'], ['Kiếp Lôi Giao', 'Ma Viêm Hống'],
  ['Tiên Hạc Đọa Ma', 'Hắc Thủy Huyền Xà'], ['Kim Giáp Thần Ngưu', 'Thái Âm Ngọc Thỏ'],
  ['Hỗn Độn Thú', 'Cùng Kỳ'], ['Thao Thiết', 'Đế Giang'],
];
export const BEASTS = {
  thuong: { label: 'Yêu thú thường', prefix: '' },
  tinhanh: { label: 'Yêu thú tinh anh', prefix: 'Tinh Anh ' },
  boss: { label: 'Yêu Vương (rất mạnh)', prefix: 'Yêu Vương ' },
};

/** Chỉ số gốc theo cảnh giới và tầng, chưa tính cộng thêm. */
function base(row) {
  const { hp, attack, defense, growth, tierStep, crit } = config.combat;
  const scale = growth ** row.realm * (1 + tierStep * (tierFromQi(row.realm, row.qi).tier - 1));
  return { hp: hp * scale, attack: attack * scale, defense: defense * scale, crit };
}

/** HP, công, thủ (số nguyên), tỉ lệ chí mạng, tốc đánh (gốc 100), kỹ năng và hệ công pháp của một người. */
export function fighter(row, now = Date.now()) {
  const stats = base(row);
  const { stat, luckCrit, maxCrit, maxHaste } = config.combat;
  const technique = techniqueBonus(row);
  const physique = physiqueBonus(row);
  const passive = (key) => row.passives.reduce((sum, name) => sum + (SKILLS[name].bonus[key] ?? 0), 0);
  const extra = (key) => ((row[`dao_${key}`] ?? 0) + (technique[key] ?? 0) + physique[key] + passive(key) + gearBonus(row, key)) / 100;
  const weak = row.debuff_combat > now ? config.woe.combat : 1;
  return {
    hp: Math.round(stats.hp * (1 + row.the_phach * stat + extra('hp'))),
    attack: Math.round(stats.attack * (1 + row.ngo_tinh * stat + extra('attack')) * weak),
    defense: Math.round(stats.defense * (1 + row.can_cot * stat + extra('defense')) * weak),
    crit: Math.min(stats.crit + row.khi_van * luckCrit + extra('crit'), maxCrit),
    haste: 100 * (1 + Math.min(extra('haste'), maxHaste / 100)),
    skills: row.skills.map(({ key, level }) => skillAt(key, level)),
    element: TECHNIQUES[row.technique].element,
  };
}

/** Chiến lực để so nhóm với bí cảnh, yêu thú và để chia thưởng. */
export const powerOf = ({ hp, attack, defense, haste = 100 }) => ((attack + defense + hp / 10) * haste) / 100;

/** `name` là tên đã chọn từ trước, không có thì bốc ngẫu nhiên. */
export function monster(row, kind, random, name) {
  const { hp, attack, defense, crit } = base(row);
  const { power } = config.journey.kinds[kind];
  const names = MONSTERS[row.realm];
  return {
    name: name ?? BEASTS[kind].prefix + names[Math.floor(random() * names.length)],
    hp: Math.round(hp * power),
    attack: Math.round(attack * power),
    defense: Math.round(defense * power),
    crit,
  };
}

/**
 * Đánh đến khi một bên hết HP. Ai có tốc đánh cao hơn thì tới lượt sớm hơn. Hết số lượt thì ai còn tỉ lệ HP cao hơn sẽ thắng.
 * Kỹ năng tự tung khi hồi xong, kỹ năng đứng trước được ưu tiên.
 * `log` ghi từng lượt: { side, damage, crit, skill, burned, healed, shield, slow, burn, left }, side là 0 (người thứ nhất) hoặc 1,
 * `burned` là HP người ra đòn mất vì bị thiêu đốt. Chết cháy trước khi kịp đánh thì `damage` là 0.
 */
export function fight(first, second, random) {
  const { maxRounds, critDamage, spread, counter, burnTurns, slowTurns } = config.combat;
  const sides = [first, second].map((person) => {
    const haste = person.haste ?? 100;
    return {
      ...person,
      haste,
      skills: person.skills ?? [],
      waits: (person.skills ?? []).map(({ cooldown }) => cooldown),
      left: person.hp,
      next: (random() * 100) / haste + (person.delay ?? 0), // `delay` là số lượt bị ra đòn chậm
      shield: 0,
      burns: [], // mỗi lần đốt cháy riêng, cộng dồn: { damage, turns }
      slow: { rate: 0, turns: 0 },
    };
  });
  const log = [];
  const left = () => sides.map((person) => person.left);
  while (sides[0].left > 0 && sides[1].left > 0 && log.length < maxRounds * 2) {
    const side = sides[0].next <= sides[1].next ? 0 : 1;
    const [from, to] = [sides[side], sides[1 - side]];
    const slowed = from.slow.turns > 0 ? from.slow.rate : 0;
    from.next += 100 / (from.haste * (1 - slowed));
    from.slow.turns -= 1;

    const burned = Math.min(from.left, from.burns.reduce((sum, { damage }) => sum + damage, 0));
    from.burns = from.burns.map((burn) => ({ ...burn, turns: burn.turns - 1 })).filter(({ turns }) => turns > 0);
    from.left -= burned;
    if (from.left <= 0) {
      log.push({ side, damage: 0, crit: false, skill: null, burned, left: left() });
      break;
    }

    from.waits = from.waits.map((wait) => wait - 1);
    const ready = from.waits.findIndex((wait) => wait <= 0);
    const skill = from.skills[ready] ?? null;
    if (skill) from.waits[ready] = skill.cooldown;

    const crit = random() < from.crit;
    const defense = to.defense * (1 - (skill?.pierce ?? 0));
    const rate = (crit ? critDamage : 1) * (skill?.power ?? 1) * (beats(from.element, to.element) ? counter : 1);
    const roll = 1 - spread + random() * 2 * spread;
    const damage = Math.max(1, Math.round((from.attack * roll * rate * from.attack) / (from.attack + defense)));
    const blocked = Math.min(to.shield, damage);
    to.shield -= blocked;
    to.left = Math.max(0, to.left - (damage - blocked));

    const healed = skill?.heal ? Math.min(from.hp - from.left, Math.round(from.hp * skill.heal)) : 0;
    from.left += healed;
    if (skill?.shield) from.shield = Math.round(from.hp * skill.shield);
    if (skill?.slow) to.slow = { rate: skill.slow, turns: slowTurns };
    if (skill?.burn) to.burns.push({ damage: Math.round(from.attack * skill.burn), turns: burnTurns });
    log.push({
      side,
      damage,
      crit,
      skill: skill?.name ?? null,
      burned,
      healed,
      shield: skill?.shield ? from.shield : 0,
      slow: skill?.slow ?? 0,
      burn: Boolean(skill?.burn),
      left: left(),
    });
  }
  const [mine, theirs] = left();
  return { win: mine / first.hp > theirs / second.hp, left: [mine, theirs], rounds: Math.ceil(log.length / 2), log };
}
