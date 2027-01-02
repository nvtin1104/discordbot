import catalog from '../catalog/chien-dau.json' with { type: 'json' };
import { config } from '../config.js';
import { attributeBonus } from './attributes.js';
import { flyingSwordEffect, gearBonus } from './gear.js';
import { battlePill, formation } from './items.js';
import { physiqueBonus } from './physiques.js';
import { powerBonus, powerEffects } from './powers.js';
import { REALMS, STAGES, progressOf } from './realms.js';
import { SKILLS, skillAt } from './skills.js';
import { spiritSkill } from './weapons.js';
import { TECHNIQUES, beats, techniqueBonus } from './techniques.js';

/** Yêu thú theo cảnh giới của người gặp. */
const MONSTERS = catalog.monsters;
export const BEASTS = catalog.beasts;

/** Chỉ số cơ bản của cảnh giới, tăng theo tầng và kỳ, chưa tính cộng thêm. */
function base(row) {
  const { tierStep, crit } = config.combat;
  const { hp, attack, defense } = REALMS[row.realm].stats;
  const { tier, stage } = progressOf(row);
  const scale = 1 + tierStep * (tier - 1 + stage / STAGES.length);
  return { hp: hp * scale, attack: attack * scale, defense: defense * scale, crit };
}

/** HP, công, thủ (số nguyên), tỉ lệ chí mạng, tốc đánh (gốc 100), linh lực, né đòn, giảm thương, kỹ năng, thần thông bị động và hệ công pháp của một người. */
export function fighter(row, now = Date.now()) {
  const stats = base(row);
  const { stat, luckCrit, maxCrit, maxHaste, dodge, dodgeStat, maxDodge, guardStat, maxDamageGuard } = config.combat;
  const { energy, energyRealm, energyStat } = config.combat;
  const technique = techniqueBonus(row);
  const physique = physiqueBonus(row);
  const passive = (key) => row.passives.reduce((sum, name) => sum + (SKILLS[name].bonus[key] ?? 0), 0);
  const pill = battlePill(row, now);
  const array = formation(row, now);
  const extra = (key) => ((pill?.stat === key ? pill.amount : 0) + (array?.stat === key ? array.amount : 0) + (row[`dao_${key}`] ?? 0) + (technique[key] ?? 0) + (physique[key] ?? 0) + passive(key) + powerBonus(row, key) + gearBonus(row, key)) / 100;
  const weapon = row.gear.find(({ slot, durability }) => slot === 'vu_khi' && durability > 0);
  const spirit = weapon ? spiritSkill(weapon) : null;
  const weak = row.debuff_combat > now ? config.woe.combat : 1;
  return {
    hp: Math.round(stats.hp * (1 + row.the_phach * stat + extra('hp')) * (1 + attributeBonus(row, 'hp'))),
    attack: Math.round(stats.attack * (1 + row.ngo_tinh * stat + extra('attack')) * weak),
    defense: Math.round(stats.defense * (1 + row.can_cot * stat + extra('defense')) * weak),
    crit: Math.min(stats.crit + row.khi_van * luckCrit + extra('crit'), maxCrit),
    haste: 100 * (1 + Math.min(extra('haste'), maxHaste / 100)),
    energy: Math.round((energy + row.realm * energyRealm) * (1 + row.ngo_tinh * energyStat + extra('energy'))),
    dodge: Math.min(dodge + row.khi_van * dodgeStat + extra('dodge'), maxDodge),
    guard: Math.min(row.can_cot * guardStat + extra('guard'), maxDamageGuard),
    skills: [...row.skills.map(({ key, level }) => skillAt(key, level)), ...(spirit?.active ? [spirit] : [])],
    powers: Object.fromEntries(
      Object.entries(powerEffects(row)).map(([key, value]) => [
        key,
        value + ((!spirit?.active && spirit?.[key]) || 0) + flyingSwordEffect(row, key) + (key === 'ward' ? attributeBonus(row, 'ward') : 0),
      ]),
    ),
    element: TECHNIQUES[row.technique].element,
  };
}

