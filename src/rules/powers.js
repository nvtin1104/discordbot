import catalog from '../catalog/than-thong.json' with { type: 'json' };
import { config } from '../config.js';
import { levelOf } from './techniques.js';

/** Phẩm giai thần thông từ thấp đến cao. Vị trí được lưu trong cơ sở dữ liệu. */
export const POWER_RANKS = catalog.ranks;
export const POWER_TYPES = catalog.types;
/** Mọi thần thông. `bonus`: % chỉ số của loại buff. `effect`: tác dụng trong trận của loại bị động. */
export const POWERS = catalog.powers;

const EFFECTS = {
  lifesteal: (value) => `hút ${value} sát thương thành HP`,
  reflect: (value) => `phản ${value} sát thương phải chịu`,
  ward: (value) => `vào trận có khiên ${value} HP`,
  pierce: (value) => `mọi đòn bỏ qua ${value} thủ`,
  revive: (value) => `gục lần đầu thì hồi lại ${value} HP`,
  execute: (value) => `+${value} sát thương khi địch dưới ${Math.round(config.power.executeBelow * 100)}% HP`,
};
const STATS = { hp: 'HP', attack: 'công', defense: 'thủ', haste: 'tốc đánh', crit: 'chí mạng', energy: 'linh lực', dodge: 'né đòn', guard: 'giảm thương', speed: 'tu luyện' };

const total = (row, group, key) =>
  (row.powers ?? []).reduce((sum, { key: power, rank }) => sum + (POWERS[power][group]?.[key] ?? 0) * POWER_RANKS[rank].rate, 0);
/** % cộng thêm từ các thần thông tăng chỉ số. */
export const powerBonus = (row, key) => total(row, 'bonus', key);
/** Tác dụng trong trận của các thần thông bị động. */
export const powerEffects = (row) => Object.fromEntries(Object.keys(EFFECTS).map((key) => [key, total(row, 'effect', key)]));

/** Chuyên tâm từ 0 đến 1: nửa theo cấp công pháp chủ tu, nửa theo thời gian chưa đổi công pháp. */
export function focusOf(row, now, joinedAt) {
  const since = row.technique_at ? row.technique_at - config.technique.switchMs : joinedAt;
  const days = since ? Math.max(0, (now - since) / 86_400_000) : 0;
  return (levelOf(row.technique_exp) / config.technique.maxLevel + Math.min(days / config.power.focusDays, 1)) / 2;
}

/** Trọng số từng phẩm giai theo điểm đột phá từ 0 đến 1: [[vị trí, trọng số]]. */
export const rankWeights = (score) => POWER_RANKS.map(({ low, high }, rank) => [rank, low + (high - low) * score]);

const short = (value) => value.toLocaleString('vi-VN', { maximumFractionDigits: 1 });
export const powerLabel = ({ key, rank }) => `${POWER_RANKS[rank].emoji} ${POWERS[key].name} (${POWER_RANKS[rank].name})`;
/** Tác dụng bị động trong trận: { lifesteal: 0.03, ... } dạng chữ. */
export const effectText = (effects) => Object.entries(effects).map(([name, value]) => EFFECTS[name](`${short(value * 100)}%`)).join(', ');
export function powerText({ key, rank }) {
  const { type, bonus = {}, effect = {} } = POWERS[key];
  const { rate } = POWER_RANKS[rank];
  const parts = [
    ...Object.entries(bonus).map(([name, value]) => `+${short(value * rate)}% ${STATS[name]}`),
    ...Object.entries(effect).map(([name, value]) => EFFECTS[name](`${short(value * rate * 100)}%`)),
  ];
  return `${POWER_TYPES[type].toLowerCase()}: ${parts.join(', ')}`;
}
