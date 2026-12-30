import { rarityOf } from './alchemy.js';
import { config } from './config.js';
import { blueprintPrice, isBlueprint } from './forge.js';
import { sizeOf } from './gear.js';
import { priceFor } from './renown.js';
import { ITEMS } from './items.js';
import { AUCTION, MERCHANT, goodsLabel, minBid } from './market.js';

// `price` của phiên đấu giá là giá khởi điểm khi chưa ai trả, sau đó là giá cao nhất. Linh thạch của người dẫn đầu đã bị giữ.
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS deals (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    item TEXT NOT NULL,
    count INTEGER NOT NULL,
    formula TEXT,
    price INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS auctions (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL UNIQUE,
    user_id TEXT NOT NULL,
    channel_id TEXT,
    message_id TEXT,
    item TEXT NOT NULL,
    count INTEGER NOT NULL,
    formula TEXT,
    price INTEGER NOT NULL,
    bidder TEXT,
    expires_at INTEGER NOT NULL
  );
`;

/** Giá thương nhân bán cho một người: giảm theo danh vọng nhưng không thấp hơn giá thu mua, để không mua đi bán lại có lời. */
export const dealPrice = (row, { item, count }, price) => Math.max(priceFor(row, price), (ITEMS[item]?.sell ?? 0) * count);

/** Thương nhân lang thang và đấu giá, gặp khi lịch luyện. Nhận các hàm chung từ cultivationStore.js. */
export function createMarket({ db, sql, transaction, ensure, addPoints, takePoints, random, pick, read, addItem, gear, learn, rollFormula, learnBlueprint, rollBlueprint }) {
  db.exec(SCHEMA);

  /** Bốc một lô hàng. `rarities`: độ hiếm của đan phương, có thì khí phổ cũng là bản vẽ độc bản. */
  function roll(goods, rarities) {
    const item = pick(Object.entries(goods).map(([key, { weight }]) => [key, weight]));
    const { count, price } = goods[item];
    if (item === 'khi_pho') {
      const formula = rollBlueprint(null, Boolean(rarities));
      return { item, count, formula, worth: blueprintPrice(formula) };
    }
    const formula = item === 'dan_quyen' ? rollFormula(null, rarities) : null;
    return { item, count, formula, worth: formula ? rarityOf(formula).price : price };
  }
  /** Giao hàng: đan phương, khí phổ thì tự học, vật phẩm thì vào túi. */
  function deliver(row, { item, count, formula }) {
    if (formula) return (isBlueprint(formula) ? learnBlueprint : learn)(row, formula);
    addItem(row.guild_id, row.user_id, item, count);
    return null;
  }

  /** Thương nhân mời một người mua: { id, item, count, formula, price, expires_at }. */
  function meet(row, now) {
    const { dealMs, minRate, maxRate } = config.trade;
    const { worth, ...goods } = roll(MERCHANT);
    const deal = { id: crypto.randomUUID(), ...goods, price: dealPrice(row, goods, Math.round(worth * (minRate + random() * (maxRate - minRate)))), expires_at: now + dealMs };
    sql('DELETE FROM deals WHERE expires_at <= ?').run(now);
    sql('INSERT INTO deals (id, guild_id, user_id, item, count, formula, price, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
      deal.id, row.guild_id, row.user_id, deal.item, deal.count, deal.formula, deal.price, deal.expires_at,
    );
    return deal;
  }

  /** Mở một phiên đấu giá do `row` tìm thấy, hoặc null nếu máy chủ đang có phiên khác. */
  function openAuction(row, now) {
    if (sql('SELECT 1 FROM auctions WHERE guild_id = ?').get(row.guild_id)) return null;
    const { auctionMs, startRate, rare } = config.trade;
    const { worth, ...goods } = roll(AUCTION, rare);
    const auction = { id: crypto.randomUUID(), ...goods, price: Math.round(worth * startRate), bidder: null, expires_at: now + auctionMs };
    sql('INSERT INTO auctions (id, guild_id, user_id, item, count, formula, price, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
      auction.id, row.guild_id, row.user_id, auction.item, auction.count, auction.formula, auction.price, auction.expires_at,
    );
    return auction;
  }

  return {
    meet,
    openAuction,

    methods: {
      /** Mua của thương nhân: { status: 'none' (hết hạn, đã mua hoặc của người khác) | 'poor' | 'full' | 'ok', deal, learned }. */
      buyDeal: (id, guildId, userId, now) =>
        transaction(() => {
          const deal = sql('SELECT * FROM deals WHERE id = ? AND guild_id = ? AND user_id = ? AND expires_at > ?').get(id, guildId, userId, now);
          if (!deal) return { status: 'none' };
          ensure(guildId, userId);
          const row = read(guildId, userId);
          if (!deal.formula && gear.freeSpace(row) < sizeOf(deal.item) * deal.count) return { status: 'full', deal };
          if (!takePoints(guildId, userId, deal.price, `Mua ${goodsLabel(deal)} của thương nhân`)) return { status: 'poor', deal };
          sql('DELETE FROM deals WHERE id = ?').run(id);
          return { status: 'ok', deal, learned: deliver(row, deal) };
        }),

      /** Nhớ tin nhắn của phiên đấu giá để sửa khi kết thúc. */
      postAuction: (id, channelId, messageId) =>
        sql('UPDATE auctions SET channel_id = ?, message_id = ? WHERE id = ?').run(channelId, messageId, id),

      /**
       * Trả giá: { status: 'none' (đã kết thúc) | 'leading' (đang dẫn đầu) | 'low' (đã có giá cao hơn) | 'poor' | 'ok', auction }.
       * Linh thạch bị giữ ngay, người bị vượt giá được trả lại.
       */
      bid: (id, guildId, userId, amount, now) =>
        transaction(() => {
          const auction = sql('SELECT * FROM auctions WHERE id = ? AND guild_id = ? AND expires_at > ?').get(id, guildId, now);
          if (!auction) return { status: 'none' };
          if (auction.bidder === userId) return { status: 'leading', auction };
          if (!Number.isSafeInteger(amount) || amount < minBid(auction)) return { status: 'low', auction };
          ensure(guildId, userId);
          if (!takePoints(guildId, userId, amount, `Trả giá ${goodsLabel(auction)}`)) return { status: 'poor', auction };
          if (auction.bidder) addPoints(guildId, auction.bidder, auction.price, `Bị vượt giá ${goodsLabel(auction)}`);
          const next = { price: amount, bidder: userId, expires_at: Math.max(auction.expires_at, now + config.trade.lateMs) };
          sql('UPDATE auctions SET price = ?, bidder = ?, expires_at = ? WHERE id = ?').run(next.price, next.bidder, next.expires_at, id);
          return { status: 'ok', auction: { ...auction, ...next } };
        }),

      /** Chốt các phiên hết giờ, giao hàng cho người thắng kể cả khi túi đầy. Trả về [{ auction, learned }]. */
      settleAuctions: (now) =>
        transaction(() =>
          sql('SELECT * FROM auctions WHERE expires_at <= ?')
            .all(now)
            .map((auction) => {
              sql('DELETE FROM auctions WHERE id = ?').run(auction.id);
              return { auction, learned: auction.bidder ? deliver(read(auction.guild_id, auction.bidder), auction) : null };
            }),
        ),
    },
  };
}
