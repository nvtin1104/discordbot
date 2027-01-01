import { config } from '../config.js';
import { COLOR, durationText, mention, number, time } from '../format.js';
import { ITEMS } from '../rules/items.js';
import { goodsLabel, minBid } from '../rules/market.js';
import { learnedText } from './alchemy.js';
import { button, row } from './api.js';

/** Tác dụng của món hàng. Đan phương đã có tên đan nên không cần. */
const about = ({ item, formula }) => (formula ? 'Mua được là tự học, biết rồi thì tăng thông thạo.' : `${ITEMS[item].note}.`);

/** Thương nhân lang thang và đấu giá, gặp khi lịch luyện. */
export function createMarket({ store, api, heaven }) {
  const auctionView = (auction) => ({
    embeds: [
      {
        color: COLOR,
        title: '🔨 Phiên đấu giá',
        description: [
          `Món hàng: **${goodsLabel(auction)}**`,
          about(auction),
          '',
          auction.seller ? `Người bán: ${mention(auction.seller)}` : '',
          auction.bidder
            ? `Giá cao nhất: **${number(auction.price)} linh thạch** của ${mention(auction.bidder)}`
            : auction.npc_bidder
            ? `Giá cao nhất: **${number(auction.price)} linh thạch** của **${auction.npc_bidder}** (NPC)`
            : `Giá khởi điểm: **${number(auction.price)} linh thạch**`,
          `Kết thúc ${time(auction.expires_at)}. Trả giá thì linh thạch bị giữ ngay, bị vượt giá sẽ được trả lại.`,
        ].join('\n'),
      },
    ],
    components: [
      row(
        ...bids(auction).map((amount, index) => button(`daugia:${auction.id}:${amount}`, `Trả ${number(amount)}`, index ? 'secondary' : 'success')),
      ),
    ],
    allowed_mentions: { parse: [] },
  });
  /** Các mức giá trên nút, mức đầu là thấp nhất được chấp nhận. */
  function bids(auction) {
    const low = minBid(auction);
    return [...new Set([low, ...config.trade.steps.slice(1).map((step) => Math.max(low, Math.ceil(auction.price * (1 + step))))])];
  }

  return {
    /** Tin mời mua của thương nhân, gắn vào tin lịch luyện. */
    dealView: (deal) => ({
      lines: [
        `Một thương nhân lang thang chào bán **${goodsLabel(deal)}**${deal.needed ? ' *(đúng thứ bạn đang cần)*' : ''} với giá **${number(deal.price)} linh thạch**.`,
        `${about(deal)} Thương nhân rời đi ${time(deal.expires_at)}.`,
      ],
      components: [row(button(`thuongnhan:${deal.id}`, `Mua (${number(deal.price)})`, 'success'))],
    }),

    async buy(interaction, id) {
      const { guild_id: guildId, member } = interaction;
      const userId = member.user.id;
      const { status, deal, learned } = store.buyDeal(id, guildId, userId, Date.now());
      if (status !== 'ok') {
        const texts = {
          none: () => 'Cơ duyên này không phải của bạn, hoặc thương nhân đã rời đi.',
          poor: () => `Không đủ linh thạch, cần **${number(deal.price)}**.`,
          full: () => 'Túi không đủ chỗ, hãy dùng hoặc bán bớt ở `/tuido` rồi quay lại.',
        };
        await api.whisper(interaction, texts[status]());
        return;
      }
      const text = `mua ${learned ? learnedText(learned) : `**${goodsLabel(deal)}**`} của thương nhân với **${number(deal.price)} linh thạch**`;
      await api.update(interaction, {
        embeds: [{ color: COLOR, title: '🛒 Thương nhân lang thang', description: `${mention(userId)} đã ${text}.` }],
        components: [],
        allowed_mentions: { parse: [] },
      });
      await heaven.note(guildId, userId, `🛒 ${text}`, interaction.channel_id);
    },

    /** Đăng một phiên vừa mở. */
    async post(guildId, userId, auction, channelId) {
      const text = `🔨 phát hiện phiên đấu giá **${goodsLabel(auction)}**, khởi điểm ${number(auction.price)} linh thạch`;
      const content = `${mention(userId)} lạc vào một phường thị bí mật, đúng lúc phiên đấu giá mở ra! Ai cũng trả giá được trong ${durationText(config.trade.auctionMs)}.`;
      const sent = await heaven.tell(guildId, userId, text, { content, ...auctionView(auction) }, channelId);
      if (sent) store.postAuction(auction.id, sent.channelId, sent.messageId);
    },

    async bid(interaction, id, amount) {
      const { guild_id: guildId, member } = interaction;
      const userId = member.user.id;
      const { status, auction } = store.bid(id, guildId, userId, Number(amount), Date.now());
      if (status !== 'ok') {
        const texts = {
          none: () => 'Phiên đấu giá đã kết thúc.',
          leading: () => 'Bạn đang trả giá cao nhất rồi.',
          seller: () => 'Bạn không thể trả giá vật phẩm của chính mình.',
          low: () => `Đã có người trả cao hơn, giờ phải trả ít nhất **${number(minBid(auction))}** linh thạch.`,
          poor: () => `Không đủ linh thạch, cần **${number(Number(amount))}**.`,
        };
        await api.whisper(interaction, texts[status]());
        return;
      }
      await api.update(interaction, auctionView(auction));
      heaven.record(guildId, userId, `🔨 trả **${number(auction.price)}** cho ${goodsLabel(auction)}`);
    },

    /** Báo kết quả các phiên vừa hết giờ. Lỗi của một phiên không ảnh hưởng phiên khác. */
    async tick(now) {
      for (const { deal, learned } of store.autoDeals(now)) {
        const { guild_id: guildId, user_id: userId, price } = deal;
        await heaven.note(guildId, userId, `🛒 tự quyết mua ${learned ? learnedText(learned) : `**${goodsLabel(deal)}**`} của thương nhân với **${number(price)} linh thạch**`);
      }
      for (const auction of store.autoBids(now)) {
        const { guild_id: guildId, channel_id: channelId, message_id: messageId, bidder, price } = auction;
        heaven.record(guildId, bidder, `🔨 tự quyết trả **${number(price)}** cho ${goodsLabel(auction)}`);
        if (channelId && messageId) await api.edit(channelId, messageId, auctionView(auction)).catch((error) => console.error('Không sửa được tin đấu giá:', error));
      }
      for (const auction of store.npcBids?.(now) ?? []) {
        const { guild_id: guildId, channel_id: channelId, message_id: messageId, npc_bidder: npcBidder, price } = auction;
        heaven.record(guildId, null, `🔨 NPC **${npcBidder}** trả **${number(price)}** cho ${goodsLabel(auction)}`);
        if (channelId && messageId) await api.edit(channelId, messageId, auctionView(auction)).catch((error) => console.error('Không sửa được tin đấu giá:', error));
      }
      for (const { auction, learned } of store.settleAuctions(now)) {
        const { guild_id: guildId, channel_id: channelId, message_id: messageId, bidder, npc_bidder: npcBidder, price } = auction;
        const goods = `**${goodsLabel(auction)}**`;
        const text = bidder
          ? `🔨 thắng đấu giá ${learned ? learnedText(learned) : goods} với **${number(price)} linh thạch**`
          : npcBidder
          ? `🔨 NPC **${npcBidder}** thắng đấu giá ${goods} với **${number(price)} linh thạch**`
          : `🔨 Phiên đấu giá ${goods} kết thúc, không ai trả giá`;
        const result = {
          content: `${bidder ? `${mention(bidder)} ` : ''}${text}.`,
          allowed_mentions: { users: bidder ? [bidder] : [] },
        };
        if (channelId && messageId) {
          await api
            .edit(channelId, messageId, { ...auctionView(auction), components: [] })
            .catch((error) => console.error('Không sửa được tin đấu giá:', error));
        }
        await heaven
          .tell(guildId, bidder, text, result, channelId)
          .catch((error) => console.error('Không báo được kết quả đấu giá:', error));
      }
    },
  };
}
