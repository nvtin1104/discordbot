import catalog from '../catalog/giao-dich.json' with { type: 'json' };
import { formulaLabel } from './alchemy.js';
import { config } from '../config.js';
import { blueprintLabel, isBlueprint } from './forge.js';
import { itemLabel } from './items.js';

/** Hàng của thương nhân và hàng đấu giá: khóa vật phẩm -> { count, price, weight }. dan_quyen là một đan phương, khi_pho là một khí phổ. */
export const MERCHANT = catalog.merchant;
export const AUCTION = catalog.auction;

/** Giá thấp nhất cho lần trả tiếp theo của một phiên đấu giá. */
export const minBid = ({ price, bidder }) => (bidder ? Math.ceil(price * (1 + config.trade.steps[0])) : price);

/** Tên một lô hàng. `formula` là đan phương hoặc khí phổ thì khác null. */
export const goodsLabel = ({ item, count, formula }) => (formula ? (isBlueprint(formula) ? blueprintLabel(formula) : formulaLabel(formula)) : `${count} ${itemLabel(item)}`);
