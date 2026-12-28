import { config } from './config.js';
import { itemLabel } from './items.js';
import { ROOTS, ROOT_GRADES } from './realms.js';
import { ELEMENTS, TECHNIQUES, elementsOf } from './techniques.js';

const KEYS = Object.keys(ELEMENTS);
const bit = (element) => 1 << KEYS.indexOf(element);

/**
 * Phương thuốc thay đổi linh căn, học từ Đan Phương. `item` là dị vật cần dùng. Khóa được lưu trong cơ sở dữ liệu, không được đổi.
 */
export const RECIPES = {
  nang: { name: 'Thăng Linh Phương', emoji: '🌟', item: 'thien_linh_qua', note: 'nâng một phẩm cấp' },
  bo: { name: 'Bổ Linh Phương', emoji: '➕', item: 'ngu_sac_thach', note: 'bổ sung một hệ còn thiếu' },
  tru: { name: 'Trừ Linh Phương', emoji: '✂️', item: 'hoa_linh_hoa', note: 'loại bỏ một hệ' },
  hoan: { name: 'Hoán Linh Phương', emoji: '🔄', item: 'hon_nguyen_dich', note: 'đổi một hệ sang hệ khác' },
};
export const EXOTICS = Object.values(RECIPES).map(({ item }) => item);

const missingOf = (row) => KEYS.filter((key) => !elementsOf(row.elements).includes(key));

/** Số dị vật cần cho phương thuốc với linh căn hiện tại, hoặc null nếu không áp dụng được. */
export function costOf(row, recipe) {
  const { gradeCosts, removeCosts, addCost, changeCost } = config.root;
  const size = elementsOf(row.elements).length;
  if (recipe === 'nang') return gradeCosts[row.root_grade] ?? null;
  if (recipe === 'tru') return size > 1 ? removeCosts[KEYS.length - size] : null;
  if (size === KEYS.length) return null;
  return recipe === 'bo' ? addCost : changeCost;
}

/** Mọi thay đổi làm được với linh căn này. `nang` kèm phẩm cấp hiện tại, để bấm hai lần không nâng hai cấp. */
export function changesOf(row) {
  const have = elementsOf(row.elements);
  const missing = missingOf(row);
  return [
    ...(row.root_grade < ROOT_GRADES.length - 1 ? [`nang:${row.root_grade}`] : []),
    ...missing.map((key) => `bo:${key}`),
    ...(have.length > 1 ? have.map((key) => `tru:${key}`) : []),
    ...have.flatMap((from) => missing.map((to) => `hoan:${from}:${to}`)),
  ];
}

/** Linh căn sau một thay đổi: { root, elements, root_grade }, hoặc null nếu không còn hợp lệ. */
export function applyChange(row, change) {
  if (!changesOf(row).includes(change)) return null;
  const [recipe, first, second] = change.split(':');
  let { elements, root_grade: grade } = row;
  if (recipe === 'nang') grade += 1;
  else if (recipe === 'bo') elements |= bit(first);
  else elements &= ~bit(first);
  if (recipe === 'hoan') elements |= bit(second);
  return { root: ROOTS.length - elementsOf(elements).length, elements, root_grade: grade };
}

const element = (key) => `${ELEMENTS[key].emoji} ${ELEMENTS[key].name}`;
export function changeText(change) {
  const [recipe, first, second] = change.split(':');
  if (recipe === 'nang') return `Nâng lên ${ROOT_GRADES[Number(first) + 1].name}`;
  if (recipe === 'bo') return `Bổ sung hệ ${element(first)}`;
  if (recipe === 'tru') return `Loại bỏ hệ ${element(first)}`;
  return `Đổi hệ ${element(first)} thành ${element(second)}`;
}
export const costText = (row, recipe) =>
  `${costOf(row, recipe)} ${itemLabel(RECIPES[recipe].item)}, ${config.root.cores} ${itemLabel('yeu_dan')}`;

/**
 * Các thay đổi cơ duyên có thể ban, dạng [thay đổi, trọng số]. Không động tới hệ của công pháp chủ tu,
 * vì sẽ làm công pháp mất nửa tác dụng.
 */
export function fortuneChanges(row) {
  const own = TECHNIQUES[row.technique].element;
  const groups = Object.groupBy(
    changesOf(row).filter((change) => !/^(tru|hoan):/.test(change) || change.split(':')[1] !== own),
    (change) => change.split(':')[0],
  );
  const { nang, tru, hoan, bo } = config.fortune.rootWeights;
  const weights = { nang: nang[row.root_grade], tru: tru[row.root], hoan, bo };
  return Object.entries(groups).flatMap(([recipe, changes]) =>
    changes.map((change) => [change, weights[recipe] / changes.length]),
  );
}
