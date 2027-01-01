import roots from '../catalog/linh-can.json' with { type: 'json' };
import attributes from '../catalog/thuoc-tinh.json' with { type: 'json' };
import catalog from '../catalog/canh-gioi.json' with { type: 'json' };
import { config } from '../config.js';
import { attributeBonus } from './attributes.js';
import { flyingSwordEffect } from './gear.js';
import { BUFFS, formation, pillFor, pillKey } from './items.js';
import { physiqueBonus } from './physiques.js';
import { mindOf } from './renown.js';
import { powerBonus } from './powers.js';
import { ELEMENTS, elementsOf, techniqueBonus } from './techniques.js';

/** Các cảnh giới từ thấp đến cao. `pill` là đan bắt buộc để đột phá LÊN cảnh giới đó. */
export const REALMS = catalog.realms;
export const TIERS = catalog.tiers;

/** Linh căn theo số hệ. Bậc đầu có đủ 5 hệ, mỗi bậc sau ít đi một hệ. */
export const ROOTS = roots.roots;
/** Ai cũng bắt đầu bằng Tứ linh căn sơ cấp. */
export const DEFAULT_ROOT = roots.defaultRoot;
/** Phẩm cấp linh căn, `speed` nhân với tốc độ theo số hệ. */
export const ROOT_GRADES = roots.grades;
export const rootSpeed = ({ root, root_grade: grade }) => ROOTS[root].speed * ROOT_GRADES[grade].speed;

/** Số hệ của một bậc linh căn. */
export const rootSize = (root) => ROOTS.length - root;
export const rootLabel = ({ root, root_grade: grade, elements }) =>
  `${ROOTS[root].name} ${ROOT_GRADES[grade].name.toLowerCase()} (${elementsOf(elements)
    .map((key) => `${ELEMENTS[key].emoji} ${ELEMENTS[key].name}`)
    .join(', ')})`;

/** Chỉ số nhân vật. Khóa cũng là tên cột trong cơ sở dữ liệu. */
export const STATS = attributes.stats;
/** Các chỉ số cộng được bằng điểm tiềm năng. Ngộ tính tăng từ đan, cơ duyên và phúc thưởng. */
export const OPEN_STATS = Object.keys(STATS).filter((key) => !STATS[key].pillOnly);

/**
 * Các bảng cấp đột phá, chỉ Trúc Cơ và Kim Đan chia phẩm cấp. `qi`: linh khí phải tích trữ và tiêu hao, so với cả cảnh giới.
 * `cost`: phần linh khí mọi tầng về sau cần thêm. `carry`: phần thưởng thêm cho mọi lần đột phá thường về sau.
 * `activities`: số loại hoạt động phải làm thêm. `chance`: cộng vào tỉ lệ thành công. `items`: vật phẩm cần thêm.
 * Còn lại là phần thưởng vĩnh viễn, cộng dồn qua mỗi lần đột phá (speed, hp, attack, defense tính theo %).
 */
export const PATHS = catalog.paths;
/** Bảng cấp đột phá để rời một cảnh giới. */
export const pathsFrom = (realm) => PATHS[REALMS[realm + 1]?.paths ?? 'thuong'];

/** Các cảnh giới có phẩm cấp. Khóa cũng là tên cột lưu phẩm, tính từ 1 theo thứ tự trong bảng, 0 là chưa có. */
export const FOUNDATIONS = Object.fromEntries(
  REALMS.map(({ paths }, realm) => [paths, realm]).filter(([paths]) => paths),
);
/** Loại Trúc Cơ và phẩm Kim Đan đã đạt. */
export const foundationsOf = (row) =>
  Object.keys(FOUNDATIONS).filter((key) => row[key]).map((key) => Object.values(PATHS[key])[row[key] - 1]);
/** Hệ số linh khí mọi tầng phải tích, căn cơ càng cao càng tốn. */
export const costRate = (row) => 1 + foundationsOf(row).reduce((sum, { cost }) => sum + cost, 0);

const GAINS = ['speed', 'hp', 'attack', 'defense'];
/** Thưởng vĩnh viễn (%) khi rời cảnh giới hiện tại. Đột phá thường được nhân theo căn cơ. */
export function pathGain(row, key) {
  const path = pathsFrom(row.realm)[key];
  const graded = Boolean(REALMS[row.realm + 1].paths);
  const rate = graded ? 1 : 1 + foundationsOf(row).reduce((sum, { carry }) => sum + carry, 0);
  return Object.fromEntries(GAINS.map((name) => [name, Math.round(path[name] * rate)]));
}

/**
 * Căn cơ cho người đột phá từ khi mọi cảnh giới đều có Nhân, Địa, Thiên đạo và chưa lưu phẩm:
 * cấp cao nhất đã đạt thành loại Trúc Cơ, cấp cao thứ hai thành phẩm Kim Đan (1, 4 hoặc 7).
 */
export function legacyFoundations(row) {
  const reached = [[row.dao_thien, 3], [row.dao_dia, 2], [row.dao_nhan, 1]].flatMap(([count, grade]) => Array(count).fill(grade));
  const missing = {};
  if (row.realm >= FOUNDATIONS.truc_co && !row.truc_co) missing.truc_co = reached[0] ?? 1;
  if (row.realm >= FOUNDATIONS.kim_dan && !row.kim_dan) missing.kim_dan = ((reached[1] ?? 1) - 1) * 3 + 1;
  return missing;
}

