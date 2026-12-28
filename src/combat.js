import { config } from './config.js';
import { tierFromQi } from './realms.js';

/** Yêu thú theo cảnh giới của người săn. */
const MONSTERS = [
  ['Thanh Lang', 'Hỏa Hồ'], ['Thiết Bối Hùng', 'Độc Giác Mãng'], ['Xích Viêm Hổ', 'Băng Tinh Chu'],
  ['Lôi Ưng', 'Huyền Quy'], ['Tử Tinh Sư', 'U Minh Lang'], ['Phệ Hồn Điệp', 'Kim Sí Điểu'],
  ['Hư Không Thú', 'Cửu Đầu Xà'], ['Thôn Thiên Mãng', 'Bạch Ngọc Kỳ Lân'], ['Kiếp Lôi Giao', 'Ma Viêm Hống'],
  ['Tiên Hạc Đọa Ma', 'Hắc Thủy Huyền Xà'], ['Kim Giáp Thần Ngưu', 'Thái Âm Ngọc Thỏ'],
  ['Hỗn Độn Thú', 'Cùng Kỳ'], ['Thao Thiết', 'Đế Giang'],
];
export const HUNTS = {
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

/** HP, công, thủ (số nguyên) và tỉ lệ chí mạng của một người. */
export function fighter(row) {
  const stats = base(row);
  const { stat, luckCrit, maxCrit } = config.combat;
  return {
    hp: Math.round(stats.hp * (1 + row.the_phach * stat + row.dao_hp / 100)),
    attack: Math.round(stats.attack * (1 + row.ngo_tinh * stat + row.dao_attack / 100)),
    defense: Math.round(stats.defense * (1 + row.can_cot * stat + row.dao_defense / 100)),
    crit: Math.min(stats.crit + row.khi_van * luckCrit, maxCrit),
  };
}

export function monster(row, kind, random) {
  const { hp, attack, defense, crit } = base(row);
  const { power } = config.hunt.kinds[kind];
  const names = MONSTERS[row.realm];
  return {
    name: HUNTS[kind].prefix + names[Math.floor(random() * names.length)],
    hp: Math.round(hp * power),
    attack: Math.round(attack * power),
    defense: Math.round(defense * power),
    crit,
  };
}

/** Đánh theo lượt đến khi một bên hết HP. Hết số hiệp thì ai còn tỉ lệ HP cao hơn sẽ thắng. */
export function fight(first, second, random) {
  const { maxRounds, critDamage } = config.combat;
  const hit = (from, to) => {
    const crit = random() < from.crit ? critDamage : 1;
    const reduced = from.attack / (from.attack + to.defense);
    return Math.max(1, Math.round(from.attack * (0.85 + random() * 0.3) * reduced * crit));
  };
  const left = [first.hp, second.hp];
  let turn = random() < 0.5 ? 0 : 1;
  let turns = 0;
  while (left[0] > 0 && left[1] > 0 && turns < maxRounds * 2) {
    const target = 1 - turn;
    left[target] = Math.max(0, left[target] - (turn ? hit(second, first) : hit(first, second)));
    turn = target;
    turns += 1;
  }
  return { win: left[0] / first.hp > left[1] / second.hp, left, rounds: Math.ceil(turns / 2) };
}
