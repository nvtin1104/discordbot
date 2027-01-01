import { config } from '../config.js';
import { COLOR, mention, number, time } from '../format.js';
import { gearName, gradeName } from '../rules/gear.js';
import { itemLabel } from '../rules/items.js';
import { healthBar, pillsText, power } from './combat.js';
import { goodsLabel } from '../rules/market.js';
import { meetGist, meetText } from './npcs.js';
import { learnedText } from './alchemy.js';
import { lootText } from './loot.js';

const CALM = [
  'ngồi ngắm mây trôi bên vách núi, tâm cảnh tĩnh lặng',
  'nghe một lão tiều phu kể chuyện xưa, chợt có chỗ ngộ ra',
  'trú mưa trong ngôi miếu hoang, vận công một vòng',
  'đi qua một thung lũng đầy linh vụ, hít thở thật sâu',
];

/** Một món trang bị nhặt được. */
const gearText = (item) => `**${gearName(item)}** (${gradeName(item)})${item.left ? ' (túi đầy nên phải bỏ lại)' : ', mặc ở `/trangbi`'}`;

/** Lịch luyện tự diễn ra khi nhắn tin hoặc treo voice, bot chỉ báo kết quả. `report` báo khi linh khí giúp lên tầng. */
export function createJourney({ store, heaven, market, report, fortune }) {
  const willText = ({ now, max, fullAt }) => `💪 Tinh lực: **${now}/${max}**${now < max ? `, đầy ${time(fullAt)}` : ''}`;

  /** Kết quả một trận đánh. */
  function battleLines({ me, enemy, left, rounds, win, points, grant, loot, gear, used, bombed, lostWill = config.journey.lostWill, broken = [] }) {
    const lines = [
      `**${enemy.name}** (${power(enemy)})`,
      ...(bombed ? [`Ném 1 ${itemLabel('phich_lich')}, yêu thú trọng thương trước khi giao chiến.`] : []),
      `\nBạn: ${healthBar(left[0], me.hp)}`,
      `Yêu thú: ${healthBar(left[1], enemy.hp)}`,
      `Đánh ${rounds} hiệp.\n`,
    ];
    if (win) {
      lines.push(
        `🎉 Thắng! Nhận **${number(points)} linh thạch** và **${number(grant.amount)} linh khí**.`,
        ...loot.map((item) => `🎁 Rơi ra ${lootText(item)}.`),
        ...(gear ? [`🎁 Rơi ra ${gearText(gear)}.`] : []),
      );
    } else {
      lines.push(`😵 Bạn thua và bị thương, mất thêm ${lostWill} tinh lực, trang bị mòn đi.`);
    }
    if (used.length) lines.push(`💊 Đã tự dùng ${pillsText(used)}.`);
    if (broken.length) lines.push(`🔧 Đã hỏng: ${broken.join(', ')}. Sửa ở \`/trangbi\`.`);
    return lines;
  }

  /** Tiêu đề và các dòng kể lại một chuyến đi. */
  function story(result) {
    const { event, lured, points, grant, loot, gear, enemy, fled, caught, win, herb, ore, learned, deal } = result;
    if (deal) return ['🛒 Thương nhân lang thang', market.dealView(deal).lines];
    if (event === 'npc') return ['👥 Hữu duyên thiên lý', [meetText(result)]];
    if (event === 'beast' || event === 'ambush') {
      const intro =
        event === 'ambush' ? 'Yêu thú lao ra từ bóng tối, không kịp bỏ chạy!'
        : lured ? `Đốt 1 ${itemLabel(lured)}, mùi hương lan khắp núi rừng, yêu thú tìm đến.`
        : 'Cỏ cây bỗng lay động dữ dội, yêu thú chặn đường!';
      if (fled) return ['💨 Bỏ trốn', [intro, `Tự biết không địch lại, bạn thi triển thân pháp cắt đuôi được **${enemy.name}**.`]];
      const title = win ? '⚔️ Chiến thắng' : '⚔️ Thất bại';
      return [title, [intro, ...(caught ? ['Bạn bỏ chạy nhưng không thoát và bị đánh trước!'] : []), ...battleLines(result)]];
    }
    const text = {
      stones: () => `Bạn tìm được **${number(points)} linh thạch** trong một hang động.`,
      item: () => `Bạn nhặt được **${lootText(loot[0])}**.`,
      insight: () => `Bạn ngồi dưới gốc bồ đề ngàn năm, tâm trí bừng sáng, bên cạnh là **${lootText(loot[0])}**. Dùng ở \`/tuido\` để tăng ngộ tính.`,
      herb: () => `Bạn hái được **${herb.count} ${itemLabel(herb.item)}** bên sườn núi.`,
      ore: () => `Bạn tìm thấy một mỏ khoáng, đào được **${ore.count} ${itemLabel(ore.item)}**.${learned ? ` Bên trong còn có ${learnedText(learned)}. Xem ở \`/luyenkhi\`.` : ''}`,
      recipe: () => `Trong một động phủ bỏ hoang, bạn tìm được đan phương vô chủ: ${learnedText(learned)}. Xem ở \`/luyendan\`.`,
      auction: () => 'Bạn lạc vào một phường thị bí mật, một phiên đấu giá sắp bắt đầu!',
      gear: () => `Bạn tìm thấy ${gearText(gear)}.`,
      calm: () => `Bạn ${CALM[grant.amount % CALM.length]}, được **${number(grant.amount)} linh khí**.`,
    };
    return ['🧭 Lịch luyện', [text[event]()]];
  }

  /** Một dòng kể lại chuyến đi cho nhật ký. */
  function gist(result) {
    const { event, points, grant, loot = [], gear, enemy, fled, win, herb, ore, learned, deal, auction } = result;
    if (event === 'npc') return meetGist(result);
    if (enemy) {
      if (fled) return `gặp **${enemy.name}**, chạy thoát`;
      if (!win) return `thua **${enemy.name}**${event === 'ambush' ? ' khi bị tập kích' : ''}`;
      const prizes = [`${number(points)} linh thạch`, ...loot.map(lootText), ...(gear ? [gearName(gear)] : [])];
      return `hạ **${enemy.name}**, được ${prizes.join(', ')}`;
    }
    if (deal) return `gặp thương nhân bán **${goodsLabel(deal)}** giá ${number(deal.price)} linh thạch`;
    if (herb) return `hái được **${herb.count} ${itemLabel(herb.item)}**`;
    if (ore) return `đào được **${ore.count} ${itemLabel(ore.item)}**${learned ? ` và ${learnedText(learned)}` : ''}`;
    if (learned) return `tìm được đan phương vô chủ ${learnedText(learned)}`;
    if (auction) return `lạc vào phường thị đang đấu giá **${goodsLabel(auction)}**`;
    if (gear) return `tìm thấy ${gearText(gear)}`;
    if (loot.length) return `nhặt được **${lootText(loot[0])}**`;
    return points ? `tìm được **${number(points)} linh thạch**` : `dạo chơi yên bình, được ${number(grant.amount)} linh khí`;
  }

  return {
    /** Gọi khi một người vừa nhắn tin hoặc treo voice, thỉnh thoảng họ đi lịch luyện. `source`: 'chat' hoặc 'voice'. */
    async wander(guildId, userId, source, now, channelId, options = {}) {
      const { roomPeers = 1, roommates = [] } = options;
      const result = roomPeers > 1 ? store.wander(guildId, userId, source, now, { roomPeers }) : store.wander(guildId, userId, source, now);
      if (!result) return;
      const [title, lines] = story(result);
      const co = result.coCultivate;
      const coLines = [];
      if (co?.recoveredPill) coLines.push(`💊 Đã tự dùng 1 ${itemLabel(co.recoveredPill.item)}, hồi **+${co.recoveredPill.amount}** tinh lực.`);
      if (co?.peers >= 2) {
        const extras = [
          `lực chiến **+${Math.round(co.combatBonus * 100)}%**`,
          `phần thưởng **+${Math.round(co.rewardBonus * 100)}%**`,
        ];
        coLines.push(`👥 Lịch luyện chung cùng phòng (**${co.peers} người**): ${extras.join(', ')}.`);
      }
      if (co?.willGained) coLines.push(`💪 Tâm thần vững vàng hơn, tinh lực tối đa **+${co.willGained}**!`);
      const description = [
        mention(userId),
        ...lines,
        ...(result.companion ? [`🤝 **${result.companion.name}** đồng hành${result.companion.trips > 1 ? `, còn ${result.companion.trips - 1} chuyến` : ', chuyến này là chuyến cuối'}.`] : []),
        ...coLines,
        '',
        `${willText(result.will)} (chuyến này tốn ${result.cost ?? config.journey.cost})`,
      ].join('\n');
      const { deal, auction } = result;
      await heaven.tell(
        guildId,
        userId,
        `🧭 ${gist(result)}`,
        // Thương nhân chỉ chờ một lúc nên nhắc tên để người đó biết.
        { ...(deal && { content: mention(userId), components: market.dealView(deal).components }), embeds: [{ color: COLOR, title, description }] },
        channelId,
      );
      if (auction) await market.post(guildId, userId, auction, channelId);
      if (result.grant) await report(guildId, userId, result.grant, channelId);
      if (co?.fortuneOffer && fortune?.announce) await fortune.announce(guildId, userId, co.fortuneOffer, channelId);
      if (roommates.length && store.shareRoomJourney) {
        const shared = store.shareRoomJourney(guildId, roommates, now);
        for (const mate of shared) {
          await report(guildId, mate.userId, mate.grant, channelId);
        }
      }
    },
  };
}