/** Linh khí cần để đi hết một tầng (1-12) của cảnh giới. `rate` là costRate của người đó. */
export function tierCost(realm, tier, rate = 1) {
  const { baseQi, growth, tierStep } = config.realm;
  return Math.round(baseQi * growth ** realm * (1 + tierStep * (tier - 1)) * rate);
}

/** Linh khí cần để viên mãn cả cảnh giới. */
export function realmCost(realm, rate = 1) {
  let total = 0;
  for (let tier = 1; tier <= TIERS; tier += 1) total += tierCost(realm, tier, rate);
  return total;
}

export const STAGES = catalog.stages;
/** Tầng và kỳ (0-3) hiện tại. `full` là đã viên mãn cả cảnh giới, khi đó `extra` là linh khí tích trữ thêm. */
export function tierFromQi(realm, qi, rate = 1) {
  let current = qi;
  for (let tier = 1; tier <= TIERS; tier += 1) {
    const needed = tierCost(realm, tier, rate);
    if (current < needed) {
      return { tier, stage: Math.floor((current / needed) * STAGES.length), current, needed, full: false, extra: 0 };
    }
    current -= needed;
  }
  const needed = tierCost(realm, TIERS, rate);
  return { tier: TIERS, stage: STAGES.length - 1, current: needed, needed, full: true, extra: current };
}
/** Tầng và kỳ của một người, theo căn cơ của họ. */
export const progressOf = (row) => tierFromQi(row.realm, row.qi, costRate(row));

export const realmName = (realm, { tier, stage, full }) =>
  `${REALMS[realm].name} ${full ? 'đại viên mãn' : `tầng ${tier} ${STAGES[stage]}`}`;

/** Nguồn linh khí có chỉ số và đan tăng tốc riêng. */
const SOURCES = { chat: 'ngo_tinh', voice: 'can_cot' };
/** Đan tăng tốc còn tác dụng: [{ kind, item, rate, until }]. */
export const activeBuffs = (row, now) =>
  Object.entries(BUFFS)
    .map(([kind, base]) => {
      const item = pillKey(base, row[`buff_${kind}_rank`]);
      return { kind, item, rate: pillFor(item, row.realm).use.rate, until: row[`buff_${kind}`] };
    })
    .filter(({ until }) => until > now);

/** Tốc độ tu luyện theo cảnh giới, linh căn, thể chất, công pháp, thần thông, cấp đột phá, đan, trận bàn, tâm tính và trạng thái xấu. `source` là 'chat', 'voice' hoặc bỏ trống. */
export function speed(row, now, source = null) {
  const stat = source ? row[SOURCES[source]] * config.stats.speed : 0;
  const buff = activeBuffs(row, now)
    .filter(({ kind }) => kind === 'all' || kind === source)
    .reduce((sum, { rate }) => sum + rate, 0);
  const array = formation(row, now);
  const field = array?.stat === 'speed' ? array.amount / 100 : 0;
  const natural = (1 + row.realm * config.realm.speedStep) * rootSpeed(row) * (1 + row.dao_speed / 100);
  const talent = 1 + (techniqueBonus(row).speed + physiqueBonus(row).speed + powerBonus(row, 'speed')) / 100;
  const sourceBonus = source === 'chat' ? attributeBonus(row, 'chatQi') : source === 'voice' ? attributeBonus(row, 'voiceQi') : 0;
  return natural * talent * (1 + stat) * (1 + buff + field) * (1 + mindOf(row).speed / 100) * (1 + sourceBonus) * (1 + attributeBonus(row, 'allQi')) * (1 + flyingSwordEffect(row, 'speed') / 100) * (row.debuff_speed > now ? config.woe.speed : 1);
}

/** Các yêu cầu để rời cảnh giới này, ngoài linh khí và đan. */
export function quest(realm) {
  const b = config.breakthrough;
  return {
    messages: b.messages + realm * b.messagesStep,
    minutes: b.minutes + realm * b.minutesStep,
    talk: b.talk + realm * b.talkStep,
    live: b.live + realm * b.liveStep,
    activities: b.activities[realm],
    days: b.days[realm],
    cores: b.cores + realm * b.coresStep,
    brews: (b.brews ?? 0) + realm * (b.brewsStep ?? 0),
  };
}

/** Tỉ lệ đột phá thành công, từ 0 đến 1. */
export function breakthroughChance(row, path) {
  const { chance, chanceStep, minChance, failBonus } = config.breakthrough;
  const base = Math.max(chance - row.realm * chanceStep, minChance) + pathsFrom(row.realm)[path].chance;
  const bonus =
    row.fails * failBonus + row.khi_van * config.stats.luckChance + attributeBonus(row, 'breakthrough') + mindOf(row).chance / 100 + (row.boost ? pillFor(pillKey('pha_chuong', row.boost), row.realm).chance : 0);
  return Math.min(Math.max(base + bonus, 0.05), 1);
}

/** Linh khí mất nếu đột phá thất bại. */
export function breakthroughLoss(row) {
  const { guard, maxGuard } = config.stats;
  const kept = 1 - Math.min(row.the_phach * guard, maxGuard);
  return Math.round(realmCost(row.realm, costRate(row)) * config.breakthrough.loss * kept * (1 - attributeBonus(row, 'lossReduction')) * (row.guard ? pillFor(pillKey('ho_mach', row.guard), row.realm).keep : 1));
}
