import { config } from '../config.js';
import { mention, number, percent, time } from '../format.js';
import { itemLabel } from '../rules/items.js';
import { REALMS, STATS, realmName } from '../rules/realms.js';
import { techniqueLabel } from '../rules/techniques.js';
import { lootText, prize } from './loot.js';

export const WOES = { tau_hoa: '🔥 Tẩu hỏa nhập ma', tam_ma: '👁️ Tâm ma quấy nhiễu', danh_len: '🐾 Yêu thú đánh lén', cuop: '🥷 Gặp cướp', bi_danh: '👊 Tai bay vạ gió', set_danh: '🌩️ Thiên lôi giáng xuống' };

/** Báo những gì một người vừa nhận: lên tầng, cơ duyên, tham ngộ và kiếp nạn. */
export function createReport({ channels, heaven, fortune }) {
  /** Có vừa đạt tầng đáng thông báo không. */
  function isMilestone({ before, after }) {
    if (after.full && !before.full) return true;
    return config.realm.announceTiers.some((tier) => before.tier < tier && after.tier >= tier);
  }

  /** Báo ở kênh thông báo và ghi vào Thiên Đạo. `text` là dòng ghi lại, không kèm tên người. */
  async function announce(guildId, userId, content, text, chatChannel) {
    const sent = await channels.broadcast(guildId, chatChannel, { content, allowed_mentions: { users: [userId] } });
    await heaven.note(guildId, userId, text, sent?.channelId);
  }

  const tell = (guildId, userId, content, chatChannel) =>
    heaven.tell(guildId, userId, content.replace(`${mention(userId)} `, ''), { content, allowed_mentions: { users: [userId] } }, chatChannel);

  function findText(userId, find) {
    const start = `🍀 ${mention(userId)} gặp cơ duyên, `;
    if (find.breakthrough) {
      const { kind, item, price, clue, known } = find.breakthrough;
      if (kind === 'bought') return `${start}bắt gặp vật liệu đột phá đang thiếu và đã mua thẳng **${itemLabel(item)}** với **${number(price)} linh thạch**!`;
      if (kind === 'formula') return `${start}chưa đủ linh thạch mua **${itemLabel(item)}**, nhưng nhận được **📜 Đan phương ${itemLabel(item)}**${known ? ' (tăng thông thạo)' : ' (đã học)'}!`;
      if (kind === 'secretKey') return `${start}chưa đủ linh thạch mua **${itemLabel(item)}**, nhưng nhặt được **🗝️ Chìa khóa bí cảnh**! ${clue}.`;
      return `${start}phát hiện **🧭 Manh mối** về **${itemLabel(item)}**: ${clue}.`;
    }
    if (find.master) return `🧙 ${mention(userId)} gặp **${find.master}** chỉ điểm, ngộ ra **${number(find.grant.amount)} linh khí**!`;
    if (find.stat) {
      const { stat, amount, promotion } = find.stat;
      return `${start}được thiên địa tôi luyện: ${STATS[stat].emoji} **+${amount} ${STATS[stat].name} vĩnh viễn**!${promotion ? ` ✨ Lên **cấp ${promotion.level} – ${promotion.name}**${promotion.unlocked.length ? `, mở nội tại **${promotion.unlocked.join(', ')}**` : ''}!` : ''}`;
    }
    if (find.items.length) return `${start}nhặt được **${find.items.map(lootText).join('**, **')}**!`;
    return `${start}nhặt được **${prize(find)}**!`;
  }

  function woeText(userId, { kind, blocked, lost, until, enemy, win, points, will, broken }) {
    const start = `${WOES[kind]}! ${mention(userId)}`;
    if (blocked) return `${start} được ${itemLabel('ho_than')} che chở, bình an vô sự (đã dùng 1 lá).`;
    const { speed: slow, combat: weak } = config.woe;
    if (kind === 'tau_hoa') {
      return `${start} mất **${number(lost)}** linh khí, tốc độ tu luyện giảm ${percent(1 - slow)} đến ${time(until)}.`;
    }
    if (kind === 'tam_ma') return `${start} bị giảm ${percent(1 - weak)} công và thủ đến ${time(until)}.`;
    const damage = broken?.length ? ` Đã hỏng: ${broken.join(', ')}, sửa ở \`/trangbi\`.` : ' Trang bị bị mòn đi.';
    if (kind === 'cuop') return points ? `${start} bị cướp mất **${number(points)}** linh thạch!` : `${start} bị chặn đường, nhưng túi rỗng nên cướp cũng chán bỏ đi.`;
    if (kind === 'bi_danh') return `${start} va phải một tu sĩ nóng tính, bị đánh một trận, mất **${will}** tinh lực.${damage}`;
    if (kind === 'set_danh') return `${start} bị sét đánh trúng, mất **${number(lost)}** linh khí.${damage}`;
    return win
      ? `${start} đánh lui **${enemy.name}**.`
      : `${start} thua **${enemy.name}**, mất **${number(lost)}** linh khí.`;
  }

  /** Báo lên tầng ở kênh thông báo, báo nhặt được đồ ngay ở kênh đang chat. */
  async function report(guildId, userId, result, chatChannel) {
    if (isMilestone(result)) {
      const reward = result.reward ? ` và nhận **${number(result.reward)} linh thạch**` : '';
      const next = result.after.full && result.realm < REALMS.length - 1 ? ' Đã tới bình cảnh, từ giờ tự chuyển sang tu công pháp khi còn tinh lực. Dùng `/dotpha` để xem điều kiện đột phá.' : '';
      const text = `✨ <@${userId}> đã đạt **${realmName(result.realm, result.after)}**${reward}!${next}`;
      await announce(guildId, userId, text, `✨ đạt **${realmName(result.realm, result.after)}**`, chatChannel);
    }
    if (result.find) {
      await tell(guildId, userId, findText(userId, result.find), chatChannel);
      await fortune.announce(guildId, userId, result.find.offer, chatChannel);
    }
    if (result.comprehended?.level) {
      const { technique, level } = result.comprehended;
      await tell(guildId, userId, `📖 ${mention(userId)} tham ngộ ở bình cảnh, **${techniqueLabel(technique)}** lên **cấp ${level}**!`, chatChannel);
    }
    if (result.woe) {
      await tell(guildId, userId, woeText(userId, result.woe), chatChannel);
    }
  }

  return {
    report,
    announce,
    tell,
  };
}
