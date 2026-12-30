import { rarityOf } from '../rules/alchemy.js';
import { config } from '../config.js';
import { blueprintPrice, isBlueprint } from '../rules/forge.js';
import { sizeOf } from '../rules/gear.js';
import { willingPrice } from '../rules/personality.js';
import { priceFor } from '../rules/renown.js';
import { ITEMS } from '../rules/items.js';
import { AUCTION, MERCHANT, goodsLabel, minBid } from '../rules/market.js';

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

/** Cột thêm sau khi bảng đã chạy thật. worth: giá trị món hàng. seen: tính cách đã quyết xong. auto: người dẫn đầu do tính cách tự trả. */
const ADDED_COLUMNS = { deals: ['worth', 'seen'], auctions: ['worth', 'auto'] };

/** Giá thương nhân bán cho một người: giảm theo danh vọng nhưng không thấp hơn giá thu mua, để không mua đi bán lại có lời. */
export const dealPrice = (row, { item, count }, price) => Math.max(priceFor(row, price), (ITEMS[item]?.sell ?? 0) * count);

/** Thương nhân lang thang và đấu giá, gặp khi lịch luyện. Nhận các hàm chung từ cultivation/index.js. */
export function createMarket({ db, sql, transaction, ensure, addPoints, takePoints, random, pick, read, addItem, gear, learn, rollFormula, learnBlueprint, rollBlueprint, update, resetDay, activePeople }) {
  db.exec(SCHEMA);
  for (const [table, names] of Object.entries(ADDED_COLUMNS)) {
    const existing = sql(`SELECT name FROM pragma_table_info('${table}')`).all().map(({ name }) => name);
    for (const name of names) if (!existing.includes(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} INTEGER NOT NULL DEFAULT 0`);
  }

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
    sql('INSERT INTO deals (id, guild_id, user_id, item, count, formula, price, expires_at, worth) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      deal.id, row.guild_id, row.user_id, deal.item, deal.count, deal.formula, deal.price, deal.expires_at, worth,
    );
    return deal;
  }

  /** Mở một phiên đấu giá do `row` tìm thấy, hoặc null nếu máy chủ đang có phiên khác. */
  function openAuction(row, now) {
    if (sql('SELECT 1 FROM auctions WHERE guild_id = ?').get(row.guild_id)) return null;
    const { auctionMs, startRate, rare } = config.trade;
    const { worth, ...goods } = roll(AUCTION, rare);
    const auction = { id: crypto.randomUUID(), ...goods, price: Math.round(worth * startRate), bidder: null, expires_at: now + auctionMs };
    sql('INSERT INTO auctions (id, guild_id, user_id, item, count, formula, price, expires_at, worth) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      auction.id, row.guild_id, row.user_id, auction.item, auction.count, auction.formula, auction.price, auction.expires_at, worth,
    );
    return auction;
  }

  /** Giao dịch với thương nhân, xem buyDeal. */
  function purchase(row, deal) {
    if (!deal.formula && gear.freeSpace(row) < sizeOf(deal.item) * deal.count) return { status: 'full', deal };
    if (!takePoints(row.guild_id, row.user_id, deal.price, `Mua ${goodsLabel(deal)} của thương nhân`)) return { status: 'poor', deal };
    sql('DELETE FROM deals WHERE id = ?').run(deal.id);
    return { status: 'ok', deal, learned: deliver(row, deal) };
  }

  /** Trả giá, xem bid. `auto`: do tính cách tự trả, bị vượt giá thì được trả lại cả hạn mức tự tiêu. */
  function raise(auction, userId, amount, now, auto) {
    const { id, guild_id: guildId } = auction;
    if (!takePoints(guildId, userId, amount, `Trả giá ${goodsLabel(auction)}`)) return { status: 'poor', auction };
    if (auction.bidder) {
      addPoints(guildId, auction.bidder, auction.price, `Bị vượt giá ${goodsLabel(auction)}`);
      if (auction.auto) sql('UPDATE cultivators SET auto_budget = auto_budget + ? WHERE guild_id = ? AND user_id = ?').run(auction.price, guildId, auction.bidder);
    }
    const next = { price: amount, bidder: userId, auto: Number(auto), expires_at: Math.max(auction.expires_at, now + config.trade.lateMs) };
    sql('UPDATE auctions SET price = ?, bidder = ?, auto = ?, expires_at = ? WHERE id = ?').run(next.price, next.bidder, next.auto, next.expires_at, id);
    return { status: 'ok', auction: { ...auction, ...next } };
  }

  /** Số linh thạch cao nhất người này tự bỏ ra cho một món: theo tính cách, trong hạn mức hôm nay và số đang có. */
  function autoLimit(row, goods, now) {
    if (row.trade_off || !row.tinh_cach || !goods.worth) return 0;
    resetDay(row, now);
    const points = sql('SELECT points FROM members WHERE guild_id = ? AND user_id = ?').get(row.guild_id, row.user_id)?.points ?? 0;
    return Math.min(willingPrice(row, goods), row.auto_budget, points);
  }
  const spend = (row, amount) => update(row, { auto_budget: row.auto_budget - amount });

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
          return purchase(read(guildId, userId), deal);
        }),

      /** Thương nhân sắp đi mà chủ nhân chưa quyết: tính cách tự quyết, mỗi món một lần. Trả về [{ deal, learned }] đã mua. */
      autoDeals: (now) =>
        transaction(() =>
          sql('UPDATE deals SET seen = 1 WHERE seen = 0 AND expires_at > ? AND expires_at <= ? RETURNING *')
            .all(now, now + config.personality.trade.dealMs)
            .flatMap((deal) => {
              ensure(deal.guild_id, deal.user_id);
              const row = read(deal.guild_id, deal.user_id);
              if (deal.price > autoLimit(row, deal, now)) return [];
              const result = purchase(row, deal);
              if (result.status !== 'ok') return [];
              spend(row, deal.price);
              return [result];
            }),
        ),

      /** Cuối phiên đấu giá: người chịu trả cao nhất tự trả, vừa đủ hơn người chịu trả thứ nhì. Trả về các phiên vừa đổi giá. */
      autoBids: (now) =>
        transaction(() =>
          sql('SELECT * FROM auctions WHERE expires_at > ? AND expires_at <= ?')
            .all(now, now + config.personality.trade.auctionMs)
            .flatMap((auction) => {
              const least = minBid(auction);
              const people = activePeople(auction.guild_id, now, config.personality.trade.activeMs)
                .filter((row) => row.user_id !== auction.bidder)
                .map((row) => ({ row, limit: autoLimit(row, auction, now) }))
                .filter(({ limit }) => limit >= least)
                .sort((a, b) => b.limit - a.limit);
              if (!people.length) return [];
              const [{ row, limit }, second] = people;
              const amount = Math.min(limit, Math.max(least, second?.limit ?? 0));
              const result = raise(auction, row.user_id, amount, now, true);
              if (result.status !== 'ok') return [];
              spend(row, amount);
              return [result.auction];
            }),
        ),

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
          return raise(auction, userId, amount, now, false);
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
