import { COLOR, number } from '../format.js';
import { GIFTS, OMENS } from '../rules/heaven.js';
import { itemLabel } from '../rules/items.js';
import { STATS } from '../rules/realms.js';

const MAX_NAMES = 15;

/** Thiên cơ: báo kỳ ngộ tặng mọi người và dị tượng của thế giới. Mỗi lần chỉ một tin, không nhắc tên ai. */
export function createOmens({ store, channels, heaven, isOnline }) {
  function view({ type, kind, qi, points, item, count, people, risen, endsAt, worldStat }) {
    const { name, emoji, text } = (type === 'gift' ? GIFTS : OMENS)[kind];
    const prizes = [
      ...(qi ? [`**${number(qi)} linh khí** (nhân với tốc độ tu luyện và cảnh giới)`] : []),
      ...(points ? [`**${number(points)} linh thạch** (cảnh giới cao được thêm)`] : []),
      ...(item ? [`**${count} ${itemLabel(item)}**`] : []),
      ...(worldStat ? [`${STATS[worldStat.stat].emoji} **+${worldStat.amount} ${STATS[worldStat.stat].name} vĩnh viễn**`] : []),
    ];
    const lines =
      type === 'gift'
        ? [
            `🎁 **${number(people)}** tu sĩ, dù có mặt hay không, đều nhận được ${prizes.join(', ')}.`,
            ...(risen.length ? [`⬆️ Nhờ đó lên tầng: ${risen.slice(0, MAX_NAMES).map((id) => `<@${id}>`).join(', ')}${risen.length > MAX_NAMES ? ` và ${risen.length - MAX_NAMES} người khác` : ''}.`] : []),
          ]
        : [`Kết thúc <t:${Math.ceil(endsAt / 1000)}:R>.`];
    return {
      note: type === 'gift' ? `${emoji} ${name}: ${number(people)} tu sĩ nhận được ${prizes.join(', ')}` : `${emoji} Dị tượng **${name}** xuất hiện`,
      data: { embeds: [{ color: COLOR, title: `${emoji} ${name}`, description: [text, '', ...lines].join('\n') }], allowed_mentions: { parse: [] } },
    };
  }

  return {
    /** Quà đã cộng nên lỗi gửi tin chỉ được ghi log. */
    async tick(now) {
      for (const result of store.rollHeaven(now, isOnline)) {
        if (result.type === 'gift' && !result.people) continue;
        const { note, data } = view(result);
        const sent = await channels.broadcast(result.guildId, null, data).catch((error) => console.error('Không báo được thiên cơ:', error));
        await heaven.note(result.guildId, null, note, sent?.channelId);
      }
    },
  };
}
