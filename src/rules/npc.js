import catalog from '../catalog/npc.json' with { type: 'json' };
import { fighter, powerOf } from './combat.js';
import { AXES, GENDERS, TRAITS, natureOf, natureText } from './personality.js';
import { DEFAULT_PHYSIQUE } from './physiques.js';
import { realmName, tierFromQi } from './realms.js';
import { DEFAULT_TECHNIQUE } from './techniques.js';

export const NPC = catalog.settings;
export const BOND = catalog.bond;
export const MEET = catalog.meet;
export const RACES = catalog.races;
export const { names: NAMES, lines: LINES } = catalog;

export const raceOf = (npc) => RACES[npc?.race] ?? RACES.nhan;
export const raceLabel = (npc) => {
  const race = raceOf(npc);
  return `${race.emoji} ${race.name}`;
};

/** Bậc quan hệ (0-3) theo điểm tương tác. */
export const bondLevel = (points) => Math.max(0, BOND.levels.findLastIndex((level) => points >= level.points));
export const isFriend = (bond) => Boolean(bond?.partner || bondLevel(bond?.points ?? 0) >= BOND.company.level);
export function bondText({ points, partner, grudge = 0 }) {
  if (partner) return `💞 Đạo lữ (${points} điểm)`;
  if (grudge >= BOND.grudge.nemesis) return `🩸 Huyết thù (${points} điểm)`;
  if (grudge >= BOND.grudge.hostile) return `⚔️ Thù hận (${points} điểm)`;
  const { name, emoji } = BOND.levels[bondLevel(points)];
  return points < 0 ? `💢 Hiềm khích (${points} điểm)` : `${emoji} ${name} (${points} điểm)`;
}
export function bondDetailText(bond) {
  const { affection = 0, grudge = 0, nhan_duyen: karma = 0 } = bond;
  return `Thiện cảm: **${affection}** · Cừu hận: **${grudge}** · Nhân duyên: **${karma}**`;
}
export const giftPrice = (npc) => Math.round(BOND.gift.price * (1 + npc.realm * BOND.gift.priceStep));

export const npcName = ({ name, gioi_tinh: gender }) => `${GENDERS[gender].emoji} **${name}**`;
export const npcRealm = ({ realm, qi }) => realmName(realm, tierFromQi(realm, qi));
export const npcText = (npc) => `${npcName(npc)} (${raceLabel(npc)}, ${npcRealm(npc)}, ${natureText(npc)})`;
/** Người không có gì ngoài tu vi, để tính chiến lực NPC. */
const PLAIN = {
  physique: DEFAULT_PHYSIQUE, technique: DEFAULT_TECHNIQUE, technique_exp: 0, elements: 1, root: 0, passives: [], skills: [], powers: [], gear: [],
  ngo_tinh: 0, can_cot: 0, khi_van: 0, the_phach: 0, debuff_combat: 0, war_until: 0, tran_until: 0,
};
export const npcFighter = (npc) => {
  const base = fighter({ ...PLAIN, realm: npc.realm, qi: npc.qi });
  const rate = raceOf(npc).powerRate ?? 1;
  if (rate === 1) return base;
  return { ...base, hp: Math.round(base.hp * rate), attack: Math.round(base.attack * rate), defense: Math.round(base.defense * rate) };
};
export const npcPower = (npc) => powerOf(npcFighter(npc));

/** Độ hợp tính của hai người, từ 0 đến 1, thường khoảng 0,5. */
export function affinity(first, second) {
  const [a, b] = [first, second].map(natureOf);
  return Math.max(0, 1 - AXES.reduce((sum, axis) => sum + Math.abs(a[axis] - b[axis]), 0) / (AXES.length * 2));
}
export const linesOf = (npc) => LINES[Object.keys(TRAITS)[npc.tinh_cach - 1]];