/** Chiến lực để so nhóm với bí cảnh, yêu thú và để chia thưởng. */
export const powerOf = ({ hp, attack, defense, haste = 100 }) => ((attack + defense + hp / 10) * haste) / 100;

/** Loài của một yêu thú, bỏ tiền tố tinh anh hay Yêu Vương khỏi tên. */
export const speciesOf = (row, name) => MONSTERS[row.realm].find((species) => name.endsWith(species)) ?? name;

/** `name` là tên đã chọn từ trước, không có thì bốc ngẫu nhiên. */
export function monster(row, kind, random, name) {
  const { hp, attack, defense, crit } = base(row);
  const { power: start, realmPower } = config.journey.kinds[kind];
  const power = start * realmPower[row.realm];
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
 * Kỹ năng tự tung khi hồi xong và đủ linh lực, kỹ năng đứng trước được ưu tiên. Cạn linh lực thì tự dùng Hồi Linh Đan
 * (`pills`: [{ item, energy }]), hết đan thì đánh thường. HP xuống thấp thì tự dùng Hồi Huyết Đan (`heals`: [{ item, heal }]).
 * Không có `energy` thì không giới hạn linh lực. Trả về `used` là khóa các viên đan mỗi bên đã dùng.
 * Trong `log`: `dodged` là đòn bị né, `pill` và `cure` là viên đan vừa dùng, `cured` là HP hồi nhờ đan,
 * `tired` là có kỹ năng sẵn sàng nhưng thiếu linh lực, `energy` là linh lực hai bên còn lại.
 * `log` ghi từng lượt: { side, damage, crit, skill, burned, healed, shield, slow, burn, left }, side là 0 (người thứ nhất) hoặc 1,
 * kèm `reflected` (HP người ra đòn mất vì bị phản) , `revived` và `reborn` (HP đối thủ, hoặc chính mình sau khi cháy, hồi lại khi gục) nhờ thần thông.
 * `burned` là HP người ra đòn mất vì bị thiêu đốt. Chết cháy trước khi kịp đánh thì `damage` là 0.
 */
export function fight(first, second, random) {
  const { maxRounds, critDamage, spread, counter, burnTurns, slowTurns, regen, healBelow } = config.combat;
  const sides = [first, second].map((person) => {
    const haste = person.haste ?? 100;
    return {
      ...person,
      haste,
      skills: person.skills ?? [],
      waits: (person.skills ?? []).map(({ cooldown }) => cooldown),
      left: person.hp,
      next: (random() * 100) / haste + (person.delay ?? 0), // `delay` là số lượt bị ra đòn chậm
      powers: person.powers ?? {},
      energy: person.energy ?? Infinity,
      maxEnergy: person.energy ?? Infinity,
      pills: [...(person.pills ?? [])],
      heals: [...(person.heals ?? [])],
      used: [],
      shield: Math.round(person.hp * (person.powers?.ward ?? 0)),
      burns: [], // mỗi lần đốt cháy riêng, cộng dồn: { damage, turns }
      slow: { rate: 0, turns: 0 },
    };
  });
  const log = [];
  const energies = () => sides.map(({ energy }) => Math.floor(energy));
  /** Niết bàn: gục lần đầu thì hồi lại một phần HP. Trả về số HP đã hồi. */
  const rescue = (person) => {
    if (person.left > 0 || person.rescued || !person.powers.revive) return 0;
    person.rescued = true;
    person.left = Math.max(1, Math.round(person.hp * person.powers.revive));
    return person.left;
  };
  const left = () => sides.map((person) => person.left);
  /** Vị trí kỹ năng sẽ tung, -1 là đánh thường. Chỉ dùng đan khi không kỹ năng sẵn sàng nào đủ linh lực. */
  const choose = (person) => {
    const ready = person.skills.map((_, index) => index).filter((index) => person.waits[index] <= 0);
    const affordable = () => ready.find((index) => (person.skills[index].cost ?? 0) <= person.energy) ?? -1;
    if (!ready.length || affordable() >= 0) return { index: affordable() };
    const pill = person.pills.shift();
    if (!pill) return { index: -1, tired: true };
    person.used.push(pill.item);
    person.energy = Math.min(person.maxEnergy, person.energy + pill.energy);
    return { index: affordable(), pill: pill.item };
  };
  /** Dùng Hồi Huyết Đan khi HP xuống thấp: { cure, cured }. */
  const treat = (person) => {
    if (person.left >= person.hp * healBelow || !person.heals.length) return { cure: null, cured: 0 };
    const { item, heal } = person.heals.shift();
    const cured = Math.min(person.hp - person.left, Math.round(person.hp * heal));
    person.used.push(item);
    person.left += cured;
    return { cure: item, cured };
  };
  while (sides[0].left > 0 && sides[1].left > 0 && log.length < maxRounds * 2) {
    const side = sides[0].next <= sides[1].next ? 0 : 1;
    const [from, to] = [sides[side], sides[1 - side]];
    const slowed = from.slow.turns > 0 ? from.slow.rate : 0;
    from.next += 100 / (from.haste * (1 - slowed));
    from.slow.turns -= 1;

    const burned = Math.min(from.left, from.burns.reduce((sum, { damage }) => sum + damage, 0));
    from.burns = from.burns.map((burn) => ({ ...burn, turns: burn.turns - 1 })).filter(({ turns }) => turns > 0);
    from.left -= burned;
    const reborn = rescue(from);
    if (from.left <= 0) {
      log.push({ side, damage: 0, crit: false, skill: null, burned, energy: energies(), left: left() });
      break;
    }

    const { cure, cured } = treat(from);
    from.waits = from.waits.map((wait) => wait - 1);
    const { index, pill = null, tired = false } = choose(from);
    const skill = from.skills[index] ?? null;
    if (skill) {
      from.waits[index] = skill.cooldown;
      from.energy -= skill.cost ?? 0;
    }
    from.energy = Math.min(from.maxEnergy, from.energy + from.maxEnergy * regen);
    const dodged = to.dodge > 0 && random() < to.dodge;

    const crit = random() < from.crit;
    const defense = to.defense * (1 - (skill?.pierce ?? 0)) * (1 - (from.powers.pierce ?? 0));
    const finish = to.left < to.hp * config.power.executeBelow ? 1 + (from.powers.execute ?? 0) : 1;
    const rate = finish * (crit ? critDamage : 1) * (skill?.power ?? 1) * (beats(from.element, to.element) ? counter : 1);
    const roll = 1 - spread + random() * 2 * spread;
    const force = (from.attack * roll * rate * (1 - (to.guard ?? 0)) * from.attack) / (from.attack + defense);
    const damage = dodged ? 0 : Math.max(1, Math.round(force));
    const blocked = Math.min(to.shield, damage);
    to.shield -= blocked;
    const wound = Math.min(to.left, damage - blocked);
    to.left -= wound;
    const revived = rescue(to);
    // Phản sát thương không giết được người ra đòn.
    const reflected = Math.min(from.left - 1, Math.round(wound * (to.powers.reflect ?? 0)));
    from.left -= reflected;

    const heal = Math.round(from.hp * (skill?.heal ?? 0)) + Math.round(wound * (from.powers.lifesteal ?? 0));
    const healed = Math.min(from.hp - from.left, heal);
    from.left += healed;
    if (skill?.shield) from.shield = Math.max(from.shield, Math.round(from.hp * skill.shield));
    if (skill?.slow && !dodged) to.slow = { rate: skill.slow, turns: slowTurns };
    if (skill?.burn && !dodged) to.burns.push({ damage: Math.round(from.attack * skill.burn), turns: burnTurns });
    log.push({
      side,
      damage,
      crit: crit && !dodged,
      dodged,
      pill,
      cure,
      cured,
      tired,
      skill: skill?.name ?? null,
      burned,
      healed,
      reflected,
      revived,
      reborn,
      shield: skill?.shield ? from.shield : 0,
      slow: dodged ? 0 : (skill?.slow ?? 0),
      burn: Boolean(skill?.burn) && !dodged,
      energy: energies(),
      left: left(),
    });
  }
  const [mine, theirs] = left();
  return { win: mine / first.hp > theirs / second.hp, left: [mine, theirs], rounds: Math.ceil(log.length / 2), log, used: sides.map(({ used }) => used) };
}
