import { config } from '../config.js';
import { COLOR, durationText, number } from '../format.js';
import { itemLabel } from '../rules/items.js';
import { WORLD_LEVELS, worldInfo } from '../rules/world.js';
import { progressBar } from './progress.js';

const MAX_NAMES = 25;

/** Phần thưởng mỗi người nhận khi thế giới đạt một cấp. */
const rewardText = ({ points, items }) =>
  [`${number(points)} linh thạch`, ...Object.entries(items).map(([item, count]) => `${count} ${itemLabel(item)}`)].join(', ');

/** Cấp độ thế giới, tăng nhờ mọi người tu luyện. */
export function createWorld({ store, api, broadcast, heaven }) {
  function risenEmbed({ level, reached, people }, year) {
    const { name, speed } = worldInfo(level);
    const more = people.length > MAX_NAMES ? ` và ${people.length - MAX_NAMES} người khác` : '';
    const names = people.slice(0, MAX_NAMES).map((id) => `<@${id}>`).join(', ');
    return {
      color: COLOR,
      title: `🌏 Thế giới lên cấp ${level}: ${name}!`,
      description: [
        `Năm thứ ${number(year)}, nhờ mọi người cùng tu luyện, linh khí trời đất đậm đặc hơn: cả máy chủ được **+${speed}%** linh khí.`,
        ...(people.length
          ? ['', '🎁 Thưởng cho mỗi người:', ...reached.map((value) => `Cấp ${value}: **${rewardText(worldInfo(value))}**`), `Người nhận: ${names}${more}`]
          : []),
      ].join('\n'),
    };
  }

  return {
    /** Phát thưởng và báo những thế giới vừa lên cấp. Thưởng đã cộng nên lỗi gửi tin chỉ được ghi log. */
    async settle(now, chatChannel = null) {
      for (const risen of store.settleWorlds(now)) {
        await broadcast(risen.guildId, chatChannel, { embeds: [risenEmbed(risen, store.worldYear(risen.guildId, now))], allowed_mentions: { parse: [] } }).catch(
          (error) => console.error('Không báo được thế giới lên cấp:', error),
        );
        await heaven.note(risen.guildId, null, `🌏 Thế giới lên cấp ${risen.level}: **${worldInfo(risen.level).name}**`);
      }
    },

    async open(interaction) {
      const { level, qi } = store.getWorld(interaction.guild_id);
      const omen = store.getOmen(interaction.guild_id, Date.now());
      const { name, speed, qi: start } = worldInfo(level);
      const next = worldInfo(level + 1);
      const progress = [
        progressBar((qi - start) / (next.qi - start)),
        `${number(qi)}/${number(next.qi)} linh khí, còn **${number(next.qi - qi)}** để lên cấp ${level + 1}`,
      ];
      // Các cấp có tên riêng, thêm cấp nối tiếp đang ở và cấp kế tiếp.
      const shown = [...new Set([...WORLD_LEVELS.keys(), ...[level - 1, level].filter((index) => index >= WORLD_LEVELS.length)])];
      const levels = shown.map((index) => {
        const item = worldInfo(index + 1);
        const mark = index + 1 === level ? '👉' : index < level ? '✅' : '🔒';
        return `${mark} **${index + 1}. ${item.name}**: +${item.speed}% linh khí${index ? `, thưởng ${rewardText(item)}` : ''}`;
      });
      await api.reply(interaction, {
        embeds: [
          {
            color: COLOR,
            title: `🌏 Thế giới cấp ${level}: ${name}`,
            description: [
              `📜 Năm thứ **${number(store.worldYear(interaction.guild_id, Date.now()))}** kể từ khai thiên, mỗi năm là ${durationText(config.worldLevel.yearDays * 86_400_000)} ngoài đời.`,
              ...progress,
              `Cả máy chủ đang được **+${speed}%** linh khí.`,
              ...(omen ? [`${omen.emoji} **${omen.name}**: ${omen.text} Kết thúc <t:${Math.ceil(omen.ends_at / 1000)}:R>.`] : []),
              '',
              ...levels,
              `♾️ Sau cấp ${WORLD_LEVELS.length}, thế giới còn lên cấp mãi.`,
              '',
              `Linh khí ai nhận được cũng góp cho thế giới. Khi lên cấp, người nhắn tin hoặc treo voice trong ${durationText(config.worldLevel.activeMs)} gần nhất đều được thưởng.`,
            ].join('\n'),
          },
        ],
      });
    },
  };
}
