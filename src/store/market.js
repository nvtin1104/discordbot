import { rarityOf } from '../rules/alchemy.js';
import { config } from '../config.js';
import { blueprintPrice, isBlueprint } from '../rules/forge.js';
import { sizeOf } from '../rules/gear.js';
import { willOf } from '../rules/journey.js';
import { willingPrice } from '../rules/personality.js';
import { REALMS, progressOf } from '../rules/realms.js';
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

/** Cột thêm sau khi bảng đã chạy thật. worth: giá trị món hàng. seen: tính cách đã quyết xong. needed: đơn hàng đúng thứ người chơi cần. auto: người dẫn đầu do tính cách tự trả. */
const ADDED_COLUMNS = {
  deals: ['worth', 'seen', 'needed'],
  auctions: ['worth', 'auto', ['seller', "TEXT NOT NULL DEFAULT ''"], ['npc_bidder', "TEXT NOT NULL DEFAULT ''"]],
};

/** Giá thương nhân bán cho một người: giảm theo danh vọng nhưng không thấp hơn giá thu mua, để không mua đi bán lại có lời. */
export const dealPrice = (row, { item, count }, price) => Math.max(priceFor(row, price), (ITEMS[item]?.sell ?? 0) * count);

/** Thương nhân lang thang và đấu giá, gặp khi lịch luyện. Nhận các hàm chung từ cultivation/index.js. */
export function createMarket({ db, sql, transaction, ensure, addPoints, takePoints, random, pick, read, addItem, takeItem, countItem, gear, learn, rollFormula, learnBlueprint, rollBlueprint, update, resetDay, activePeople, npcs }) {
  db.exec(SCHEMA);
  for (const [table, names] of Object.entries(ADDED_COLUMNS)) {
    const existing = sql(`SELECT name FROM pragma_table_info('${table}')`).all().map(({ name }) => name);
    for (const entry of names) {
      const [name, def] = Array.isArray(entry) ? entry : [entry, 'INTEGER NOT NULL DEFAULT 0'];
      if (!existing.includes(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${def}`);
    }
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

  /** Gợi ý các đơn hàng người chơi đang cần dựa vào cảnh giới, tinh lực và túi đồ. */
  function neededOffers(row, now) {
    const offers = [];
    const have = (item) => (countItem ? countItem(row.guild_id, row.user_id, item) : 0);
    const { now: will, max: maxWill } = willOf(row, now);
    if (will < maxWill * 0.6 && have('hoi_luc') < 2 && ITEMS.hoi_luc?.price) {
      offers.push({ item: 'hoi_luc', count: 2, formula: null, worth: ITEMS.hoi_luc.price * 2 });
    }
    if (row.realm < REALMS.length - 1 && progressOf(row).tier >= 10) {
      const pill = REALMS[row.realm + 1].pill;
      if (pill && ITEMS[pill]?.price && have(pill) < 1) {
        offers.push({ item: pill, count: 1, formula: null, worth: ITEMS[pill].price });
      }
      if (ITEMS.pha_chuong?.price && have('pha_chuong') < 1) {
        offers.push({ item: 'pha_chuong', count: 1, formula: null, worth: ITEMS.pha_chuong.price });
      }
      if (ITEMS.ho_mach?.price && have('ho_mach') < 1) {
        offers.push({ item: 'ho_mach', count: 1, formula: null, worth: ITEMS.ho_mach.price });
      }
    }
    for (const key of ['yeu_dan', 'huyet_sam', 'bang_tam', 'tu_chi', 'han_thiet']) {
      if (MERCHANT[key]?.price && have(key) < 3) {
        offers.push({ item: key, count: MERCHANT[key].count, formula: null, worth: MERCHANT[key].price });
      }
    }
    return offers;
  }

  /** Thương nhân mời một người mua: { id, item, count, formula, price, expires_at, needed }. */
  function meet(row, now) {
    const { dealMs, minRate, maxRate } = config.trade;
    const { now: will, max: maxWill } = willOf(row, now);
    const hasNeeds = row.realm > 0 || row.will_used > config.journey.cost || will < maxWill * 0.6 || progressOf(row).tier >= 10;
    const neededList = hasNeeds ? neededOffers(row, now) : [];
    const pickNeeded = neededList.length > 0 && random() < 0.65;
    const { worth, ...goods } = pickNeeded ? neededList[Math.floor(random() * neededList.length)] : roll(MERCHANT);
    const deal = {
      id: crypto.randomUUID(),
      ...goods,
      price: dealPrice(row, goods, Math.round(worth * (minRate + random() * (maxRate - minRate)))),
      expires_at: now + dealMs,
      needed: pickNeeded ? 1 : 0,
    };
    sql('DELETE FROM deals WHERE expires_at <= ?').run(now);
    sql('INSERT INTO deals (id, guild_id, user_id, item, count, formula, price, expires_at, worth, needed) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      deal.id, row.guild_id, row.user_id, deal.item, deal.count, deal.formula, deal.price, deal.expires_at, worth, deal.needed,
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
    const next = { price: amount, bidder: userId, npc_bidder: '', auto: Number(auto), expires_at: Math.max(auction.expires_at, now + config.trade.lateMs) };
    sql('UPDATE auctions SET price = ?, bidder = ?, npc_bidder = ?, auto = ?, expires_at = ? WHERE id = ?').run(next.price, next.bidder, next.npc_bidder, next.auto, next.expires_at, id);
    return { status: 'ok', auction: { ...auction, ...next } };
  }

  /** Số linh thạch cao nhất người này tự bỏ ra cho một món: theo tính cách và số đang có. Đơn hàng đang cần xét theo linh thạch hiện có. */
  function autoLimit(row, goods, now) {
    if (row.trade_off || !row.tinh_cach || !goods.worth) return 0;
    resetDay(row, now);
    const points = sql('SELECT points FROM members WHERE guild_id = ? AND user_id = ?').get(row.guild_id, row.user_id)?.points ?? 0;
    if (goods.needed) return Math.min(willingPrice(row, goods), points);
    return Math.min(willingPrice(row, goods), row.auto_budget, points);
  }
  const spend = (row, amount) => update(row, { auto_budget: Math.max(0, row.auto_budget - amount) });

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
                .filter((row) => row.user_id !== auction.bidder && row.user_id !== auction.seller)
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
          if (auction.seller === userId) return { status: 'seller', auction };
          if (auction.bidder === userId) return { status: 'leading', auction };
          if (!Number.isSafeInteger(amount) || amount < minBid(auction)) return { status: 'low', auction };
          ensure(guildId, userId);
          return raise(auction, userId, amount, now, false);
        }),

      /** Người chơi tự đem vật phẩm trong túi lên sàn đấu giá. */
      openPlayerAuction: (guildId, userId, item, count = 1, startPrice = 0, now = Date.now()) =>
        transaction(() => {
          if (sql('SELECT 1 FROM auctions WHERE guild_id = ?').get(guildId)) return { status: 'busy' };
          if (!Object.hasOwn(ITEMS, item) || !Number.isSafeInteger(count) || count < 1 || !Number.isSafeInteger(startPrice) || startPrice < 0) return { status: 'none' };
          const have = countItem ? countItem(guildId, userId, item) : 0;
          if (have < count) return { status: 'poor' };
          if (!takeItem(guildId, userId, item, count)) return { status: 'poor' };
          const worth = Math.max(startPrice, (ITEMS[item].price ?? (ITEMS[item].sell ?? 50) * 2) * count);
          const price = startPrice > 0 ? startPrice : Math.max(10, Math.round(worth * config.trade.startRate));
          const auction = {
            id: crypto.randomUUID(),
            guild_id: guildId,
            user_id: userId,
            seller: userId,
            item,
            count,
            formula: null,
            price,
            bidder: null,
            npc_bidder: '',
            expires_at: now + config.trade.auctionMs,
            worth,
          };
          sql('INSERT INTO auctions (id, guild_id, user_id, seller, item, count, formula, price, expires_at, worth) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
            auction.id, guildId, userId, userId, item, count, null, price, auction.expires_at, worth,
          );
          return { status: 'ok', auction };
        }),

      /** NPC tham gia tranh đoạt trong phiên đấu giá. */
      npcBids: (now) =>
        transaction(() => {
          if (!npcs?.living) return [];
          return sql('SELECT * FROM auctions WHERE expires_at > ? AND expires_at <= ?')
            .all(now, now + config.personality.trade.auctionMs * 2)
            .flatMap((auction) => {
              const people = npcs.living(auction.guild_id);
              if (!people.length || random() >= 0.4) return [];
              const npc = people[Math.floor(random() * people.length)];
              if (npc.name === auction.npc_bidder) return [];
              const least = minBid(auction);
              const limit = Math.floor((auction.worth || auction.price) * (0.7 + random() * 0.25));
              if (limit < least) return [];
              if (auction.bidder) {
                addPoints(auction.guild_id, auction.bidder, auction.price, `Bị ${npc.name} vượt giá ${goodsLabel(auction)}`);
                if (auction.auto) sql('UPDATE cultivators SET auto_budget = auto_budget + ? WHERE guild_id = ? AND user_id = ?').run(auction.price, auction.guild_id, auction.bidder);
              }
              const next = { price: least, bidder: null, npc_bidder: npc.name, auto: 1, expires_at: Math.max(auction.expires_at, now + config.trade.lateMs) };
              sql('UPDATE auctions SET price = ?, bidder = NULL, npc_bidder = ?, auto = 1, expires_at = ? WHERE id = ?').run(next.price, next.npc_bidder, next.expires_at, auction.id);
              return [{ ...auction, ...next }];
            });
        }),

      /** Chốt các phiên hết giờ, giao hàng cho người thắng kể cả khi túi đầy. Trả tiền hoặc hoàn hàng cho người bán. */
      settleAuctions: (now) =>
        transaction(() =>
          sql('SELECT * FROM auctions WHERE expires_at <= ?')
            .all(now)
            .map((auction) => {
              sql('DELETE FROM auctions WHERE id = ?').run(auction.id);
              if (auction.seller) {
                if (auction.bidder || auction.npc_bidder) {
                  addPoints(auction.guild_id, auction.seller, auction.price, `Bán đấu giá ${goodsLabel(auction)}`);
                } else {
                  addItem(auction.guild_id, auction.seller, auction.item, auction.count);
                }
              }
              return { auction, learned: auction.bidder ? deliver(read(auction.guild_id, auction.bidder), auction) : null };
            }),
        ),
    },
  };
}
